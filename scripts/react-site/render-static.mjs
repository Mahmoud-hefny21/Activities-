// Renders a React element tree to HTML exactly as written: same order, nothing added.
// (react-dom/server reorders <head> and inserts preload links, which would change how
// pages load.) Supports what static page markup uses: host elements, fragments, function
// components without hooks, text, dangerouslySetInnerHTML, and Slot comments (client/lib/slot.js).
import { BOOLEAN, HTML_NAME, VOID } from './attributes.mjs';

const FRAGMENT = Symbol.for('react.fragment');
const escapeText = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = value => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

function attributes(type, props, context) {
  let out = '';
  for (const [key, value] of Object.entries(props)) {
    if (key === 'children' || key === 'dangerouslySetInnerHTML' || key === 'key' || key === 'ref') continue;
    if (type === 'select' && key === 'defaultValue') continue;
    if (value === false || value == null) continue;
    let name = HTML_NAME[key] || key;
    if (key === 'defaultValue') {
      if (type === 'textarea') continue;
      name = 'value';
    }
    if (key === 'defaultChecked') name = 'checked';
    if (typeof value === 'function') throw new Error(`Event handler ${key} on <${type}> cannot be rendered statically.`);
    if (typeof value === 'object') throw new Error(`Object prop ${key} on <${type}> is not supported in static markup.`);
    out += value === true || (BOOLEAN.has(name) && value === '') ? ` ${name}=""` : ` ${name}="${escapeAttr(value)}"`;
  }
  if (type === 'option' && context.selectValue !== undefined) {
    const value = props.value !== undefined ? String(props.value) : textOf(props.children);
    if (value === String(context.selectValue)) out += ' selected=""';
  }
  return out;
}

function textOf(children) {
  if (children == null || typeof children === 'boolean') return '';
  if (Array.isArray(children)) return children.map(textOf).join('');
  if (typeof children === 'object') return textOf(children.props?.children);
  return String(children);
}

export function renderStatic(node, context = {}) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return escapeText(node);
  if (Array.isArray(node)) return node.map(child => renderStatic(child, context)).join('');
  const { type, props } = node;
  if (type === FRAGMENT) return renderStatic(props.children, context);
  if (typeof type === 'function' && type.htmlComment) return `<!-- ${props.name} -->`;
  if (typeof type === 'function') return renderStatic(type(props), context);
  if (typeof type !== 'string') throw new Error('Unsupported element in static markup.');
  const open = `<${type}${attributes(type, props, context)}>`;
  if (VOID.has(type)) return open;
  if (props.dangerouslySetInnerHTML) return open + props.dangerouslySetInnerHTML.__html + `</${type}>`;
  if (type === 'textarea') return open + escapeText(props.defaultValue ?? '') + '</textarea>';
  const childContext = type === 'select' ? { ...context, selectValue: props.defaultValue } : context;
  return open + renderStatic(props.children, childContext) + `</${type}>`;
}
