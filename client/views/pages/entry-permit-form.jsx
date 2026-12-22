// The page at /pages/entry-permit-form.html, served by Express (services/platform/react-pages.js) from this file.
import { useRef, useState } from 'react';
import { ContentStudio, PickerIcon, fileToDataUrl, openPicker } from '../../components/content/content-studio.jsx';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <title>{"Entry Permit · MIU Activities"}</title>
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/pages/content-form.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <script src={asset('/assets/js/feed-media.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container" data-react-root></main>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>.
let nextRow = 0;
const newRow = (values = {}) => ({ key: ++nextRow, quantity: String(Number(values.quantity) || 1), number: values.number || '', details: values.details || '' });

export function App() {
  const [rows, setRows] = useState(() => [newRow()]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const image = useRef('');
  const edit = (key, field, value) => setRows(list => list.map(row => (row.key === key ? { ...row, [field]: value } : row)));
  const removeRow = key => setRows(list => (list.length > 1 ? list.filter(row => row.key !== key) : list.map(row => ({ ...row, number: '', details: '' }))));
  const value = (form, id) => form.elements[id].value;
  const collect = form => ({
    title: value(form, 'titleInput'), date: value(form, 'dateInput'), time: value(form, 'timeInput'), location: value(form, 'locationInput'),
    permitItems: rowsRef.current.map(row => ({ quantity: Number(row.quantity), number: row.number.trim(), details: row.details.trim() })),
    image: image.current
  });
  function fill(form, item) {
    for (const [id, key] of [['titleInput', 'title'], ['dateInput', 'date'], ['timeInput', 'time'], ['locationInput', 'location']]) form.elements[id].value = item[key] || '';
    setRows((item.permitItems?.length ? item.permitItems : [{}]).map(newRow));
    image.current = item.image || '';
  }
  const reset = () => { image.current = ''; setRows([newRow()]); };
  const picker = id => () => openPicker(document.getElementById(id));
  return (
    <ContentStudio type="entry_permit" pageTitle="Entry Permit" label="ENTRY PERMIT" formTitle="New Entry Permit" listTitle="Your Entry Permits"
      formNote={<><p className="meta">Flow: PR → Security → PR final approval.</p>{' '}</>} feedbackProps={{ role: 'status', 'aria-live': 'polite' }}
      collect={collect} fill={fill} reset={reset}>
      <label htmlFor="titleInput">Request title</label>
      {' '}
      <input id="titleInput" required maxLength="140" />
      {' '}
      <div className="entry-permit-field">
        <label htmlFor="dateInput">Requested date</label>
        {' '}
        <div className="entry-permit-picker">
          <input id="dateInput" type="date" />
          {' '}
          <button type="button" data-open-picker="dateInput" aria-label="Choose requested date" title="Choose date" onClick={picker('dateInput')}><PickerIcon kind="date" /></button>
        </div>
      </div>
      {' '}
      <div className="entry-permit-field">
        <label htmlFor="timeInput">Entry time</label>
        {' '}
        <div className="entry-permit-picker">
          <input id="timeInput" type="time" />
          {' '}
          <button type="button" data-open-picker="timeInput" aria-label="Choose entry time" title="Choose time" onClick={picker('timeInput')}><PickerIcon kind="time" /></button>
        </div>
      </div>
      {' '}
      <label htmlFor="locationInput">Campus location / destination</label>
      {' '}
      <input id="locationInput" maxLength="120" />
      {' '}
      <section className="entry-permit-items-section" aria-labelledby="permitItemsTitle">
        <div className="entry-permit-items-heading">
          <div>
            <h3 id="permitItemsTitle">People and items to bring in</h3>
          </div>
          {' '}
          <button id="addEntryPermitRowBtn" className="secondary-btn" type="button" onClick={() => setRows(list => [...list, newRow()])}>Add row</button>
        </div>
        {' '}
        <div className="entry-permit-table-wrap">
          <table className="entry-permit-table">
            <thead>
              <tr>
                <th scope="col">Quantity</th>
                <th scope="col">Number / ID</th>
                <th scope="col">Details</th>
                <th scope="col">Action</th>
              </tr>
            </thead>
            <tbody id="entryPermitItemsBody">
              {rows.map(row => (
                <tr key={row.key}>
                  <td data-label="Quantity"><input name="quantity" type="number" min="1" max="10000" step="1" required aria-label="Quantity" value={row.quantity} onChange={event => edit(row.key, 'quantity', event.target.value)} /></td>
                  <td data-label="Number / ID"><input name="number" maxLength="80" required aria-label="Number or ID" value={row.number} onChange={event => edit(row.key, 'number', event.target.value)} /></td>
                  <td data-label="Details"><input name="details" maxLength="1000" required aria-label="Item or person details" placeholder="Name, equipment, or item details" value={row.details} onChange={event => edit(row.key, 'details', event.target.value)} /></td>
                  <td data-label="Remove"><button className="entry-permit-row-remove" type="button" aria-label="Remove row" onClick={() => removeRow(row.key)}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {' '}
      <label htmlFor="imageInput">Supporting image</label>
      {' '}
      <input id="imageInput" type="file" accept="image/*" onChange={async event => { const file = event.currentTarget.files[0]; if (file) image.current = await fileToDataUrl(file); }} />
    </ContentStudio>
  );
}
