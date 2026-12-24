// "Manage Certificate Template": add the MIU design or upload one, then change everything on it as layers (texts, pictures,
// lines and boxes, and the student's own facts), and save it as the active one.
import { useEffect, useRef, useState } from 'react';
import { ALIGNMENTS, AUTOMATIC, fontFile, fontFor, HIGHLIGHT_LABELS, IMAGE_WIDTH, layersOf, LIMITS, placeHighlights, placeImage, placeShape, placeWords, readFields, readingRuns, SAMPLE, SHAPE_SIDE, SHAPES, SIZE, SLANT, SPACING, textOf, THICKNESS, WEIGHTS } from '../../lib/certificate-layout.mjs';
import { api } from '../../lib/helpers.js';
import { shortDate } from '../../lib/admin-api.mjs';
import { PdfPage } from './pdf-page.jsx';

const API = '/api/graduates/templates', IMAGES = '/api/graduates/images', SILENT = { 'X-Miu-Silent': '1' };
const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const round = value => Math.round(value * 10000) / 10000;
const within = (value, { min, max } = { min: 0, max: 1 }) => round(Math.min(max, Math.max(min, value)));
const centered = value => Math.abs(value - 0.5) < 0.006 ? 0.5 : value; // a dragged layer stops at the middle of the page
const percent = value => Math.round(value * 1000) / 10;

// The fonts of the PDF, so the texts look and measure the same here.
const familyOf = weight => `MiuCertificate-${weight}`;
const fonts = new Map();
function loadFont(weight) {
  if (!fonts.has(weight)) fonts.set(weight, new FontFace(familyOf(weight), `url(/assets/fonts/${fontFile(weight)})`).load().then(face => document.fonts.add(face)).catch(() => fonts.delete(weight)));
  return fonts.get(weight);
}
let pen;
function textWidth(text, size, weight) {
  pen ||= document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  if (!text) return 0;
  pen.font = `100px ${familyOf(weight)}`; pen.fontKerning = 'none';
  return pen.measureText(text).width * size / 100;
}

const measure = (line, size, weight) => readingRuns(line).reduce((sum, run) => sum + textWidth(run.text, size, weight), 0);
const inFont = weight => ({ fontFamily: familyOf(weight), fontKerning: 'none' });

const isWords = layer => layer.type !== 'highlights' && (layer.type === 'text' || layer.type in AUTOMATIC);
const nameOf = layer => AUTOMATIC[layer.type] || layer.title || (layer.type === 'text' ? layer.text.replace(/\s+/g, ' ').slice(0, 40) || 'Empty text' : layer.type === 'image' ? 'Picture' : SHAPES[layer.kind]);

// One line of text, in parts that each read in one direction.
function Line({ text, left, baseline, size, weight, color, spacing = 0, italic }) {
  let x = 0;
  return <g className="certificate-line" transform={`translate(${left} ${baseline})${italic ? ` skewX(${-SLANT})` : ''}`}>
    {readingRuns(text).map((run, at) => { const start = x; x += textWidth(run.text, size, weight) + spacing * [...run.text].length;
      return <text key={at} x={run.rtl ? x : start} fontSize={size} fill={color} xmlSpace="preserve" style={{ ...inFont(weight), letterSpacing: spacing || undefined, direction: run.rtl ? 'rtl' : 'ltr', unicodeBidi: 'bidi-override' }}>{run.text}</text>; })}
  </g>;
}
// What a layer looks like, and its frame in points.
function draw(layer, page) {
  if (layer.type === 'image') { const { left, top, width, height } = placeImage(layer, page); return { box: { left, top, width, height }, view: <image href={`${IMAGES}/${layer.fileId}`} x={left} y={top} width={width} height={height} preserveAspectRatio="none" /> }; }
  if (layer.type === 'shape') {
    const { path, ...box } = placeShape(layer, page), look = layer.thickness ? { fill: 'none', stroke: layer.color, strokeWidth: layer.thickness } : { fill: layer.color };
    return { box, view: <path d={path} transform={`translate(${box.left} ${box.top})`} {...look} /> };
  }
  if (layer.type === 'highlights') {
    const { box, dividers, items } = placeHighlights(layer, page, SAMPLE, measure);
    return { box, view: <>
      {dividers.map(line => <path key={line.left} d={`M${line.left} ${line.top}v${line.height}`} stroke={line.color} strokeWidth={line.width} />)}
      {items.map(({ icon, texts }) => <g key={icon.path}><path d={icon.path} transform={`translate(${icon.left} ${icon.top}) scale(${icon.scale})`} fill="none" stroke={layer.color} strokeWidth={icon.lineWidth} />{texts.map(text => <Line key={text.weight} {...text} />)}</g>)}
    </> };
  }
  const { box, lines, ...words } = placeWords(layer, textOf(layer, SAMPLE), page, measure);
  return { box, view: lines.map((line, index) => <Line key={index} {...words} {...line} color={layer.color} italic={layer.italic} />) };
}

// A layer on the certificate: dragged, or moved with the arrow keys; its corner changes the size.
function Layer({ layer, page, chosen, onChoose, onChange, onDelete }) {
  const held = useRef(null), { box, view } = draw(layer, page), grip = Math.max(page.width, page.height) * 0.009, thin = Math.max(0, 8 - box.height) / 2;
  const point = event => { const area = event.currentTarget.ownerSVGElement.getBoundingClientRect(); return { x: (event.clientX - area.left) / area.width, y: (event.clientY - area.top) / area.height }; };
  const release = event => { event.stopPropagation(); held.current = null; };
  function resize(event) {
    event.stopPropagation();
    if (!held.current) return;
    const { from, middle, half } = held.current, at = point(event), wide = Math.abs(at.x - middle.x) / half.x, high = Math.abs(at.y - middle.y) / half.y;
    onChange(layer.type === 'image' ? { width: within(from.width * wide, IMAGE_WIDTH) } : layer.type === 'shape' ? { width: within(from.width * wide, SHAPE_SIDE), height: within(from.height * high, SHAPE_SIDE) }
      : { size: Math.round(within(from.size * wide, SIZE) * 10) / 10 }, 'resize');
  }
  const frame = <rect x={box.left} y={box.top - thin} width={box.width} height={box.height + thin * 2} />;
  if (layer.locked) return <g className={chosen ? 'is-locked is-chosen' : 'is-locked'}>{view}{chosen && frame}</g>;
  return <g className={chosen ? 'is-chosen' : undefined} tabIndex="0" role="button" aria-pressed={chosen} aria-label={`${nameOf(layer)}: drag it, or move it with the arrow keys`}
    onFocus={onChoose}
    onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); const at = point(event); held.current = { x: layer.x - at.x, y: layer.y - at.y }; onChoose(); }}
    onPointerMove={event => { if (!held.current) return; const at = point(event); onChange({ x: centered(within(at.x + held.current.x)), y: within(at.y + held.current.y) }, 'move'); }}
    onPointerUp={release} onPointerCancel={release}
    onKeyDown={event => {
      if (event.key === 'Delete' && onDelete) { event.preventDefault(); return onDelete(); }
      const step = STEPS[event.key]; if (!step) return;
      event.preventDefault(); onChange({ x: within(layer.x + step[0] * 0.005), y: within(layer.y + step[1] * 0.005) }, 'move');
    }}>
    {view}{frame}
    {chosen && <circle className="certificate-grip" cx={box.left + box.width} cy={box.top + box.height + thin} r={grip}
      onPointerDown={event => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId);
        held.current = { from: layer, middle: { x: (box.left + box.width / 2) / page.width, y: (box.top + box.height / 2) / page.height }, half: { x: box.width / 2 / page.width, y: box.height / 2 / page.height } }; }}
      onPointerMove={resize} onPointerUp={release} onPointerCancel={release} />}
  </g>;
}

// The picture as it looks on screen (a phone's photo is turned by a hidden mark that a PDF ignores) and not larger than print needs.
const PICTURE_SIDE = 1600;
async function uploadPicture(file) {
  if (!['image/png', 'image/jpeg'].includes(file.type)) throw new Error('Choose a PNG or JPG picture.');
  const picture = await createImageBitmap(file).catch(() => { throw new Error('This picture could not be read. Export it again and upload the new file.'); });
  const scale = Math.min(1, PICTURE_SIDE / Math.max(picture.width, picture.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(picture.width * scale)), height: Math.max(1, Math.round(picture.height * scale)) });
  canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
  const body = await new Promise(resolve => canvas.toBlob(resolve, file.type, 0.92));
  return api(IMAGES, { method: 'POST', headers: { 'Content-Type': file.type, ...SILENT }, body });
}


// The settings of the chosen layer.
function Settings({ ui, layer, busy, onChange, onPicture }) {
  const number = (label, key, limits, { shown = value => value, saved = value => value } = {}) => <ui.Field label={label}><input type="number" required min={shown(limits.min)} max={shown(limits.max)} step="any" value={shown(layer[key] ?? 0)} onChange={event => onChange({ [key]: saved(Number(event.target.value)) }, key)} /></ui.Field>;
  const parts = { shown: percent, saved: value => round(value / 100) }, page = { min: 0, max: 1 };
  const select = (label, key, options) => <ui.Field label={label}><select value={layer[key]} onChange={event => onChange({ [key]: event.target.value })}>{options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}</select></ui.Field>;
  const words = isWords(layer);
  return <>
    {layer.type === 'text' && <div className="certificate-words"><ui.Field label="Text"><textarea required rows="3" maxLength={LIMITS.letters} dir="auto" value={layer.text} onChange={event => onChange({ text: event.target.value }, 'text')} /></ui.Field></div>}
    {layer.type === 'highlights' && Object.entries(HIGHLIGHT_LABELS).map(([key, label]) => <div key={key} className="certificate-words"><ui.Field label={`Words for “${label}”`}><input type="text" dir="auto" maxLength={LIMITS.label} placeholder={label} value={layer.labels?.[key] || ''} onChange={event => onChange({ labels: { ...layer.labels, [key]: event.target.value } }, key)} /></ui.Field></div>)}
    {'size' in layer && number('Font size', 'size', SIZE)}
    {'color' in layer && <ui.Field label="Colour"><input type="color" value={layer.color} onChange={event => onChange({ color: event.target.value }, 'color')} /></ui.Field>}
    {'align' in layer && select('Alignment', 'align', ALIGNMENTS.map(value => [value, value[0].toUpperCase() + value.slice(1)]))}
    {words && <>
      {select('Font', 'weight', Object.entries(WEIGHTS))}
      <ui.Field label="Font style"><select value={layer.italic ? 'italic' : 'normal'} onChange={event => onChange({ italic: event.target.value === 'italic' })}><option value="normal">Normal</option><option value="italic">Italic</option></select></ui.Field>
      {number('Letter spacing (%)', 'spacing', SPACING, parts)}
    </>}
    {layer.type === 'shape' && <>{select('Shape', 'kind', Object.entries(SHAPES))}{number('Width (%)', 'width', SHAPE_SIDE, parts)}{number('Height (%)', 'height', SHAPE_SIDE, parts)}{number('Outline (0 is filled)', 'thickness', THICKNESS)}</>}
    {layer.type === 'image' && number('Width (%)', 'width', IMAGE_WIDTH, parts)}
    {number('From the left (%)', 'x', page, parts)}{number('From the top (%)', 'y', page, parts)}
    {layer.type === 'image' && <div className="certificate-words"><ui.Field label="Replace with (PNG or JPG)"><input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={event => onPicture(event, onChange)} /></ui.Field></div>}
  </>;
}

const UNDO_STEPS = 60;
function Editor({ ui, template, onSaved }) {
  const [{ layers, past, future }, setDoc] = useState(() => ({ layers: layersOf(template.fields), past: [], future: [] })), [picked, setPicked] = useState(-1), [, setFontReady] = useState(false);
  const [state, setState] = useState({ busy: false, error: '' });
  const weights = [...new Set(layers.flatMap(layer => layer.type === 'highlights' ? ['bold', 'semibold'] : isWords(layer) ? [fontFor(textOf(layer, SAMPLE), layer.weight)] : []))].join();
  useEffect(() => { void Promise.all(weights.split(',').filter(Boolean).map(loadFont)).then(() => setFontReady({})); }, [weights]);
  // Changes of one kind that follow each other quickly, like a drag, are one step back.
  function edit(work, kind = '') {
    const now = Date.now();
    setDoc(doc => ({ layers: work(doc.layers), past: kind && kind === doc.kind && now - doc.at < 800 ? doc.past : [...doc.past.slice(1 - UNDO_STEPS), doc.layers], future: [], kind, at: now }));
  }
  const undo = () => { setPicked(-1); setDoc(doc => ({ layers: doc.past.at(-1), past: doc.past.slice(0, -1), future: [doc.layers, ...doc.future] })); };
  const redo = () => { setPicked(-1); setDoc(doc => ({ layers: doc.future[0], past: [...doc.past, doc.layers], future: doc.future.slice(1) })); };
  const change = index => (part, kind) => edit(current => current.map((layer, at) => at === index ? { ...layer, ...part } : layer), kind && `${index} ${kind}`);
  const add = (layer, at = layers.length) => { edit(current => current.toSpliced(at, 0, layer)); setPicked(at); };
  const remove = index => { edit(current => current.toSpliced(index, 1)); setPicked(-1); };
  const move = (from, to) => { edit(current => current.toSpliced(from, 1).toSpliced(to, 0, current[from])); setPicked(to); };
  const canDelete = layer => layer.type !== 'name';
  const layer = layers[picked], full = layers.length >= LIMITS.layers, words = { x: 0.5, y: 0.5, size: Math.max(SIZE.min, Math.round(template.page.height * 0.03)), color: '#1f2937', align: 'center' };
  async function pickPicture(event, use) {
    const input = event.target, [file] = input.files;
    if (!file) return;
    setState({ busy: true, error: '' });
    try { use(await uploadPicture(file)); setState({ busy: false, error: '' }); }
    catch (error) { setState({ busy: false, error: error.message }); }
    input.value = '';
  }
  async function save(event) {
    event.preventDefault();
    setState({ busy: true, error: '' });
    try {
      await api(`${API}/${template.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...SILENT }, body: JSON.stringify({ fields: { layers } }) });
      setState({ busy: false, error: '' });
      window.showSavedToast?.({ title: 'Certificate template saved and active' });
      onSaved();
    } catch (error) { setState({ busy: false, error: error.message }); }
  }
  return <form className="certificate-editor" onSubmit={save}>
    <div className="certificate-stage">
      <PdfPage url={`${API}/${template.id}/file`} label={`Certificate design ${template.fileName}`}>
        <svg viewBox={`0 0 ${template.page.width} ${template.page.height}`} aria-label="Layers on the certificate">
          {layers.map((item, index) => !item.hidden && <Layer key={index} layer={item} page={template.page} chosen={picked === index} onChoose={() => setPicked(index)} onChange={change(index)} onDelete={canDelete(item) ? () => remove(index) : undefined} />)}
        </svg>
      </PdfPage>
      <p className="sa-note">Click a part to change it. Drag it to move it, drag its corner dot to change its size, or use the arrow keys. The student's facts here are an example; each certificate prints the real ones.</p>
    </div>
    <div className="certificate-side">
      <div className="certificate-tools">
        <ui.Button small disabled={!past.length} onClick={undo}>Undo</ui.Button><ui.Button small disabled={!future.length} onClick={redo}>Redo</ui.Button>
      </div>
      <fieldset className="certificate-field"><legend>Add</legend>
        <div className="certificate-tools certificate-words">
          <ui.Button small disabled={full} onClick={() => add({ type: 'text', text: 'Your text', ...words, weight: 'regular' })}>Text</ui.Button>
          <ui.Button small disabled={full} onClick={() => add({ type: 'shape', kind: 'box', x: 0.5, y: 0.5, width: 0.3, height: 0.002, color: '#c8a04a', thickness: 0 })}>Line</ui.Button>
          <ui.Button small disabled={full} onClick={() => add({ type: 'shape', kind: 'box', x: 0.5, y: 0.5, width: 0.2, height: 0.1, color: '#c8a04a', thickness: 1 })}>Box</ui.Button>
          {Object.entries(AUTOMATIC).filter(([type]) => !layers.some(item => item.type === type)).map(([type, label]) => <ui.Button key={type} small disabled={full} onClick={() => add({ type, ...words, ...type !== 'highlights' && { weight: 'semibold' } })}>{label}</ui.Button>)}
        </div>
        <div className="certificate-words"><ui.Field label="Picture (signature, logo; PNG or JPG)"><input type="file" accept="image/png,image/jpeg" disabled={state.busy || full} onChange={event => pickPicture(event, picture => add({ type: 'image', ...picture, x: 0.5, y: 0.5, width: 0.2 }))} /></ui.Field></div>
      </fieldset>
      {layer && <fieldset className="certificate-field"><legend>{nameOf(layer)}</legend>
        <div className="certificate-tools certificate-words">
          <ui.Button small disabled={picked === layers.length - 1} onClick={() => move(picked, picked + 1)}>Bring forward</ui.Button>
          <ui.Button small disabled={!picked} onClick={() => move(picked, picked - 1)}>Send backward</ui.Button>
          {!(layer.type in AUTOMATIC) && <ui.Button small disabled={full} onClick={() => add({ ...layer, locked: undefined, x: within(layer.x + 0.02), y: within(layer.y + 0.02) }, picked + 1)}>Duplicate</ui.Button>}
          <ui.Button small onClick={() => change(picked)({ locked: !layer.locked })}>{layer.locked ? 'Unlock' : 'Lock'}</ui.Button>
          {canDelete(layer) && <><ui.Button small onClick={() => change(picked)({ hidden: !layer.hidden })}>{layer.hidden ? 'Show' : 'Hide'}</ui.Button><ui.Button small onClick={() => remove(picked)}>Delete</ui.Button></>}
        </div>
        <Settings ui={ui} layer={layer} busy={state.busy} onChange={change(picked)} onPicture={pickPicture} />
      </fieldset>}
      <fieldset className="certificate-field"><legend>Layers</legend>
        <ol className="certificate-layers">{layers.map((item, index) => <li key={index}><button type="button" aria-pressed={picked === index} onClick={() => setPicked(index)}><span>{nameOf(item)}</span>{(item.hidden || item.locked) && <small>{[item.hidden && 'Hidden', item.locked && 'Locked'].filter(Boolean).join(', ')}</small>}</button></li>).reverse()}</ol>
      </fieldset>
    </div>
    {state.error && <p className="certificate-error" role="alert">{state.error}</p>}
    <div className="certificate-actions"><ui.Button kind="primary" type="submit" busy={state.busy} disabled={!readFields({ layers })}>{template.active ? 'Save changes' : 'Save and set as active'}</ui.Button></div>
  </form>;
}

export function CertificateTemplates({ ui }) {
  const [templates, setTemplates] = useState(null), [openId, setOpenId] = useState(''), [state, setState] = useState({ busy: false, error: '' });
  async function load() {
    try { setTemplates((await api(API)).templates); }
    catch (error) { setState({ busy: false, error: error.message }); }
  }
  useEffect(() => { void load(); }, []);
  async function upload(event) {
    const input = event.target, [file] = input.files;
    if (!file) return;
    setState({ busy: true, error: '' });
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('The file is larger than 10 MB.');
      const { template } = await api(`${API}?name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': file.type || 'application/pdf', ...SILENT }, body: file });
      setTemplates(current => [template, ...current || []]);
      setOpenId(template.id);
      setState({ busy: false, error: '' });
    } catch (error) { setState({ busy: false, error: error.message }); }
    input.value = '';
  }
  async function addMiuDesign() {
    setState({ busy: true, error: '' });
    try {
      const { template } = await api(`${API}/miu`, { method: 'POST', headers: SILENT });
      setTemplates(current => [template, ...current]);
      setOpenId(template.id);
      setState({ busy: false, error: '' });
    } catch (error) { setState({ busy: false, error: error.message }); }
  }
  const open = templates?.find(item => item.id === openId) || templates?.find(item => item.active) || templates?.[0];
  return <div className="sa-panel">
    <div className="certificate-setup">
      <ui.Field label="Upload a design (PDF, PNG or JPG, up to 10 MB)"><input type="file" accept="application/pdf,image/png,image/jpeg" disabled={state.busy || !templates} onChange={upload} /></ui.Field>
      {templates?.length > 1 && <ui.Field label="Saved designs"><select value={open.id} onChange={event => setOpenId(event.target.value)}>
        {templates.map(item => <option key={item.id} value={item.id}>{`${item.fileName}, ${shortDate(item.createdAt)}${item.active ? ' (active)' : ''}`}</option>)}</select></ui.Field>}
      {templates && <div><ui.Button disabled={state.busy} onClick={addMiuDesign}>Add the MIU design</ui.Button></div>}
    </div>
    {state.busy && <p className="sa-note" role="status">Adding the design…</p>}
    {state.error && <p className="certificate-error" role="alert">{state.error}</p>}
    {!templates && !state.error && <p className="sa-note" role="status">Loading the certificate template…</p>}
    {templates && !open && <p className="sa-note">No design yet. Add the MIU design or upload your own, then move and change everything on it.</p>}
    {open && <>
      <p className="sa-note">{open.active ? `“${open.fileName}” is the active design. New certificates use it; certificates that were already issued do not change.` : `“${open.fileName}” is not in use yet. Change what you want, then save it as the active design.`}</p>
      <Editor key={open.id} ui={ui} template={open} onSaved={load} />
    </>}
  </div>;
}
