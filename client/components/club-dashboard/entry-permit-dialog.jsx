// Home page, club dashboard: "New campus entry permit" dialog (React port of entry-permit-dashboard.js).
// The dialog and form stay server-rendered; React draws the people/items rows into #dashboardPermitItemsBody.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { whenReady } from '../../lib/when-ready.js';
import { el } from '../../lib/helpers.js';

let nextRow = 0;
const blankRow = (values = {}) => ({
  id: ++nextRow,
  quantity: String(Number(values.quantity) || 1),
  number: values.number || '',
  details: values.details || ''
});

export function EntryPermitDialog() {
  const [rows, setRows] = useState([]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  useEffect(() => {
    const dialog = el('entryPermitDialog'),
      openButton = el('openEntryPermitDialogBtn'),
      closeButton = el('closeEntryPermitDialogBtn');
    const form = el('dashboardEntryPermitForm'),
      addButton = el('addPermitItemRowBtn'),
      feedback = el('dashboardEntryPermitFeedback'),
      submitButton = el('submitEntryPermitBtn');
    if (!dialog || !openButton || !form || !el('dashboardPermitItemsBody')) return undefined;
    const pickers = [...document.querySelectorAll('[data-open-picker]')];
    const onPicker = event => {
      const input = el(event.currentTarget.dataset.openPicker);
      if (!input) return;
      try {
        if (typeof input.showPicker === 'function') input.showPicker();
        else {
          input.focus();
          input.click();
        }
      } catch {
        input.focus();
        input.click();
      }
    };
    const onOpen = () => {
      feedback.textContent = '';
      if (!rowsRef.current.length) setRows([blankRow()]);
      dialog.showModal();
    };
    const onClose = () => dialog.close();
    const onBackdrop = event => {
      if (event.target === dialog) dialog.close();
    };
    const onAdd = () => setRows(current => [...current, blankRow()]);
    const onSubmit = async event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      feedback.textContent = '';
      submitButton.disabled = true;
      const formData = new FormData(form);
      const permitItems = rowsRef.current.map(row => ({
        quantity: Number(row.quantity),
        number: row.number.trim(),
        details: row.details.trim()
      }));
      const payload = {
        title: formData.get('title'),
        date: formData.get('date'),
        time: formData.get('time'),
        location: formData.get('location'),
        permitItems,
        submit: true
      };
      try {
        const response = await fetch('/api/club/content/entry_permit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Could not submit this permit.');
        form.reset();
        setRows([blankRow()]);
        feedback.textContent = 'Entry permit submitted to Public Relations. You can follow its progress in Approval checkpoints.';
        window.dispatchEvent(new CustomEvent('club:entry-permit-submitted', { detail: result }));
      } catch (error) {
        feedback.textContent = error.message || 'Could not submit this permit.';
      } finally {
        submitButton.disabled = false;
      }
    };
    let live = true;
    whenReady(() => {
      if (!live) return;
      pickers.forEach(button => button.addEventListener('click', onPicker));
      openButton.addEventListener('click', onOpen);
      closeButton?.addEventListener('click', onClose);
      dialog.addEventListener('click', onBackdrop);
      addButton?.addEventListener('click', onAdd);
      form.addEventListener('submit', onSubmit);
    });
    return () => {
      live = false;
      pickers.forEach(button => button.removeEventListener('click', onPicker));
      openButton.removeEventListener('click', onOpen);
      closeButton?.removeEventListener('click', onClose);
      dialog.removeEventListener('click', onBackdrop);
      addButton?.removeEventListener('click', onAdd);
      form.removeEventListener('submit', onSubmit);
    };
  }, []);

  const body = el('dashboardPermitItemsBody');
  if (!body || !rows.length) return null;
  const change = (id, field) => event => {
    const { value } = event.target;
    setRows(current => current.map(row => (row.id === id ? { ...row, [field]: value } : row)));
  };
  // The last row is never removed: its fields are cleared instead.
  const remove = id =>
    setRows(current =>
      current.length > 1 ? current.filter(row => row.id !== id) : current.map(row => ({ ...row, quantity: '1', number: '', details: '' }))
    );
  return createPortal(
    rows.map(row => (
      <tr key={row.id}>
        <td data-label="Quantity">
          <input
            name="quantity"
            type="number"
            min="1"
            max="10000"
            step="1"
            value={row.quantity}
            onChange={change(row.id, 'quantity')}
            required
            aria-label="Quantity"
          />
        </td>
        <td data-label="Number / ID">
          <input name="number" maxLength={80} value={row.number} onChange={change(row.id, 'number')} required aria-label="Number or ID" />
        </td>
        <td data-label="Details">
          <input
            name="details"
            maxLength={1000}
            value={row.details}
            onChange={change(row.id, 'details')}
            required
            aria-label="Item or person details"
            placeholder="Name, equipment, or item details"
          />
        </td>
        <td data-label="Remove">
          <button className="entry-permit-row-remove" type="button" aria-label="Remove row" onClick={() => remove(row.id)}>
            ×
          </button>
        </td>
      </tr>
    )),
    body
  );
}
