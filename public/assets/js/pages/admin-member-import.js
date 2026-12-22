// Admin tool: import club members from the standard members sheet. The admin first sees a preview of every
// row (added, updated or error), then confirms. Nothing is saved before the confirmation.
(() => {
  'use strict';
  // Header text -> field. Matching is loose so small wording changes in the sheet still work.
  const COLUMNS = [
    ['name', /full\s*name|^name$/i], ['phone', /phone|mobile/i], ['universityId', /miu\s*id|university\s*id|student\s*id/i],
    ['email', /e-?mail/i], ['faculty', /faculty|major/i], ['clubName', /club\s*name|^club$/i],
    ['boardPosition', /board\s*position/i], ['role', /role|position/i], ['committee', /committee/i]
  ];
  const loadExcel = () => window.ExcelJS ? Promise.resolve(window.ExcelJS) : new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = '/assets/vendor/exceljs.min.js'; script.async = true;
    script.onload = () => window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('Excel reader failed to start.'));
    script.onerror = () => reject(new Error('Excel reader could not be loaded.')); document.head.append(script);
  });
  const text = (cell) => {
    const value = cell?.value;
    if (value == null) return '';
    if (typeof value === 'object') return value.text || value.result || (value.richText || []).map(part => part.text).join('') || value.hyperlink?.replace(/^mailto:/i, '') || '';
    return String(value);
  };

  // Reads every members sheet in the workbook (one sheet per club is common) into one grid with a single header,
  // skipping summary sheets and blank rows. origins[i] says where grid row i+1 came from, for the preview.
  // The server then recognises the columns and fixes mistakes (see excel-autofix).
  const normalizeHeader = value => String(value || '').toLowerCase().replace(/\s+/g, ' ').trim();
  async function readGrid(file) {
    const ExcelJS = await loadExcel();
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const header = [], rows = [], origins = [null];
    for (const sheet of workbook.worksheets) {
      // A members sheet has a name column and an email column in one of its top 10 rows.
      let headerRow = 0, labels = [];
      for (let r = 1; r <= Math.min(10, sheet.rowCount) && !headerRow; r++) {
        const cells = []; for (let col = 1; col <= sheet.columnCount; col++) cells.push(normalizeHeader(text(sheet.getRow(r).getCell(col))));
        if (cells.some(cell => /full\s*name|^name$/.test(cell)) && cells.some(cell => /e-?mail/.test(cell))) { headerRow = r; labels = cells; }
      }
      if (!headerRow) continue;
      // Columns are matched to the first sheet's header by their text, so a sheet with a different column order still lines up.
      const target = labels.map(label => {
        if (!label) return -1;
        let index = header.indexOf(label);
        if (index < 0) { header.push(label); index = header.length - 1; }
        return index;
      });
      for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r), cells = [];
        target.forEach((index, col) => { if (index >= 0) cells[index] = text(row.getCell(col + 1)).trim(); });
        if (!cells.some(Boolean)) continue;
        rows.push(cells); origins.push(`${sheet.name}, row ${r}`);
      }
    }
    if (!rows.length) throw new Error('No members sheet was found. Each sheet needs a header row with Full Name and MIU Email Address.');
    if (rows.length > 3000) throw new Error(`The workbook has ${rows.length.toLocaleString()} member rows. Upload up to 3,000 at a time (split the workbook into two files).`);
    const grid = [header, ...rows.map(cells => Array.from({ length: header.length }, (_, i) => cells[i] || ''))];
    return { grid, origins };
  }
  async function downloadCleaned(rows, changes) {
    const ExcelJS = await loadExcel();
    const book = new ExcelJS.Workbook(), sheet = book.addWorksheet('Members (cleaned)');
    const heads = [['name', 'Full Name'], ['phone', 'Phone Number'], ['universityId', 'MIU ID'], ['email', 'MIU Email Address'], ['faculty', 'Faculty'], ['clubName', 'Club Name'], ['role', 'Role / Position in the club'], ['boardPosition', 'Board Position'], ['committee', 'Member Committee']];
    sheet.addRow(heads.map(h => h[1])).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    sheet.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFA8202B' } }; });
    const labels = { name: 'Full Name', phone: 'Phone Number', universityId: 'MIU ID', email: 'MIU Email Address', faculty: 'Faculty', clubName: 'Club Name', role: 'Role / Position', boardPosition: 'Board Position', committee: 'Member Committee' };
    for (const r of rows) {
      const row = sheet.addRow(heads.map(([f]) => r[f] || ''));
      heads.forEach(([f], i) => { const fix = changes.find(c => c.rowNumber === r.rowNumber && c.column === labels[f]); if (fix) { const cell = row.getCell(i + 1); cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3C4' } }; cell.note = `${fix.why}. Was: ${fix.before || '(empty)'}`; } });
    }
    sheet.columns.forEach(col => { col.width = 24; }); sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: heads.length } };
    const blob = new Blob([await book.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'members-cleaned.xlsx' });
    link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }

  // The same uploader serves the admin (every club) and a club's owners (their club only, endpoint and host given).
  window.mountAdminMemberImport = ({ request, escape, invalidate, refresh, host = null, endpoint = '/api/admin/members/import', clubName = '' }) => {
    const $ = id => document.getElementById(id);
    (host || $('toolContent')).innerHTML = `<section class="v2-excel-review">
      ${clubName ? `<p class="v2-panel-note">Upload ${escape(clubName)}’s members: download the template, fill it in, then upload it. Columns: <b>Full Name, Phone Number, MIU ID, MIU Email Address, Faculty, Club Name, Role / Position in the club, Board Position, Member Committee</b>. Full Name and MIU Email Address are required. Messy sheets are fine: titles above the header, extra spaces, wrong capital letters, email and phone typos and misspelled club names are fixed automatically, and every fix is shown before saving. Every row is compared with the website: new people are added, anything that differs (even one letter) is updated to the file, identical rows are skipped and nobody is added twice. Members missing from the file are listed and kept. Nothing is saved until you confirm.</p>`
        : `<p class="v2-panel-note">You see every change before it is saved. Members missing from the file are kept.</p>
        <details class="ad-more"><summary>How the sheet is read</summary><ul>
          <li>One sheet for all clubs, or one for each club. Summary sheets are skipped.</li>
          <li>Needed: <b>Full Name, MIU Email Address, Club Name</b>.</li>
          <li>Also read: Phone Number, MIU ID, Faculty, Role / Position in the club, Board Position, Member Committee.</li>
          <li>Typos in emails, phones and club names are fixed, and each fix is listed.</li></ul></details>`}
      <label class="v2-form">Members workbook (.xlsx)<input id="memberImportFile" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>
      <p id="memberImportStatus" class="v2-panel-note" role="status" aria-live="polite"></p>
      <div id="memberImportActions" hidden><button id="memberImportConfirm" type="button" class="v2-action">Import members</button></div>
      <div id="memberImportPreview"></div></section>`;
    $('memberImportFile').closest('label').before(window.MiuImportTemplates?.button('members') || '');
    const input = $('memberImportFile'), status = $('memberImportStatus'), preview = $('memberImportPreview'), actions = $('memberImportActions'), confirm = $('memberImportConfirm');
    let grid = [], origins = [], cleaned = null;
    // Where a grid row came from (sheet and row), shown in the preview; falls back to the grid row number.
    const where = rowNumber => rowNumber ? origins[rowNumber - 1] || String(rowNumber) : '—';
    const render = (result) => {
      const badge = s => ({ error: 'Error', updated: 'Update', added: 'Add', unchanged: 'No change', missing: 'Not in file' })[s] || s;
      // Changes first; identical rows and members missing from the file are folded below.
      const rowHtml = rows => rows.map(r => `<tr class="member-import-${escape(r.status)}"><td>${escape(where(r.rowNumber))}</td><td>${badge(r.status)}</td><td>${escape(r.name)}</td><td>${escape(r.email)}</td><td>${escape(r.club)}</td><td>${escape(r.message)}</td></tr>`).join('');
      const table = rows => `<div class="v2-table-wrap"><table class="v2-table"><thead><tr><th>Sheet / row</th><th>Result</th><th>Name</th><th>Email</th><th>Club</th><th>Details</th></tr></thead><tbody>${rowHtml(rows)}</tbody></table></div>`;
      const changed = result.rows.filter(r => ['added', 'updated', 'error'].includes(r.status));
      const same = result.rows.filter(r => r.status === 'unchanged'), notInFile = result.rows.filter(r => r.status === 'missing');
      const fixes = result.fixes?.changes || [];
      if (result.cleanedRows) cleaned = { rows: result.cleanedRows, changes: fixes };
      const fixTable = fixes.length ? `<details class="v2-autofix" open><summary><b>${fixes.length}</b> automatic fix${fixes.length === 1 ? '' : 'es'} — only mistakes and formatting were changed</summary>
        <div class="v2-table-wrap"><table class="v2-table"><thead><tr><th>Sheet / row</th><th>Column</th><th>Before</th><th>After</th><th>Why</th></tr></thead><tbody>
        ${fixes.map(f => `<tr><td>${escape(where(f.rowNumber))}</td><td>${escape(f.column)}</td><td>${escape(f.before || '(empty)')}</td><td><b>${escape(f.after)}</b></td><td>${escape(f.why)}</td></tr>`).join('')}</tbody></table></div>
        <button type="button" class="v2-action secondary" id="memberImportDownload">Download the cleaned sheet</button></details>` : (result.fixes ? '<p class="v2-panel-note">The sheet was already clean: no fixes needed.</p>' : '');
      preview.innerHTML = fixTable + `<p class="v2-panel-note"><b>${result.added}</b> to add · <b>${result.updated}</b> to update · <b>${result.unchanged || 0}</b> unchanged (skipped) · <b>${result.missing || 0}</b> not in the file (kept) · <b>${result.errors}</b> with errors${result.otherClubs ? ` · ${result.otherClubs} rows for other clubs skipped` : ''}</p>`
        + (changed.length ? table(changed) : '<p class="v2-panel-note">Nothing to add or update: the website already matches this file.</p>')
        + (same.length ? `<details class="v2-autofix"><summary><b>${same.length}</b> unchanged: same as the website, skipped</summary>${table(same)}</details>` : '')
        + (notInFile.length ? `<details class="v2-autofix"><summary><b>${notInFile.length}</b> on the website but not in this file: kept as is</summary>${table(notInFile)}</details>` : '');
      $('memberImportDownload')?.addEventListener('click', () => cleaned && downloadCleaned(cleaned.rows, cleaned.changes));
    };
    input.addEventListener('change', async () => {
      actions.hidden = true; preview.replaceChildren(); grid = []; origins = []; cleaned = null;
      const file = input.files?.[0]; if (!file) return;
      if (file.size > 20 * 1024 * 1024) { status.textContent = 'The workbook is larger than 20 MB.'; return; }
      status.textContent = 'Reading the workbook…';
      try {
        ({ grid, origins } = await readGrid(file));
        status.textContent = 'Checking and fixing the sheet…';
        const result = await request(endpoint, { method: 'POST', body: JSON.stringify({ grid, dryRun: true }) });
        render(result);
        status.textContent = result.added + result.updated ? 'Review the preview, then import. Rows with errors are skipped.' : 'No rows can be imported. Fix the errors in the sheet and upload it again.';
        actions.hidden = !(result.added + result.updated);
      } catch (error) { status.textContent = error.message || 'The workbook could not be read.'; }
    });
    confirm.addEventListener('click', async () => {
      confirm.disabled = true; status.textContent = 'Importing members…';
      try {
        const result = await request(endpoint, { method: 'POST', body: JSON.stringify({ grid }) });
        render(result);
        status.textContent = `Done: ${result.added} added, ${result.updated} updated, ${result.unchanged || 0} unchanged${clubName ? '' : ` across ${result.savedClubs} clubs`}. ${result.errors ? result.errors + ' rows with errors were skipped.' : ''}`;
        actions.hidden = true; input.value = '';
        invalidate?.('members'); refresh?.();
      } catch (error) { status.textContent = error.message || 'Members could not be imported.'; }
      finally { confirm.disabled = false; }
    });
  };
})();
