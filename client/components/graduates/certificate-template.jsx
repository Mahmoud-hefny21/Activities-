// "Manage Certificate Template": upload a design, place the two automatic texts and any texts and pictures of your own
// on it, save it as the active one.
import { useEffect, useRef, useState } from 'react';
import { ALIGNMENTS, FIELD_LABELS, fontFile, IMAGE_WIDTH, LIMITS, placeImage, placeLines, placeText, readFields, readingRuns, SIZE, SLANT, WEIGHTS } from '../../lib/certificate-layout.mjs';
import { api } from '../../lib/helpers.js';
import { shortDate } from '../../lib/admin-api.mjs';
import { PdfPage } from './pdf-page.jsx';

const API = '/api/graduates/templates', IMAGES = '/api/graduates/images', SILENT = { 'X-Miu-Silent': '1' };
const SAMPLE = { name: 'Student Full Name', count: '25' };
const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const within = value => Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;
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
  pen.font = `100px ${familyOf(weight)}`; pen.fontKerning = 'none';
  return pen.measureText(text).width * size / 100;
}

// Something on the certificate that is dragged, or moved with the arrow keys. box: its frame, in points.
function Movable({ label, at: place, box, chosen, onChoose, onMove, children }) {
  const held = useRef(null);
  const point = event => { const box = event.currentTarget.ownerSVGElement.getBoundingClientRect(); return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }; };
  return <g className={chosen ? 'is-chosen' : undefined} tabIndex="0" role="button" aria-pressed={chosen} aria-label={`${label}: drag it, or move it with the arrow keys`}
    onFocus={onChoose}
    onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); const at = point(event); held.current = { x: place.x - at.x, y: place.y - at.y }; onChoose(); }}
    onPointerMove={event => { if (!held.current) return; const at = point(event); onMove({ x: within(at.x + held.current.x), y: within(at.y + held.current.y) }); }}
    onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }}
    onKeyDown={event => { const step = STEPS[event.key]; if (!step) return; event.preventDefault(); onMove({ x: within(place.x + step[0] * 0.005), y: within(place.y + step[1] * 0.005) }); }}>
    <rect {...box} />
    {children}
  </g>;
}
const frame = (size, y, left, width, height) => ({ x: left - size * 0.2, y: y - height / 2, width: width + size * 0.4, height });
const inFont = weight => ({ fontFamily: familyOf(weight), fontKerning: 'none' });

function AutomaticText({ id, field, page, ...movable }) {
  const text = SAMPLE[id], { size, width, left, baseline } = placeText(field, page, value => textWidth(text, value, 'semibold'));
  return <Movable {...movable} label={FIELD_LABELS[id]} at={field} box={frame(size, field.y * page.height, left, width, size * 1.4)}>
    <text x={left} y={baseline} fontSize={size} fill={field.color} style={inFont('semibold')}>{text}</text>
  </Movable>;
}
function CustomText({ field, page, ...movable }) {
  const wide = (text, size) => textWidth(text, size, field.weight);
  const lines = placeLines(field, page, (line, size) => readingRuns(line).reduce((sum, run) => sum + wide(run.text, size), 0));
  const [{ size }] = lines, left = Math.min(...lines.map(line => line.left)), width = Math.max(...lines.map(line => line.width));
  return <Movable {...movable} at={field} box={frame(size, field.y * page.height, left, width, size * 1.4 * lines.length)}>
    {lines.map((line, index) => { let x = 0; return <g key={index} className="certificate-line" transform={`translate(${line.left} ${line.baseline})${field.italic ? ` skewX(${-SLANT})` : ''}`}>
      {readingRuns(line.text).map((run, at) => { const start = x; x += wide(run.text, size);
        return <text key={at} x={run.rtl ? x : start} fontSize={size} fill={field.color} xmlSpace="preserve" style={{ ...inFont(field.weight), direction: run.rtl ? 'rtl' : 'ltr', unicodeBidi: 'bidi-override' }}>{run.text}</text>; })}
    </g>; })}
  </Movable>;
}
function CustomImage({ field, page, onResize, ...movable }) {
  const { left, top, width, height } = placeImage(field, page), grip = Math.max(page.width, page.height) * 0.018, held = useRef(false);
  // The picture stays around its middle while its corner is dragged.
  const resize = event => { if (!held.current) return; event.stopPropagation(); const box = event.currentTarget.ownerSVGElement.getBoundingClientRect(); onResize(sized(2 * Math.abs((event.clientX - box.left) / box.width - field.x))); };
  return <Movable {...movable} at={field} box={{ x: left, y: top, width, height }}>
    <image href={`${IMAGES}/${field.fileId}`} x={left} y={top} width={width} height={height} preserveAspectRatio="none" />
    {movable.chosen && <circle className="certificate-grip" cx={left + width} cy={top + height} r={grip / 2}
      onPointerDown={event => { event.stopPropagation(); event.currentTarget.setPointerCapture(event.pointerId); held.current = true; }}
      onPointerMove={resize} onPointerUp={event => { event.stopPropagation(); held.current = false; }} onPointerCancel={() => { held.current = false; }} />}
  </Movable>;
}
const sized = value => Math.round(Math.min(IMAGE_WIDTH.max, Math.max(IMAGE_WIDTH.min, value)) * 10000) / 10000;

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

// The settings every text has, and where a text or picture stands.
const TextSettings = ({ ui, field, onChange }) => <>
  <ui.Field label="Font size"><input type="number" required min={SIZE.min} max={SIZE.max} step="any" value={field.size || ''} onChange={event => onChange({ size: Number(event.target.value) })} /></ui.Field>
  <ui.Field label="Colour"><input type="color" value={field.color} onChange={event => onChange({ color: event.target.value })} /></ui.Field>
  <ui.Field label="Alignment"><select value={field.align} onChange={event => onChange({ align: event.target.value })}>{ALIGNMENTS.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></ui.Field>
</>;
const PlaceSettings = ({ ui, field, onChange }) => <>
  <ui.Field label="From the left (%)"><input type="number" required min="0" max="100" step="any" value={percent(field.x)} onChange={event => onChange({ x: within(event.target.value / 100) })} /></ui.Field>
  <ui.Field label="From the top (%)"><input type="number" required min="0" max="100" step="any" value={percent(field.y)} onChange={event => onChange({ y: within(event.target.value / 100) })} /></ui.Field>
</>;

function Editor({ ui, template, onSaved }) {
  const [fields, setFields] = useState({ texts: [], images: [], ...template.fields }), [chosen, setChosen] = useState('name'), [, setFontReady] = useState(false);
  const [state, setState] = useState({ busy: false, error: '' });
  const weights = ['semibold', ...new Set(fields.texts.map(text => text.weight))].join();
  useEffect(() => { void Promise.all(weights.split(',').map(loadFont)).then(() => setFontReady({})); }, [weights]);
  const change = (key, part) => setFields(current => ({ ...current, [key]: { ...current[key], ...part } }));
  // list: texts or images. A layer is chosen as "texts-0".
  const changeIn = (list, index, part) => setFields(current => ({ ...current, [list]: current[list].map((item, at) => at === index ? { ...item, ...part } : item) }));
  const remove = (list, index) => { setFields(current => ({ ...current, [list]: current[list].filter((_, at) => at !== index) })); setChosen(''); };
  const add = (list, item) => { setFields(current => ({ ...current, [list]: [...current[list], item] })); setChosen(`${list}-${fields[list].length}`); };
  const layer = key => ({ page: template.page, chosen: chosen === key, onChoose: () => setChosen(key) });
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
      await api(`${API}/${template.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...SILENT }, body: JSON.stringify({ fields }) });
      setState({ busy: false, error: '' });
      window.showSavedToast?.({ title: 'Certificate template saved and active' });
      onSaved();
    } catch (error) { setState({ busy: false, error: error.message }); }
  }
  return <form className="certificate-editor" onSubmit={save}>
    <PdfPage url={`${API}/${template.id}/file`} label={`Certificate design ${template.fileName}`}>
      <svg viewBox={`0 0 ${template.page.width} ${template.page.height}`} aria-label="Texts on the certificate">
        {fields.images.map((field, index) => <CustomImage key={index} {...layer(`images-${index}`)} label={`Picture ${index + 1}`} field={field} onMove={place => changeIn('images', index, place)} onResize={width => changeIn('images', index, { width })} />)}
        {fields.texts.map((field, index) => <CustomText key={index} {...layer(`texts-${index}`)} label={`Text ${index + 1}`} field={field} onMove={place => changeIn('texts', index, place)} />)}
        {Object.keys(FIELD_LABELS).map(key => <AutomaticText key={key} {...layer(key)} id={key} field={fields[key]} onMove={place => change(key, place)} />)}
      </svg>
    </PdfPage>
    <p className="sa-note">Drag each text and picture to its place. A text that is too long for the page is printed smaller.</p>
    {Object.entries(FIELD_LABELS).map(([key, label]) => { const field = fields[key]; return <fieldset key={key} className="certificate-field" onFocus={() => setChosen(key)}>
      <legend>{label}</legend>
      <TextSettings ui={ui} field={field} onChange={part => change(key, part)} /><PlaceSettings ui={ui} field={field} onChange={part => change(key, part)} />
    </fieldset>; })}
    {fields.texts.map((field, index) => { const edit = part => changeIn('texts', index, part); return <fieldset key={`text-${index}`} className="certificate-field" onFocus={() => setChosen(`texts-${index}`)}>
      <legend>{`Text ${index + 1}`}</legend>
      <div className="certificate-words"><ui.Field label="Text"><textarea required rows="2" maxLength={LIMITS.letters} dir="auto" value={field.text} onChange={event => edit({ text: event.target.value })} /></ui.Field></div>
      <TextSettings ui={ui} field={field} onChange={edit} />
      <ui.Field label="Font weight"><select value={field.weight} onChange={event => edit({ weight: event.target.value })}>{Object.entries(WEIGHTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></ui.Field>
      <ui.Field label="Font style"><select value={field.italic ? 'italic' : 'normal'} onChange={event => edit({ italic: event.target.value === 'italic' })}><option value="normal">Normal</option><option value="italic">Italic</option></select></ui.Field>
      <PlaceSettings ui={ui} field={field} onChange={edit} />
      <div className="certificate-actions"><ui.Button small onClick={() => remove('texts', index)}>{`Delete text ${index + 1}`}</ui.Button></div>
    </fieldset>; })}
    {fields.images.map((field, index) => { const edit = part => changeIn('images', index, part); return <fieldset key={`image-${index}`} className="certificate-field" onFocus={() => setChosen(`images-${index}`)}>
      <legend>{`Picture ${index + 1}`}</legend>
      <ui.Field label="Width (%)"><input type="number" required min={percent(IMAGE_WIDTH.min)} max={percent(IMAGE_WIDTH.max)} step="any" value={percent(field.width) || ''} onChange={event => edit({ width: event.target.value / 100 })} /></ui.Field>
      <PlaceSettings ui={ui} field={field} onChange={edit} />
      <div className="certificate-words"><ui.Field label="Replace with (PNG or JPG)"><input type="file" accept="image/png,image/jpeg" disabled={state.busy} onChange={event => pickPicture(event, edit)} /></ui.Field></div>
      <div className="certificate-actions"><ui.Button small onClick={() => remove('images', index)}>{`Delete picture ${index + 1}`}</ui.Button></div>
    </fieldset>; })}
    <div className="certificate-setup">
      <ui.Field label="Add a picture (signature, logo; PNG or JPG)"><input type="file" accept="image/png,image/jpeg" disabled={state.busy || fields.images.length >= LIMITS.images} onChange={event => pickPicture(event, picture => add('images', { ...picture, x: 0.5, y: 0.75, width: 0.2 }))} /></ui.Field>
      <div><ui.Button disabled={fields.texts.length >= LIMITS.texts} onClick={() => add('texts', { text: 'Your text', x: 0.5, y: 0.3, size: Math.max(SIZE.min, Math.round(fields.name.size * 0.6)), color: fields.name.color, align: 'center', weight: 'regular', italic: false })}>Add a text</ui.Button></div>
    </div>
    {state.error && <p className="certificate-error" role="alert">{state.error}</p>}
    <div className="certificate-actions"><ui.Button kind="primary" type="submit" busy={state.busy} disabled={!readFields(fields)}>{template.active ? 'Save changes' : 'Save and set as active'}</ui.Button></div>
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
  const open = templates?.find(item => item.id === openId) || templates?.find(item => item.active) || templates?.[0];
  return <div className="sa-panel">
    <div className="certificate-setup">
      <ui.Field label="Upload a design (PDF, PNG or JPG, up to 10 MB)"><input type="file" accept="application/pdf,image/png,image/jpeg" disabled={state.busy || !templates} onChange={upload} /></ui.Field>
      {templates?.length > 1 && <ui.Field label="Saved designs"><select value={open.id} onChange={event => setOpenId(event.target.value)}>
        {templates.map(item => <option key={item.id} value={item.id}>{`${item.fileName}, ${shortDate(item.createdAt)}${item.active ? ' (active)' : ''}`}</option>)}</select></ui.Field>}
    </div>
    {state.busy && <p className="sa-note" role="status">Uploading the design…</p>}
    {state.error && <p className="certificate-error" role="alert">{state.error}</p>}
    {!templates && !state.error && <p className="sa-note" role="status">Loading the certificate template…</p>}
    {templates && !open && <p className="sa-note">No design yet. Upload one, then place the student's name, the number of activities, and your own texts and pictures on it.</p>}
    {open && <>
      <p className="sa-note">{open.active ? `“${open.fileName}” is the active design. New certificates use it; certificates that were already issued do not change.` : `“${open.fileName}” is not in use yet. Place the texts and pictures, then save it as the active design.`}</p>
      <Editor key={open.id} ui={ui} template={open} onSaved={load} />
    </>}
  </div>;
}
