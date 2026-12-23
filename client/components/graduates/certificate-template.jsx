// "Manage Certificate Template": upload a design, drag the two texts to their place, save it as the active one.
import { useEffect, useRef, useState } from 'react';
import { ALIGNMENTS, FIELD_LABELS, placeText, SIZE } from '../../lib/certificate-layout.mjs';
import { api } from '../../lib/helpers.js';
import { shortDate } from '../../lib/admin-api.mjs';
import { PdfPage } from './pdf-page.jsx';

const API = '/api/graduates/templates', SILENT = { 'X-Miu-Silent': '1' };
const SAMPLE = { name: 'Student Full Name', count: '25' };
const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const within = value => Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;
const percent = value => Math.round(value * 1000) / 10;

// The font of the PDF, so the texts look and measure the same here.
const FAMILY = 'MiuCertificate';
let font;
const loadFont = () => font ||= new FontFace(FAMILY, 'url(/assets/fonts/ibm-plex-sans-arabic-semibold.ttf)').load().then(face => document.fonts.add(face)).catch(() => { font = null; });
let pen;
function textWidth(text, size) {
  pen ||= document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  pen.font = `100px ${FAMILY}`; pen.fontKerning = 'none';
  return pen.measureText(text).width * size / 100;
}

function MovableText({ id, field, page, chosen, onChoose, onMove }) {
  const held = useRef(null), text = SAMPLE[id];
  const { size, width, left, baseline } = placeText(field, page, value => textWidth(text, value));
  const point = event => { const box = event.currentTarget.ownerSVGElement.getBoundingClientRect(); return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }; };
  return <g className={chosen ? 'is-chosen' : undefined} tabIndex="0" role="button" aria-pressed={chosen} aria-label={`${FIELD_LABELS[id]}: drag it, or move it with the arrow keys`}
    onFocus={onChoose}
    onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); const at = point(event); held.current = { x: field.x - at.x, y: field.y - at.y }; onChoose(); }}
    onPointerMove={event => { if (!held.current) return; const at = point(event); onMove({ x: within(at.x + held.current.x), y: within(at.y + held.current.y) }); }}
    onPointerUp={() => { held.current = null; }} onPointerCancel={() => { held.current = null; }}
    onKeyDown={event => { const step = STEPS[event.key]; if (!step) return; event.preventDefault(); onMove({ x: within(field.x + step[0] * 0.005), y: within(field.y + step[1] * 0.005) }); }}>
    <rect x={left - size * 0.2} y={field.y * page.height - size * 0.7} width={width + size * 0.4} height={size * 1.4} />
    <text x={left} y={baseline} fontSize={size} fill={field.color} style={{ fontFamily: FAMILY, fontKerning: 'none' }}>{text}</text>
  </g>;
}

function Editor({ ui, template, onSaved }) {
  const [fields, setFields] = useState(template.fields), [chosen, setChosen] = useState('name'), [, setFontReady] = useState(false);
  const [state, setState] = useState({ busy: false, error: '' });
  useEffect(() => { void loadFont().then(() => setFontReady(true)); }, []);
  const change = (key, part) => setFields(current => ({ ...current, [key]: { ...current[key], ...part } }));
  const inRange = value => value >= SIZE.min && value <= SIZE.max;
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
        {Object.keys(FIELD_LABELS).map(key => <MovableText key={key} id={key} field={fields[key]} page={template.page} chosen={chosen === key} onChoose={() => setChosen(key)} onMove={place => change(key, place)} />)}
      </svg>
    </PdfPage>
    <p className="sa-note">Drag each text to its place. A name that is too long for the page is printed smaller.</p>
    {Object.entries(FIELD_LABELS).map(([key, label]) => { const field = fields[key]; return <fieldset key={key} className="certificate-field" onFocus={() => setChosen(key)}>
      <legend>{label}</legend>
      <ui.Field label="Font size"><input type="number" required min={SIZE.min} max={SIZE.max} step="any" value={field.size || ''} onChange={event => change(key, { size: Number(event.target.value) })} /></ui.Field>
      <ui.Field label="Colour"><input type="color" value={field.color} onChange={event => change(key, { color: event.target.value })} /></ui.Field>
      <ui.Field label="Alignment"><select value={field.align} onChange={event => change(key, { align: event.target.value })}>{ALIGNMENTS.map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></ui.Field>
      <ui.Field label="From the left (%)"><input type="number" required min="0" max="100" step="any" value={percent(field.x)} onChange={event => change(key, { x: within(event.target.value / 100) })} /></ui.Field>
      <ui.Field label="From the top (%)"><input type="number" required min="0" max="100" step="any" value={percent(field.y)} onChange={event => change(key, { y: within(event.target.value / 100) })} /></ui.Field>
    </fieldset>; })}
    {state.error && <p className="certificate-error" role="alert">{state.error}</p>}
    <div className="certificate-actions"><ui.Button kind="primary" type="submit" busy={state.busy} disabled={!inRange(fields.name.size) || !inRange(fields.count.size)}>{template.active ? 'Save changes' : 'Save and set as active'}</ui.Button></div>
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
    {templates && !open && <p className="sa-note">No design yet. Upload one, then place the student's name and the number of activities on it.</p>}
    {open && <>
      <p className="sa-note">{open.active ? `“${open.fileName}” is the active design. New certificates use it; certificates that were already issued do not change.` : `“${open.fileName}” is not in use yet. Place both texts, then save it as the active design.`}</p>
      <Editor key={open.id} ui={ui} template={open} onSaved={load} />
    </>}
  </div>;
}
