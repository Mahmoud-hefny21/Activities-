const { isDeepStrictEqual, types } = require('node:util');
const { ObjectId } = require('bson');
const { clone, get, set } = require('./values');

const Mixed = Symbol('Mixed');
const state = Symbol('document state');
const models = Object.create(null);
const scalarTypes = new Set([String, Number, Boolean, Date, ObjectId, Mixed]);

function isValidObjectId(value) {
  return value instanceof ObjectId || (typeof value === 'string' && /^[a-f0-9]{24}$/i.test(value));
}

function castError(path, kind) {
  return Object.assign(new Error(`Invalid ${kind} at ${path}.`), { name: 'CastError', path, kind });
}

class Field {
  constructor(name, options) {
    this.name = name;
    this.options = options;
    const { type } = options;
    this.instance = Array.isArray(type) ? 'Array' : type === Mixed ? 'Mixed' : type.name;
    this.enumValues = options.enum || [];
    if (this.instance === 'Array') {
      const item = type[0] || Mixed;
      if (item instanceof Schema) this.schema = item;
      else if (!scalarTypes.has(item)) {
        const { _id, ...fields } = item;
        this.schema = new Schema(fields, { _id: _id !== false, versionKey: false });
      }
      if (!this.schema) this.$embeddedSchemaType = new Field(name, { type: item });
    } else if (!scalarTypes.has(type)) throw new Error(`Unsupported field declaration for ${name}.`);
  }

  castForQuery(_operator, value) {
    const errors = {};
    const result = this.cast(value, { errors, path: this.name });
    if (Object.hasOwn(errors, this.name)) throw errors[this.name];
    return result;
  }

  cast(value, context) {
    if (value == null) return value;
    const { type, trim, lowercase } = this.options;
    if (type === Mixed) return clone(value);
    if (type === String && ['string', 'number', 'boolean', 'bigint'].includes(typeof value)) {
      let result = String(value);
      if (trim) result = result.trim();
      return lowercase ? result.toLowerCase() : result;
    }
    if (type === Number && ['string', 'number', 'boolean'].includes(typeof value)) {
      if (value === '') return null;
      const result = Number(value);
      if (Number.isFinite(result)) return result;
    }
    if (type === Boolean) {
      if ([true, 'true', 1, '1', 'yes'].includes(value)) return true;
      if ([false, 'false', 0, '0', 'no'].includes(value)) return false;
    }
    if (type === Date && (types.isDate(value) || ['string', 'number'].includes(typeof value))) {
      if (value === '') return null;
      const input = typeof value === 'string' && /^-?\d{5,}$/.test(value) ? Number(value) : value;
      const result = new Date(input);
      if (Number.isFinite(result.getTime())) return result;
    }
    if (type === ObjectId && isValidObjectId(value?._id || value)) {
      return new ObjectId(String(value?._id || value));
    }
    if (this.instance === 'Array') {
      return (Array.isArray(value) ? value : [value]).map((item, index) => {
        const child = { ...context, path: `${context.path}.${index}` };
        if (!this.schema) return this.$embeddedSchemaType.cast(item, child);
        if (item == null) return item;
        if (typeof item !== 'object' || Array.isArray(item)) {
          context.errors[child.path] = castError(child.path, 'record');
          return undefined;
        }
        return this.schema.normalize(item, { ...child, selection: undefined });
      });
    }
    context.errors[context.path] = castError(context.path, this.instance);
    return undefined;
  }

  check(value, path, errors) {
    if (errors[path]) return;
    const { required, min, max, maxlength, validate } = this.options;
    let kind;
    if (required && (value == null || (this.instance === 'String' && value === ''))) kind = 'required';
    else if (value == null) return;
    else if (this.enumValues.length && !this.enumValues.includes(value)) kind = 'enum';
    else if (min !== undefined && value < min) kind = 'min';
    else if (max !== undefined && value > max) kind = 'max';
    else if (maxlength !== undefined && value.length > maxlength) kind = 'maxlength';
    else if (validate && !validate(value)) kind = 'user defined';
    if (kind) errors[path] = Object.assign(new Error(`Invalid field ${path}.`), { path, kind });
    if (this.schema)
      value.forEach((item, index) => {
        if (item != null) this.schema.check(item, errors, undefined, `${path}.${index}`);
      });
  }
}

class Schema {
  constructor(definition, options = {}) {
    this.options = { _id: true, versionKey: '__v', ...options };
    this.paths = Object.create(null);
    this.indexDefinitions = [];
    const add = (fields, prefix = '') => {
      for (const [key, declaration] of Object.entries(fields)) {
        const name = prefix + key;
        if (declaration && typeof declaration === 'object' && !Array.isArray(declaration) && !Object.hasOwn(declaration, 'type')) {
          add(declaration, name + '.');
          continue;
        }
        const config = declaration && Object.hasOwn(declaration, 'type') ? declaration : { type: declaration };
        this.paths[name] = new Field(name, config);
        const { index, unique, sparse } = config;
        if (index || unique || sparse) {
          const attributes = typeof index === 'object' ? { ...index } : {};
          if (Object.hasOwn(attributes, 'expires')) {
            attributes.expireAfterSeconds = attributes.expires;
            delete attributes.expires;
          }
          this.index({ [name]: index === -1 ? -1 : 1 }, { ...attributes, ...(unique ? { unique } : {}), ...(sparse ? { sparse } : {}) });
        }
      }
    };
    add(definition);
    if (this.options._id && !this.paths._id) this.paths._id = new Field('_id', { type: ObjectId, default: () => new ObjectId() });
    if (options.timestamps) {
      this.paths.createdAt ||= new Field('createdAt', { type: Date, immutable: true });
      this.paths.updatedAt ||= new Field('updatedAt', { type: Date });
    }
    if (this.options.versionKey) this.paths[this.options.versionKey] = new Field(this.options.versionKey, { type: Number });
  }

  path(name) {
    return this.paths[name];
  }
  index(keys, options = {}) {
    this.indexDefinitions.push([keys, options]);
  }
  indexes() {
    return this.indexDefinitions.slice();
  }

  includes(name, selection) {
    if (!selection) return true;
    const inclusive = Object.values(selection).includes(1);
    const [parent] = name.split('.');
    return inclusive ? selection[name] === 1 || selection[parent] === 1 : selection[name] !== 0 && selection[parent] !== 0;
  }

  normalize(data, context) {
    const { defaults, preserveUnknown, selection, errors, path } = context;
    const output = preserveUnknown ? clone(data) : {};
    for (const [name, field] of Object.entries(this.paths)) {
      if (!this.includes(name, selection)) continue;
      let value = get(data, name);
      if (value === undefined && defaults) {
        const fallback = field.options.default;
        value = typeof fallback === 'function' ? fallback() : fallback;
        if (value === undefined && !Object.hasOwn(field.options, 'default') && field.instance === 'Array') value = [];
      }
      if (value !== undefined) {
        const result = field.cast(value, { ...context, errors, path: path ? `${path}.${name}` : name });
        if (result !== undefined || get(output, name) !== undefined) set(output, name, result);
      }
    }
    return output;
  }

  check(data, errors, selection, prefix = '') {
    for (const [name, field] of Object.entries(this.paths)) {
      if (this.includes(name, selection)) field.check(get(data, name), prefix ? `${prefix}.${name}` : name, errors);
    }
  }
}
Schema.Types = { Mixed, ObjectId };

function minimize(value) {
  if (Array.isArray(value)) return value.map(minimize);
  if (!value || value.constructor !== Object) return value;
  const fields = Object.entries(value).map(([key, entry]) => [key, minimize(entry)]);
  return Object.fromEntries(
    fields.filter(([, entry]) => entry !== undefined && !(entry?.constructor === Object && !Object.keys(entry).length))
  );
}

function model(name, schema) {
  if (models[name]) return models[name];
  class Record {
    constructor(input = {}, { hydrated = false, selection } = {}) {
      Object.defineProperties(this, { [state]: { value: {} }, $locals: { value: {} }, isNew: { value: !hydrated, writable: true } });
      this.$init(input, selection, hydrated);
    }

    $init(input, selection = this[state].selection, preserveUnknown = true) {
      const metadata = this[state],
        errors = {};
      const data = schema.normalize(input, { defaults: true, preserveUnknown, selection, errors });
      for (const key of metadata.fields || []) delete this[key];
      const fields = new Set(Object.keys(schema.paths).map(key => key.split('.')[0]));
      const unknown = Object.fromEntries(Object.entries(data).filter(([key]) => !fields.has(key)));
      for (const key of fields) {
        if (Object.hasOwn(data, key)) this[key] = data[key];
      }
      Object.assign(metadata, { fields, selection, errors, unknown, baseline: clone(data) });
      return this;
    }

    get(path) {
      return get(this, path);
    }

    directModifiedPaths() {
      const { fields, baseline } = this[state];
      return [...fields].filter(
        key => !isDeepStrictEqual(this[key], baseline[key]) && !(schema.path(key)?.options.immutable && !this.isNew)
      );
    }

    toObject() {
      const { fields, unknown, selection, baseline } = this[state];
      const data = { ...unknown };
      for (const key of fields) {
        const value = schema.path(key)?.options.immutable && !this.isNew ? baseline[key] : this[key];
        if (value !== undefined) data[key] = value;
      }
      return minimize(schema.normalize(data, { preserveUnknown: true, selection, errors: {} }));
    }

    toJSON() {
      return this.toObject();
    }

    validateSync() {
      const { selection, errors: initialErrors, baseline } = this[state];
      const errors = { ...initialErrors };
      for (const path of Object.keys(errors)) {
        if (!isDeepStrictEqual(get(this, path), get(baseline, path))) delete errors[path];
      }
      const data = schema.normalize(this, { selection, errors });
      schema.check(data, errors, selection);
      if (Object.keys(errors).length) return Object.assign(new Error(`${name} validation failed.`), { name: 'ValidationError', errors });
      return undefined;
    }

    async validate() {
      const error = this.validateSync();
      if (error) throw error;
    }

    static hydrate(data, selection) {
      return new this(data, { hydrated: true, selection });
    }
  }
  const collectionName = name.toLowerCase() + (name.endsWith('Dispatch') ? 'es' : 's');
  Object.assign(Record, { modelName: name, schema, collection: { collectionName, name: collectionName } });
  models[name] = Record;
  return Record;
}

module.exports = { Schema, model, models, Types: { ObjectId }, isValidObjectId };
