// "Manage Certificate Template": add the MIU design or upload one, then change everything on it as layers (texts, pictures,
// lines and boxes, and the student's own facts), and save it as the active one.
import { useEffect, useId, useRef, useState } from 'react';
import {
  ALIGNMENTS,
  AUTOMATIC,
  fontFile,
  fontFor,
  HIGHLIGHT_LABELS,
  IMAGE_WIDTH,
  layersOf,
  LIMITS,
  placeHighlights,
  placeImage,
  placeShape,
  placeWords,
  readFields,
  readingRuns,
  SAMPLE,
  SHAPE_SIDE,
  SHAPES,
  SIZE,
  SLANT,
  SPACING,
  textOf,
  THICKNESS,
  WEIGHTS
} from '../../lib/certificate-layout.mjs';
import { api } from '../../lib/helpers.js';
import { shortDate } from '../../lib/admin-api.mjs';
import { confirmAction } from '../shared/site-dialog.jsx';
import { download, PdfPage } from './pdf-page.jsx';

const API = '/api/graduates/templates',
  IMAGES = '/api/graduates/images',
  SILENT = { 'X-Miu-Silent': '1' };
const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const round = value => Math.round(value * 10000) / 10000;
const within = (value, { min, max } = { min: 0, max: 1 }) => round(Math.min(max, Math.max(min, value)));
const centered = value => (Math.abs(value - 0.5) < 0.006 ? 0.5 : value); // a dragged layer stops at the middle of the page
const percent = value => Math.round(value * 1000) / 10;

// The fonts of the PDF, so the texts look and measure the same here.
const familyOf = weight => `MiuCertificate-${weight}`;
const fonts = new Map();
function loadFont(weight) {
  if (!fonts.has(weight))
    fonts.set(
      weight,
      new FontFace(familyOf(weight), `url(/assets/fonts/${fontFile(weight)})`)
        .load()
        .then(face => document.fonts.add(face))
        .catch(() => fonts.delete(weight))
    );
  return fonts.get(weight);
}
let pen;
function textWidth(text, size, weight) {
  pen ||= document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  if (!text) return 0;
  pen.font = `100px ${familyOf(weight)}`;
  pen.fontKerning = 'none';
  return (pen.measureText(text).width * size) / 100;
}

const measure = (line, size, weight) => readingRuns(line).reduce((sum, run) => sum + textWidth(run.text, size, weight), 0);
const inFont = weight => ({ fontFamily: familyOf(weight), fontKerning: 'none' });

const isWords = layer => layer.type !== 'highlights' && (layer.type === 'text' || layer.type in AUTOMATIC);
const nameOf = layer =>
  AUTOMATIC[layer.type] ||
  layer.title ||
  (layer.type === 'text'
    ? layer.text.replace(/\s+/g, ' ').slice(0, 40) || 'Empty text'
    : layer.type === 'image'
      ? 'Picture'
      : SHAPES[layer.kind]);

// One line of text, in parts that each read in one direction.
function Line({ text, left, baseline, size, weight, color, spacing = 0, italic }) {
  let x = 0;
  return (
    <g className="certificate-line" transform={`translate(${left} ${baseline})${italic ? ` skewX(${-SLANT})` : ''}`}>
      {readingRuns(text).map((run, at) => {
        const start = x;
        x += textWidth(run.text, size, weight) + spacing * [...run.text].length;
        return (
          <text
            key={at}
            x={run.rtl ? x : start}
            fontSize={size}
            fill={color}
            xmlSpace="preserve"
            style={{
              ...inFont(weight),
              letterSpacing: spacing || undefined,
              direction: run.rtl ? 'rtl' : 'ltr',
              unicodeBidi: 'bidi-override'
            }}
          >
            {run.text}
          </text>
        );
      })}
    </g>
  );
}
// What a layer looks like, and its frame in points.
function draw(layer, page) {
  if (layer.type === 'image') {
    const { left, top, width, height } = placeImage(layer, page);
    return {
      box: { left, top, width, height },
      view: <image href={`${IMAGES}/${layer.fileId}`} x={left} y={top} width={width} height={height} preserveAspectRatio="none" />
    };
  }
  if (layer.type === 'shape') {
    const { path, ...box } = placeShape(layer, page),
      look = layer.thickness ? { fill: 'none', stroke: layer.color, strokeWidth: layer.thickness } : { fill: layer.color };
    return { box, view: <path d={path} transform={`translate(${box.left} ${box.top})`} {...look} /> };
  }
  if (layer.type === 'highlights') {
    const { box, dividers, items } = placeHighlights(layer, page, SAMPLE, measure);
    return {
      box,
      view: (
        <>
          {dividers.map(line => (
            <path key={line.left} d={`M${line.left} ${line.top}v${line.height}`} stroke={line.color} strokeWidth={line.width} />
          ))}
          {items.map(({ icon, texts }) => (
            <g key={icon.path}>
              <path
                d={icon.path}
                transform={`translate(${icon.left} ${icon.top}) scale(${icon.scale})`}
                fill="none"
                stroke={layer.color}
                strokeWidth={icon.lineWidth}
              />
              {texts.map(text => (
                <Line key={text.weight} {...text} />
              ))}
            </g>
          ))}
        </>
      )
    };
  }
  const { box, lines, ...words } = placeWords(layer, textOf(layer, SAMPLE), page, measure);
  return { box, view: lines.map((line, index) => <Line key={index} {...words} {...line} color={layer.color} italic={layer.italic} />) };
}

// A layer on the certificate: dragged, or moved with the arrow keys; its corner changes the size.
function Layer({ layer, page, chosen, onChoose, onChange, onDelete }) {
  const held = useRef(null),
    { box, view } = draw(layer, page),
    grip = Math.max(page.width, page.height) * 0.009,
    thin = Math.max(0, 8 - box.height) / 2;
  const point = event => {
    const area = event.currentTarget.ownerSVGElement.getBoundingClientRect();
    return { x: (event.clientX - area.left) / area.width, y: (event.clientY - area.top) / area.height };
  };
  const release = event => {
    event.stopPropagation();
    held.current = null;
  };
  function resize(event) {
    event.stopPropagation();
    if (!held.current) return;
    const { from, middle, half } = held.current,
      at = point(event),
      wide = Math.abs(at.x - middle.x) / half.x,
      high = Math.abs(at.y - middle.y) / half.y;
    onChange(
      layer.type === 'image'
        ? { width: within(from.width * wide, IMAGE_WIDTH) }
        : layer.type === 'shape'
          ? { width: within(from.width * wide, SHAPE_SIDE), height: within(from.height * high, SHAPE_SIDE) }
          : { size: Math.round(within(from.size * wide, SIZE) * 10) / 10 },
      'resize'
    );
  }
  const frame = <rect x={box.left} y={box.top - thin} width={box.width} height={box.height + thin * 2} />;
  if (layer.locked)
    return (
      <g className={chosen ? 'is-locked is-chosen' : 'is-locked'}>
        {view}
        {chosen && frame}
      </g>
    );
  return (
    <g
      className={chosen ? 'is-chosen' : undefined}
      tabIndex="0"
      role="button"
      aria-pressed={chosen}
      aria-label={`${nameOf(layer)}: drag it, or move it with the arrow keys`}
      onFocus={onChoose}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId);
        const at = point(event);
        held.current = { x: layer.x - at.x, y: layer.y - at.y };
        onChoose();
      }}
      onPointerMove={event => {
        if (!held.current) return;
        const at = point(event);
        onChange({ x: centered(within(at.x + held.current.x)), y: within(at.y + held.current.y) }, 'move');
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={event => {
        if (event.key === 'Delete' && onDelete) {
          event.preventDefault();
          return onDelete();
        }
        const step = STEPS[event.key];
        if (!step) return;
        event.preventDefault();
        onChange({ x: within(layer.x + step[0] * 0.005), y: within(layer.y + step[1] * 0.005) }, 'move');
      }}
    >
      {view}
      {frame}
      {chosen && (
        <circle
          className="certificate-grip"
          cx={box.left + box.width}
          cy={box.top + box.height + thin}
          r={grip}
          onPointerDown={event => {
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            held.current = {
              from: layer,
              middle: { x: (box.left + box.width / 2) / page.width, y: (box.top + box.height / 2) / page.height },
              half: { x: box.width / 2 / page.width, y: box.height / 2 / page.height }
            };
          }}
          onPointerMove={resize}
          onPointerUp={release}
          onPointerCancel={release}
        />
      )}
    </g>
  );
}

// The picture as it looks on screen (a phone's photo is turned by a hidden mark that a PDF ignores) and not larger than print needs.
const PICTURE_SIDE = 1600,
  PAGE_SIDE = 3508; // PAGE_SIDE: A4 at 300 dots per inch
async function asShown(file, side) {
  const picture = await createImageBitmap(file).catch(() => {
    throw new Error('This picture could not be read. Export it again and upload the new file.');
  });
  const scale = Math.min(1, side / Math.max(picture.width, picture.height));
  const canvas = Object.assign(document.createElement('canvas'), {
    width: Math.max(1, Math.round(picture.width * scale)),
    height: Math.max(1, Math.round(picture.height * scale))
  });
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  return new Promise(resolve => canvas.toBlob(resolve, file.type, 0.92));
}
const isPicture = file => ['image/png', 'image/jpeg'].includes(file.type);
async function uploadPicture(file) {
  if (!isPicture(file)) throw new Error('Choose a PNG or JPG picture.');
  const body = await asShown(file, PICTURE_SIDE);
  return api(IMAGES, { method: 'POST', headers: { 'Content-Type': file.type, ...SILENT }, body });
}

// A button that opens the file chooser. onPick(file).
function FileButton({ ui, accept, disabled, onPick, children, ...props }) {
  const input = useRef(null);
  return (
    <>
      <ui.Button {...props} disabled={disabled} onClick={() => input.current.click()}>
        {children}
      </ui.Button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        disabled={disabled}
        aria-label={children}
        onChange={event => {
          const [file] = event.target.files;
          if (file) onPick(file);
          event.target.value = '';
        }}
      />
    </>
  );
}
const PICTURES = 'image/png,image/jpeg',
  DESIGNS = `application/pdf,${PICTURES}`;

// The settings of the chosen layer.
function Settings({ ui, layer, busy, onChange, onPicture }) {
  const number = (label, key, limits, { shown = value => value, saved = value => value } = {}) => (
    <ui.Field label={label}>
      <input
        type="number"
        required
        min={shown(limits.min)}
        max={shown(limits.max)}
        step="any"
        value={shown(layer[key] ?? 0)}
        onChange={event => onChange({ [key]: saved(Number(event.target.value)) }, key)}
      />
    </ui.Field>
  );
  const parts = { shown: percent, saved: value => round(value / 100) },
    page = { min: 0, max: 1 };
  const select = (label, key, options) => (
    <ui.Field label={label}>
      <select value={layer[key]} onChange={event => onChange({ [key]: event.target.value })}>
        {options.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
    </ui.Field>
  );
  const words = isWords(layer);
  return (
    <>
      {layer.type === 'text' && (
        <div className="certificate-words">
          <ui.Field label="Text">
            <textarea
              required
              rows="3"
              maxLength={LIMITS.letters}
              dir="auto"
              value={layer.text}
              onChange={event => onChange({ text: event.target.value }, 'text')}
            />
          </ui.Field>
        </div>
      )}
      {layer.type === 'highlights' &&
        Object.entries(HIGHLIGHT_LABELS).map(([key, label]) => (
          <div key={key} className="certificate-words">
            <ui.Field label={label}>
              <input
                type="text"
                dir="auto"
                maxLength={LIMITS.label}
                value={layer.labels?.[key] ?? label}
                onChange={event => onChange({ labels: { ...layer.labels, [key]: event.target.value } }, key)}
              />
            </ui.Field>
          </div>
        ))}
      {'size' in layer && number('Size', 'size', SIZE)}
      {'color' in layer && (
        <ui.Field label="Color">
          <input type="color" value={layer.color} onChange={event => onChange({ color: event.target.value }, 'color')} />
        </ui.Field>
      )}
      {'align' in layer &&
        select(
          'Alignment',
          'align',
          ALIGNMENTS.map(value => [value, value[0].toUpperCase() + value.slice(1)])
        )}
      {words && (
        <>
          {select('Font', 'weight', Object.entries(WEIGHTS))}
          <ui.Field label="Style">
            <select value={layer.italic ? 'italic' : 'normal'} onChange={event => onChange({ italic: event.target.value === 'italic' })}>
              <option value="normal">Normal</option>
              <option value="italic">Italic</option>
            </select>
          </ui.Field>
          {number('Spacing (%)', 'spacing', SPACING, parts)}
        </>
      )}
      {layer.type === 'shape' && (
        <>
          {select('Shape', 'kind', Object.entries(SHAPES))}
          {number('Width (%)', 'width', SHAPE_SIDE, parts)}
          {number('Height (%)', 'height', SHAPE_SIDE, parts)}
          {number('Outline', 'thickness', THICKNESS)}
        </>
      )}
      {layer.type === 'image' && number('Width (%)', 'width', IMAGE_WIDTH, parts)}
      {number('Left (%)', 'x', page, parts)}
      {number('Top (%)', 'y', page, parts)}
      {layer.type === 'image' && (
        <div className="certificate-words">
          <FileButton ui={ui} small accept={PICTURES} disabled={busy} onPick={file => onPicture(file, onChange)}>
            Replace picture
          </FileButton>
        </div>
      )}
    </>
  );
}

const ICONS = {
  undo: 'M9 7L4 12L9 17M4 12H14A6 6 0 0 1 20 18',
  redo: 'M15 7L20 12L15 17M20 12H10A6 6 0 0 0 4 18',
  up: 'M12 19V5M6 11L12 5L18 11',
  down: 'M12 5V19M6 13L12 19L18 13',
  check: 'M5 13L10 18L19 7',
  close: 'M6 6L18 18M18 6L6 18',
  pencil: 'M4 20L5 15L16 4L20 8L9 19ZM14 6L18 10',
  copy: 'M9 9H20V20H9ZM5 15H4V4H15V5',
  trash: 'M4 7H20M9 7V4H15V7M6 7L7 20H17L18 7M10 11V16M14 11V16',
  eye: 'M2 12C5 6.5 8.5 5 12 5S19 6.5 22 12C19 17.5 15.5 19 12 19S5 17.5 2 12ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12',
  hidden: 'M4 4L20 20M9.5 5.4C14.5 4 19 6.5 22 12C21.2 13.4 20.4 14.6 19.5 15.5M6 7.5C4.5 8.600 3.2 10 2 12C5.500 18.500 11 20 16 18',
  lock: 'M5 11H19V20H5ZM8 11V8A4 4 0 0 1 16 8V11',
  unlock: 'M5 11H19V20H5ZM8 11V8A4 4 0 0 1 15.500 6.500'
};
const icon = (name, label, onClick, disabled) => (
  <button type="button" className="certificate-icon" title={label} aria-label={label} disabled={disabled} onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  </button>
);
const UNDO_STEPS = 60;
function Editor({ ui, template, uploading, onSaved, onSigned }) {
  const [{ layers, past, future }, setDoc] = useState(() => ({ layers: layersOf(template.fields), past: [], future: [] })),
    [picked, setPicked] = useState(-1),
    [, setFontReady] = useState(false),
    [saved, setSaved] = useState(layers);
  const [state, setState] = useState({ busy: false, error: '' });
  const weights = [
    ...new Set(
      layers.flatMap(layer =>
        layer.type === 'highlights' ? ['bold', 'semibold'] : isWords(layer) ? [fontFor(textOf(layer, SAMPLE), layer.weight)] : []
      )
    )
  ].join();
  useEffect(() => {
    void Promise.all(weights.split(',').filter(Boolean).map(loadFont)).then(() => setFontReady({}));
  }, [weights]);
  // Changes of one kind that follow each other quickly, like a drag, are one step back.
  function edit(work, kind = '') {
    const now = Date.now();
    setDoc(doc => ({
      layers: work(doc.layers),
      past: kind && kind === doc.kind && now - doc.at < 800 ? doc.past : [...doc.past.slice(1 - UNDO_STEPS), doc.layers],
      future: [],
      kind,
      at: now
    }));
  }
  const undo = () => {
    setPicked(-1);
    setDoc(doc => ({ layers: doc.past.at(-1), past: doc.past.slice(0, -1), future: [doc.layers, ...doc.future] }));
  };
  const redo = () => {
    setPicked(-1);
    setDoc(doc => ({ layers: doc.future[0], past: [...doc.past, doc.layers], future: doc.future.slice(1) }));
  };
  const change = index => (part, kind) =>
    edit(current => current.map((layer, at) => (at === index ? { ...layer, ...part } : layer)), kind && `${index} ${kind}`);
  const add = (layer, at = layers.length) => {
    edit(current => current.toSpliced(at, 0, layer));
    setPicked(at);
  };
  const remove = index => {
    edit(current => current.toSpliced(index, 1));
    setPicked(-1);
  };
  const move = (from, to) => {
    edit(current => current.toSpliced(from, 1).toSpliced(to, 0, current[from]));
    setPicked(to);
  };
  const original = layersOf(template.original),
    asAdded = JSON.stringify(layers) === JSON.stringify(original);
  const reset = () => {
    setPicked(-1);
    edit(() => original);
  };
  const unsaved = layers !== saved,
    canDelete = layer => layer.type !== 'name';
  const layer = layers[picked],
    full = layers.length >= LIMITS.layers,
    words = { x: 0.5, y: 0.5, size: Math.max(SIZE.min, Math.round(template.page.height * 0.03)), color: '#1f2937', align: 'center' };
  async function pickPicture(file, use) {
    setState({ busy: true, error: '' });
    try {
      use(await uploadPicture(file));
      setState({ busy: false, error: '' });
    } catch (error) {
      setState({ busy: false, error: error.message });
    }
  }
  async function save(event) {
    event.preventDefault();
    setState({ busy: true, error: '' });
    try {
      await api(`${API}/${template.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...SILENT },
        body: JSON.stringify({ fields: { layers } })
      });
      setState({ busy: false, error: '' });
      setSaved(layers);
      window.showSavedToast?.({ title: 'Certificate template saved and active' });
      onSaved();
    } catch (error) {
      setState({ busy: false, error: error.message });
    }
  }
  return (
    <form className="certificate-editor" onSubmit={save}>
      <div className="certificate-stage">
        <div className="certificate-bar is-toolbar">
          <ui.Button small disabled={full} onClick={() => add({ type: 'text', text: 'Your text', ...words, weight: 'regular' })}>
            Text
          </ui.Button>
          <ui.Button
            small
            disabled={full}
            onClick={() => add({ type: 'shape', kind: 'box', x: 0.5, y: 0.5, width: 0.3, height: 0.002, color: '#c8a04a', thickness: 0 })}
          >
            Line
          </ui.Button>
          <ui.Button
            small
            disabled={full}
            onClick={() => add({ type: 'shape', kind: 'box', x: 0.5, y: 0.5, width: 0.2, height: 0.1, color: '#c8a04a', thickness: 1 })}
          >
            Box
          </ui.Button>
          <FileButton
            ui={ui}
            small
            accept={PICTURES}
            disabled={state.busy || full}
            onPick={file => pickPicture(file, picture => add({ type: 'image', ...picture, x: 0.5, y: 0.5, width: 0.2 }))}
          >
            Picture
          </FileButton>
          {Object.entries(AUTOMATIC)
            .filter(([type]) => !layers.some(item => item.type === type || (type === 'count' && item.type === 'highlights')))
            .map(([type, label]) => (
              <ui.Button
                key={type}
                small
                disabled={full}
                onClick={() => add({ type, ...words, ...(type !== 'highlights' && { weight: 'semibold' }) })}
              >
                {label}
              </ui.Button>
            ))}
          <span />
          {icon('undo', 'Undo', undo, !past.length)}
          {icon('redo', 'Redo', redo, !future.length)}
          <ui.Button small disabled={asAdded} title="Back to the design as it was added" onClick={reset}>
            Reset
          </ui.Button>
        </div>
        <PdfPage url={`${API}/${template.id}/file`} label={`Certificate design ${template.fileName}`}>
          <svg viewBox={`0 0 ${template.page.width} ${template.page.height}`} aria-label="Layers on the certificate">
            {layers.map(
              (item, index) =>
                !item.hidden && (
                  <Layer
                    key={index}
                    layer={item}
                    page={template.page}
                    chosen={picked === index}
                    onChoose={() => setPicked(index)}
                    onChange={change(index)}
                    onDelete={canDelete(item) ? () => remove(index) : undefined}
                  />
                )
            )}
          </svg>
        </PdfPage>
        {state.error && (
          <p className="certificate-error" role="alert">
            {state.error}
          </p>
        )}
        <div className="certificate-bar is-actions">
          <ui.Button
            small
            icon="download"
            disabled={unsaved}
            title={unsaved ? 'Save your changes first' : undefined}
            onClick={() => download(`${API}/${template.id}/blank`)}
          >
            Download to sign
          </ui.Button>
          <FileButton
            ui={ui}
            small
            accept={DESIGNS}
            disabled={unsaved || uploading}
            title={unsaved ? 'Save your changes first' : undefined}
            onPick={onSigned}
          >
            Upload signed copy
          </FileButton>
          <span />
          <ui.Button small kind="primary" type="submit" busy={state.busy} disabled={!readFields({ layers })}>
            {template.active ? 'Save changes' : 'Save and set as active'}
          </ui.Button>
        </div>
      </div>
      <div className="certificate-side">
        <section aria-label="Layers">
          <header>
            <h4>Layers</h4>
            {icon('up', 'Forward', () => move(picked, picked + 1), !layer || picked === layers.length - 1)}
            {icon('down', 'Backward', () => move(picked, picked - 1), !layer || !picked)}
            {icon(
              'copy',
              'Duplicate',
              () => add({ ...layer, locked: undefined, x: within(layer.x + 0.02), y: within(layer.y + 0.02) }, picked + 1),
              !layer || full || layer.type in AUTOMATIC
            )}
            {icon('trash', 'Delete', () => remove(picked), !layer || !canDelete(layer))}
          </header>
          <ol className="certificate-layers">
            {layers
              .map((item, index) => (
                <li
                  key={index}
                  className={[picked === index && 'is-chosen', item.hidden && 'is-hidden'].filter(Boolean).join(' ') || undefined}
                >
                  {icon(
                    item.hidden ? 'hidden' : 'eye',
                    `${item.hidden ? 'Show' : 'Hide'} ${nameOf(item)}`,
                    () => change(index)({ hidden: !item.hidden }),
                    !canDelete(item)
                  )}
                  <button type="button" aria-pressed={picked === index} onClick={() => setPicked(index)}>
                    <span>{nameOf(item)}</span>
                  </button>
                  {icon(item.locked ? 'lock' : 'unlock', `${item.locked ? 'Unlock' : 'Lock'} ${nameOf(item)}`, () =>
                    change(index)({ locked: !item.locked })
                  )}
                </li>
              ))
              .reverse()}
          </ol>
        </section>
        {layer && (
          <section aria-label="Settings">
            <header>
              <h4>{nameOf(layer)}</h4>
            </header>
            <div className="certificate-settings">
              <Settings ui={ui} layer={layer} busy={state.busy} onChange={change(picked)} onPicture={pickPicture} />
            </div>
          </section>
        )}
      </div>
    </form>
  );
}

// The name of a design, edited in its own row of the list. Enter saves, Escape leaves it as it was.
function RenameDesign({ template, onClose, onRenamed }) {
  const [name, setName] = useState(template.fileName),
    [state, setState] = useState({ busy: false, error: '' });
  async function save(event) {
    event.preventDefault();
    if (state.busy || !name.trim()) return;
    if (name.trim() === template.fileName) return onClose();
    setState({ busy: true, error: '' });
    try {
      onRenamed(
        (
          await api(`${API}/${template.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', ...SILENT },
            body: JSON.stringify({ name })
          })
        ).template
      );
      onClose();
    } catch (error) {
      setState({ busy: false, error: error.message });
    }
  }
  // Without preventDefault, Escape would close the whole list too.
  const leave = event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  };
  return (
    <form className="certificate-rename" onSubmit={save} onKeyDown={leave}>
      <input
        type="text"
        dir="auto"
        autoFocus
        aria-label="Design name"
        maxLength={200}
        value={name}
        readOnly={state.busy}
        onFocus={event => event.target.select()}
        onChange={event => setName(event.target.value)}
      />
      {icon('check', 'Save name', save, state.busy || !name.trim())}
      {icon('close', 'Cancel', onClose, state.busy)}
      {state.error && (
        <p className="certificate-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}

// The saved designs, in the look of the site's select list. Every row has its own Rename and Delete.
// The browser closes the list on Escape and outside clicks (popover). No .miu-select-ui here: shared.js removes one that has no select.
function DesignPicker({ templates, open, disabled, onOpen, onRenamed, onDelete }) {
  const id = useId(),
    button = useRef(null),
    list = useRef(null),
    [shown, setShown] = useState(false),
    [renaming, setRenaming] = useState('');
  const place = event => {
    if (event.newState !== 'open') return;
    const box = button.current.getBoundingClientRect(),
      edge = 12,
      width = Math.min(Math.max(box.width, 400), document.documentElement.clientWidth - 2 * edge);
    Object.assign(list.current.style, {
      width: `${width}px`,
      top: `${box.bottom + 6}px`,
      left: `${Math.min(box.left, document.documentElement.clientWidth - edge - width)}px`,
      maxHeight: `${Math.max(180, Math.min(360, window.innerHeight - box.bottom - 24))}px`
    });
  };
  const then = (work, value) => () => {
    list.current.hidePopover?.();
    work(value);
  };
  return (
    <div className="graduate-field certificate-picker">
      <span id={`${id}label`}>Design</span>
      <button
        ref={button}
        type="button"
        className="miu-select-trigger has-value"
        popoverTarget={id}
        aria-haspopup="true"
        aria-expanded={shown}
        aria-describedby={`${id}label`}
        disabled={disabled}
      >
        <span className="miu-select-trigger-text">{open.fileName}</span>
        <span className="miu-select-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      <ul
        ref={list}
        id={id}
        popover="auto"
        className="miu-select-menu certificate-designs"
        aria-label="Saved designs"
        onBeforeToggle={place}
        onToggle={event => setShown(event.newState === 'open')}
      >
        {templates.map(item => (
          <li key={item.id}>
            {item.id === renaming ? (
              <RenameDesign template={item} onClose={() => setRenaming('')} onRenamed={onRenamed} />
            ) : (
              <>
                <button
                  type="button"
                  className={item === open ? 'miu-select-option is-selected' : 'miu-select-option'}
                  aria-current={item === open || undefined}
                  onClick={then(onOpen, item.id)}
                >
                  <span>
                    {item.fileName}
                    <small>
                      {shortDate(item.createdAt)}
                      {item.active && ' · Active'}
                    </small>
                  </span>
                </button>
                {icon('pencil', `Rename ${item.fileName}`, () => setRenaming(item.id))}
                {icon(
                  'trash',
                  item.active ? `${item.fileName} is in use. Set another design as active first` : `Delete ${item.fileName}`,
                  then(onDelete, item),
                  item.active
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function CertificateTemplates({ ui }) {
  const [templates, setTemplates] = useState(null),
    [openId, setOpenId] = useState(''),
    [state, setState] = useState({ busy: false, error: '' });
  async function load() {
    try {
      setTemplates((await api(API)).templates);
    } catch (error) {
      setState({ busy: false, error: error.message });
    }
  }
  useEffect(() => {
    void load();
  }, []);
  // from: the template this file is the signed copy of.
  async function upload(file, from) {
    setState({ busy: true, error: '' });
    try {
      const body = isPicture(file) ? await asShown(file, PAGE_SIDE) : file;
      if (body.size > 10 * 1024 * 1024) throw new Error('The file is larger than 10 MB.');
      const { template } = await api(`${API}?${new URLSearchParams({ name: file.name, ...(from && { from }) })}`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/pdf', ...SILENT },
        body
      });
      setTemplates(current => [template, ...(current || [])]);
      setOpenId(template.id);
      setState({ busy: false, error: '' });
    } catch (error) {
      setState({ busy: false, error: error.message });
    }
  }
  async function addMiuDesign() {
    setState({ busy: true, error: '' });
    try {
      const { template } = await api(`${API}/miu`, { method: 'POST', headers: SILENT });
      setTemplates(current => [template, ...current]);
      setOpenId(template.id);
      setState({ busy: false, error: '' });
    } catch (error) {
      setState({ busy: false, error: error.message });
    }
  }
  async function remove({ id, fileName }) {
    if (
      !(await confirmAction({
        title: 'Delete this design?',
        danger: true,
        confirm: 'Delete design',
        message: `"${fileName}" is removed from the list. Certificates already issued with it stay as they are.`
      }))
    )
      return;
    setState({ busy: true, error: '' });
    try {
      await api(`${API}/${id}`, { method: 'DELETE', headers: SILENT });
      setTemplates(current => current.filter(item => item.id !== id));
      if (id === openId) setOpenId('');
      setState({ busy: false, error: '' });
    } catch (error) {
      setState({ busy: false, error: error.message });
    }
  }
  const open = templates?.find(item => item.id === openId) || templates?.find(item => item.active) || templates?.[0];
  return (
    <div className="sa-panel">
      <div className="certificate-bar is-designs">
        {open && (
          <>
            <DesignPicker
              templates={templates}
              open={open}
              disabled={state.busy}
              onOpen={setOpenId}
              onRenamed={template => setTemplates(current => current.map(item => (item.id === template.id ? template : item)))}
              onDelete={remove}
            />
            <em className={`sa-status ${open.active ? 'ok' : 'wait'}`}>{open.active ? 'Active' : 'Not in use'}</em>
          </>
        )}
        <span />
        {templates && (
          <>
            <ui.Button small disabled={state.busy} onClick={addMiuDesign}>
              Add the MIU design
            </ui.Button>
            <FileButton ui={ui} small accept={DESIGNS} disabled={state.busy} onPick={file => upload(file)}>
              Upload a design
            </FileButton>
          </>
        )}
      </div>
      {state.busy && (
        <p className="sa-note" role="status">
          Please wait…
        </p>
      )}
      {state.error && (
        <p className="certificate-error" role="alert">
          {state.error}
        </p>
      )}
      {!templates && !state.error && (
        <p className="sa-note" role="status">
          Loading the certificate template…
        </p>
      )}
      {templates && !open && <p className="sa-note">No design yet.</p>}
      {open && (
        <Editor key={open.id} ui={ui} template={open} uploading={state.busy} onSaved={load} onSigned={file => upload(file, open.id)} />
      )}
    </div>
  );
}
