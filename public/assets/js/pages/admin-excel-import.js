(() => {
  'use strict';
  window.mountAdminExcelImport = ({ host, read, request, escape, invalidate, refresh }) => {
    const $ = id => document.getElementById(id);
    host.innerHTML = `<section class="v2-excel-review"><p class="v2-panel-note">You see every change before it is saved, and the last import can be undone.</p><details class="ad-more"><summary>How the sheet is read</summary><ul><li>Clubs are matched by name: a known club is updated, a new one is added.</li><li>The president, vice presidents and Faculty Advisor get their dashboards.</li></ul></details><div id="excelTemplateSlot"></div><div id="excelReviewUndo" class="v2-panel-note" role="status"></div><label>Club workbook (.xlsx)<input id="excelReviewFile" type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label><p id="excelReviewStatus" class="v2-panel-note" role="status"></p><div id="excelReviewPreview"></div></section>`;
    if (window.MiuImportTemplates) $('excelTemplateSlot').append(window.MiuImportTemplates.button('clubs'));
    const input = $('excelReviewFile'),
      status = $('excelReviewStatus'),
      preview = $('excelReviewPreview'),
      undoHost = $('excelReviewUndo');
    let activeLogRows = [],
      activeImportId,
      renderActiveLog = () => {},
      importing = false,
      undoing = false,
      latestRevision = 0;
    const displayUndo = entry => {
      undoHost.replaceChildren();
      if (!entry.importId) {
        undoHost.textContent = entry.unreadable
          ? 'The latest club import was made on another server and can only be undone there.'
          : 'No saved club import yet.';
        return;
      }
      const title = document.createElement('strong');
      title.textContent = entry.source?.fileName || 'Latest club import';
      const summary = document.createElement('p');
      const date = entry.timestamp ? new Date(entry.timestamp).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '';
      const sheets = entry.source?.sheetNames?.join(', ');
      summary.textContent = [
        sheets && `Sheets: ${sheets}`,
        date,
        `${entry.imported} clubs saved (${entry.created} added, ${entry.updated} updated)`,
        entry.undone && 'Undone'
      ]
        .filter(Boolean)
        .join(' · ');
      undoHost.append(title, summary);
      if (!entry.available) return;
      const { importId } = entry;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'v2-action';
      button.textContent = 'Undo latest import';
      button.disabled = importing || undoing;
      const message = document.createElement('span');
      message.className = 'v2-panel-note';
      message.setAttribute('role', 'status');
      button.addEventListener('click', async () => {
        if (
          importing ||
          undoing ||
          !(await window.miuConfirmAction({
            title: 'Undo this import?',
            message: 'The previous club data and roles come back. Clubs added by this import are removed if they have no new activity.',
            confirm: 'Undo import',
            danger: true
          })) ||
          importing ||
          undoing
        )
          return;
        undoing = true;
        button.disabled = true;
        message.textContent = 'Restoring the clubs to their pre-import state…';
        try {
          const result = await request('/api/admin/clubs/import/undo', { method: 'POST', body: JSON.stringify({ importId }) });
          if (activeImportId === importId) {
            for (const row of activeLogRows)
              if (['inserted', 'updated', 'unconfirmed'].includes(row.logState)) {
                row.logState = 'undone';
                row.logReason = 'This import was undone. The club was restored to its previous state or removed if newly created.';
              }
            renderActiveLog();
          }
          displayUndo({ ...entry, available: false, undone: true });
          status.textContent = result.message || 'The latest import was undone.';
          invalidate();
          refresh();
        } catch (error) {
          button.disabled = false;
          message.textContent = error.message || 'The import could not be safely undone.';
        } finally {
          undoing = false;
        }
      });
      undoHost.append(button, message);
    };
    async function refreshLatestImport() {
      const revision = ++latestRevision;
      try {
        const entry = await request('/api/admin/clubs/import/undo/latest');
        if (revision === latestRevision) displayUndo(entry);
      } catch {
        if (revision === latestRevision && !undoHost.hasChildNodes())
          undoHost.textContent = 'Latest import details are temporarily unavailable.';
      }
    }
    void refreshLatestImport();
    // Reset the native file input before opening the picker so choosing the
    // same workbook again always fires `change` (including after a retry).
    input.addEventListener('click', () => {
      if (!input.disabled) input.value = '';
    });
    let libraryPromise;
    const loadExcel = () => {
      if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
      if (!libraryPromise)
        libraryPromise = new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = '/assets/vendor/exceljs.min.js';
          script.async = true;
          script.onload = () => (window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('Excel reader failed to start.')));
          script.onerror = () => {
            libraryPromise = null;
            reject(new Error('Excel reader failed to load. Check your connection.'));
          };
          document.head.append(script);
        });
      return libraryPromise;
    };
    const cellText = value => {
      if (value == null) return '';
      if (value instanceof Date) return value.toISOString();
      if (typeof value === 'object') {
        if (Array.isArray(value.richText)) return value.richText.map(part => part.text || '').join('');
        if (value.text !== undefined) return String(value.text);
        if (value.result !== undefined) return cellText(value.result);
        if (value.hyperlink) return String(value.hyperlink);
        return '';
      }
      return String(value);
    };
    const normalize = value =>
      String(value || '')
        .normalize('NFKC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase('en-US');
    const knownAliases = new Map([
      ['miu theatre', 'theater'],
      ['tuners', 'tunners'],
      ['ieee miu sb', 'ieee'],
      ['miu-munal', 'mun']
    ]);
    const importKey = name => knownAliases.get(normalize(name)) || normalize(name);
    // Spelling variants of an existing club update it instead of creating a duplicate (club-names.js).
    const findExisting = (clubs, name) =>
      clubs.get(normalize(name)) || clubs.get(importKey(name)) || window.MiuClubNames?.findClub([...new Set(clubs.values())], name) || null;
    const isSummaryRow = name =>
      window.MiuClubNames ? window.MiuClubNames.isSummaryRow(name) : /^(grand\s+)?totals?$/i.test(String(name || '').trim());
    const validEmail = value => /^[a-z0-9._%+-]+@miuegypt\.edu\.eg$/i.test(String(value || '').trim());
    const officerFields = ['presidentEmail', 'vicePresidentEmail', 'secondVicePresidentEmail', 'supervisorEmail'];
    const countAssignments = rows => rows.reduce((count, row) => count + officerFields.filter(field => row[field]).length, 0);
    function describeChanges(item) {
      if (!item.existing) return 'New club';
      const club = item.existing;
      const compare = (incoming, saved) => {
        const normalize = value =>
          String(value ?? '')
            .normalize('NFKC')
            .trim()
            .replace(/\s+/g, ' ');
        return Boolean(normalize(incoming)) && normalize(incoming) !== normalize(saved);
      };
      const changes = [];
      for (const [field, label] of [
        ['name', 'Name'],
        ['category', 'Category'],
        ['description', 'Description']
      ]) {
        if (compare(item[field], club[field])) changes.push(label);
      }
      for (const [field, label] of [
        ['mission', 'Mission'],
        ['vision', 'Vision'],
        ['facultyAdvisor', 'Faculty Advisor'],
        ['clubNumber', 'Club number'],
        ['socialLinks', 'Social links']
      ]) {
        const saved = field === 'socialLinks' ? (club.profile?.socialLinks || []).join(' ') : club.profile?.[field];
        if (compare(item[field], saved)) changes.push(label);
      }
      for (const [role, label] of [
        ['president', 'President'],
        ['vicePresident', 'Vice President'],
        ['secondVicePresident', 'Second Vice President'],
        ['supervisor', 'Faculty Advisor']
      ]) {
        if (
          ['Name', 'Email', 'UniversityId', 'Phone', 'FacultyYear'].some(field =>
            compare(item[role + field], club.officers?.[role]?.[field[0].toLowerCase() + field.slice(1)])
          )
        )
          changes.push(label);
      }
      if (item.imageFile || item.logoLink) changes.push('Logo if available');
      return changes.join(', ') || 'No changes detected';
    }
    const imageFile = (workbook, id, club) => {
      const image = workbook.getImage(id),
        ext = String(image?.extension || '').toLowerCase();
      const type = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext];
      if (!image?.buffer || !type) return null;
      const bytes = image.buffer instanceof Uint8Array ? image.buffer : new Uint8Array(image.buffer);
      if (!bytes.length || bytes.length > 10 * 1024 * 1024) return null;
      const filename = `${String(club || 'club').replace(/[^a-z0-9_-]+/gi, '-')}.${ext}`;
      return new File([bytes], filename, { type });
    };

    // Same email clean-up as the server: spaces, capitals, "mailto:" and common MIU domain typos.
    const fixEmail = value =>
      String(value || '')
        .replace(/^mailto:/i, '')
        .replace(/\s+/g, '')
        .toLowerCase()
        .replace(
          /@(miu\s*egypt|miuegpyt|miuegyp|miuegy|miuegytp|muiegypt|miuegpt|miuegyptt)(\.edu)?(\.eg|\.com|\.eg\.com)?$/,
          '@miuegypt.edu.eg'
        )
        .replace(/@miuegypt(\.edu)?(\.com)?$/, '@miuegypt.edu.eg');
    // The header can be below a title row: the first of the top 10 rows with a "Club Name" (or plain "Club") column.
    const isClubHeader = label => /club name/.test(label) || label === 'club';
    const hasClubHeader = (sheet, r) => {
      let hit = false;
      sheet.getRow(r).eachCell(cell => {
        if (isClubHeader(normalize(cellText(cell.value)))) hit = true;
      });
      return hit;
    };
    const findHeaderRow = sheet => {
      for (let r = 1; r <= Math.min(10, sheet.rowCount); r++) {
        // A group row ("CLUB | PRESIDENT | …") can also say "Club": the field row right below it is the header.
        if (hasClubHeader(sheet, r)) return r < sheet.rowCount && hasClubHeader(sheet, r + 1) ? r + 1 : r;
      }
      return 0;
    };
    // Two-row headers: a group row (PRESIDENT, VICE PRESIDENT…) above the field row (Name, Email…) becomes
    // "president email", "vice president email". Merged group cells carry across the columns they cover.
    const headerLabels = (sheet, headerRow) => {
      const labels = new Map();
      let group = '';
      // A group row has at least two different labels; a single merged title above the header is not one.
      const above = headerRow > 1 ? sheet.getRow(headerRow - 1) : null;
      const aboveValues = new Set();
      if (above)
        for (let col = 1; col <= sheet.columnCount; col++) {
          const value = normalize(cellText(above.getCell(col).value));
          if (value) aboveValues.add(value);
        }
      const groupRow = aboveValues.size >= 2 ? above : null;
      for (let col = 1; col <= sheet.columnCount; col++) {
        const field = normalize(cellText(sheet.getRow(headerRow).getCell(col).value));
        const above = groupRow ? normalize(cellText(groupRow.getCell(col).value)) : '';
        if (above) group = above;
        if (!field) continue;
        const person = /president|vice|supervisor|faculty advisor/.test(group) && !field.includes(group);
        labels.set(col, isClubHeader(field) ? 'club name' : person ? `${group} ${field}` : field);
      }
      return labels;
    };
    // A workbook can split each club across sheets (e.g. "Leaders" and "Club Profiles"): join them by club name
    // into one review sheet. The first sheet's columns come first; a later sheet only fills columns it adds.
    const mergeClubSheets = (workbook, sheets) => {
      const merged = workbook.addWorksheet('Clubs (merged for review)');
      const columns = new Map(),
        rows = new Map(),
        images = new Map();
      for (const sheet of sheets) {
        const headerRow = findHeaderRow(sheet);
        const labels = headerLabels(sheet, headerRow);
        const nameCol = [...labels].find(([, label]) => label === 'club name')?.[0];
        // Embedded pictures (club logos) are not cell values: remember each club's picture so it moves with the row.
        for (const embedded of sheet.getImages()) {
          const row = embedded.range?.tl?.nativeRow + 1;
          const name = row > headerRow ? cellText(sheet.getRow(row).getCell(nameCol).value).trim() : '';
          if (name && !isSummaryRow(name) && !images.has(importKey(name))) images.set(importKey(name), embedded.imageId);
        }
        for (const label of labels.values()) if (!columns.has(label)) columns.set(label, columns.size + 1);
        for (let r = headerRow + 1; r <= sheet.rowCount; r++) {
          const name = cellText(sheet.getRow(r).getCell(nameCol).value).trim();
          if (!name || isSummaryRow(name)) continue;
          const key = importKey(name);
          if (!rows.has(key)) rows.set(key, new Map());
          const values = rows.get(key);
          for (const [col, label] of labels) {
            const value = sheet.getRow(r).getCell(col).value;
            if (!values.has(label) && value != null && cellText(value).trim() !== '') values.set(label, value);
          }
        }
      }
      const header = merged.getRow(1);
      for (const [label, index] of columns) header.getCell(index).value = label;
      const logoColumn = [...columns].find(([label]) => /logo|image|photo/.test(label))?.[1] || 1;
      let r = 2;
      for (const [key, values] of rows) {
        const row = merged.getRow(r);
        for (const [label, value] of values) row.getCell(columns.get(label)).value = value;
        if (images.has(key)) merged.addImage(images.get(key), { tl: { col: logoColumn - 1, row: r - 1 }, ext: { width: 48, height: 48 } });
        r += 1;
      }
      return merged;
    };
    async function review(workbook, sheet, source) {
      const headerRow = findHeaderRow(sheet) || 1;
      const headers = new Map([...headerLabels(sheet, headerRow)].map(([index, label]) => [label, index]));
      // Columns are matched loosely (case, extra words like "E.g (2ND)" or "/ WhatsApp"), so small header changes still work.
      const entries = [...headers.entries()];
      const used = new Set();
      const find = test => {
        const hit = entries.find(([label, index]) => !used.has(index) && test(label));
        if (hit) used.add(hit[1]);
        return hit?.[1];
      };
      const second = label => /second|2nd/.test(label) && /vice/.test(label);
      const vp = label => /vice/.test(label) && !second(label);
      const pres = label => /president/.test(label) && !vp(label);
      const sup = label => /supervisor|faculty advisor/.test(label);
      const col = {};
      // Most specific columns first, so "President MIU Email" is never taken by a general match.
      col.secondViceEmail = find(l => second(l) && /e-?mail/.test(l));
      col.secondViceId = find(l => second(l) && /\bid\b/.test(l));
      col.secondVicePhone = find(l => second(l) && /phone|whats/.test(l));
      col.secondViceFacultyYear = find(l => second(l) && /faculty|year/.test(l));
      col.secondViceName = find(l => second(l) && /name/.test(l));
      col.viceEmail = find(l => vp(l) && /e-?mail/.test(l));
      col.viceId = find(l => vp(l) && /\bid\b/.test(l));
      col.vicePhone = find(l => vp(l) && /phone|whats/.test(l));
      col.viceFacultyYear = find(l => vp(l) && /faculty|year/.test(l));
      col.viceName = find(l => vp(l) && /name/.test(l));
      col.presidentEmail = find(l => pres(l) && /e-?mail/.test(l));
      col.presidentId = find(l => pres(l) && /\bid\b/.test(l));
      col.presidentPhone = find(l => pres(l) && /phone|whats/.test(l));
      col.presidentFacultyYear = find(l => pres(l) && /faculty|year/.test(l));
      col.presidentName = find(l => pres(l) && /name/.test(l));
      col.supervisorEmail = find(l => sup(l) && /mail/.test(l));
      col.supervisorName = find(l => sup(l) && /name/.test(l));
      col.facultyAdvisor = find(l => /advis/.test(l) && !/mail|name/.test(l));
      col.name = find(l => /club name|^name$/.test(l));
      col.description = find(l => /description/.test(l));
      col.mission = find(l => /mission/.test(l));
      col.vision = find(l => /vision/.test(l));
      col.clubNumber = find(l => /club (number|no)|^number$/.test(l));
      col.category = find(l => /categor/.test(l));
      col.logoLink = find(l => /logo|image|photo/.test(l));
      col.socialLinks = find(l => /social|handle|instagram|facebook|link/.test(l));
      col.committee = find(l => /committee/.test(l));
      col.tagline = find(l => /tagline/.test(l));
      col.requirements = find(l => /requirement/.test(l));
      const missing = ['name'].filter(name => !col[name]);
      if (missing.length) throw new Error(`This is not the club officers workbook. Missing columns: ${missing.join(', ')}.`);
      status.textContent = 'Matching club names with the website…';
      const baseline = await read('/api/admin/clubs/import/baseline');
      const websiteClubs = new Map(baseline.map(club => [normalize(club.name), club]));
      const imagesByRow = new Map(),
        imageCounts = new Map();
      for (const embedded of sheet.getImages()) {
        const row = embedded.range?.tl?.nativeRow + 1;
        if (!row) continue;
        imageCounts.set(row, (imageCounts.get(row) || 0) + 1);
        imagesByRow.set(row, imageFile(workbook, embedded.imageId, cellText(sheet.getRow(row).getCell(col.name).value)));
      }
      const rows = [],
        logRows = [],
        errors = [],
        names = new Set(),
        assigned = new Map();
      for (let rowNumber = headerRow + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
        const row = sheet.getRow(rowNumber),
          get = key => (col[key] ? cellText(row.getCell(col[key]).value).trim() : '');
        const getLinks = key => {
          if (!col[key]) return '';
          const value = row.getCell(col[key]).value;
          return [cellText(value), value?.hyperlink].filter(Boolean).join(' ').trim();
        };
        const name = get('name');
        if (!name && !get('description')) {
          logRows.push({ rowNumber, name: '', logState: 'skipped', logReason: 'Skipped: club name and description are both blank.' });
          continue;
        }
        if (isSummaryRow(name)) {
          logRows.push({ rowNumber, name, logState: 'skipped', logReason: 'Skipped: a totals row, not a club.' });
          continue;
        }
        const item = {
          rowNumber,
          name,
          key: normalize(name),
          category: get('category'),
          committee: get('committee'),
          tagline: get('tagline'),
          requirements: get('requirements'),
          description: get('description'),
          presidentName: get('presidentName'),
          presidentEmail: fixEmail(get('presidentEmail')),
          vicePresidentName: get('viceName'),
          vicePresidentEmail: fixEmail(get('viceEmail')),
          presidentUniversityId: get('presidentId'),
          presidentPhone: get('presidentPhone'),
          presidentFacultyYear: get('presidentFacultyYear'),
          vicePresidentUniversityId: get('viceId'),
          vicePresidentPhone: get('vicePhone'),
          vicePresidentFacultyYear: get('viceFacultyYear'),
          supervisorName: get('supervisorName'),
          supervisorEmail: fixEmail(get('supervisorEmail')),
          logoLink: (() => {
            const value = col.logoLink ? row.getCell(col.logoLink).value : null;
            return String(value?.hyperlink || cellText(value) || '').trim();
          })(),
          mission: get('mission'),
          vision: get('vision'),
          facultyAdvisor: get('facultyAdvisor'),
          clubNumber: get('clubNumber'),
          socialLinks: getLinks('socialLinks'),
          secondVicePresidentName: get('secondViceName'),
          secondVicePresidentEmail: fixEmail(get('secondViceEmail')),
          secondVicePresidentUniversityId: get('secondViceId'),
          secondVicePresidentPhone: get('secondVicePhone'),
          secondVicePresidentFacultyYear: get('secondViceFacultyYear'),
          imageFile: imagesByRow.get(rowNumber) || null,
          imageCount: imageCounts.get(rowNumber) || 0,
          existing: findExisting(websiteClubs, name),
          errors: [],
          newClub: null
        };
        // A spelling variant ("El Warsha" for "Elwarshä") updates that club but keeps the website's name.
        if (item.existing && !websiteClubs.get(normalize(name)) && !websiteClubs.get(importKey(name))) {
          item.workbookName = item.name;
          item.name = item.existing.name;
          item.key = normalize(item.name);
        }
        item.identityKey = item.existing ? `club:${item.existing.id}` : `name:${importKey(item.name)}`;
        const fail = message => item.errors.push(message);
        if (!item.name) fail('club name is missing');
        if (item.name.length > 80) fail('club name is longer than 80 characters');
        if (item.identityKey && names.has(item.identityKey))
          fail('club name, including its known existing-name variant, appears more than once');
        if (item.identityKey) names.add(item.identityKey);
        if (item.description.length > 1200) fail('description is longer than 1,200 characters');
        if (!item.existing && !item.description) fail('new clubs need a description');
        if (item.category.length > 80) fail('category is longer than 80 characters');
        if (item.committee.length > 100 || item.tagline.length > 140 || item.requirements.length > 600)
          fail('optional club detail exceeds its field limit');
        if (item.presidentEmail && (!validEmail(item.presidentEmail) || item.presidentName.length > 120))
          fail('President MIU email or name is invalid');
        if (item.vicePresidentEmail && (!validEmail(item.vicePresidentEmail) || item.vicePresidentName.length > 120))
          fail('Vice President MIU email or name is invalid');
        if (item.presidentEmail && item.presidentEmail === item.vicePresidentEmail)
          fail('President and Vice President need different emails');
        if (
          item.secondVicePresidentEmail &&
          (!validEmail(item.secondVicePresidentEmail) ||
            [item.presidentEmail, item.vicePresidentEmail].includes(item.secondVicePresidentEmail))
        )
          fail('Second Vice President needs a valid MIU email different from the President and Vice President');
        // Existing clubs keep their saved logo when the row has none; new clubs need one.
        if (item.imageCount > 1) fail('add only one embedded logo image in this row');
        else if (item.imageCount === 1 && !item.imageFile) fail('the logo must be a JPG, PNG or WebP image up to 10 MB');
        else if (item.logoLink && !item.imageFile && !/^https:\/\/(drive|docs)\.google\.com\//i.test(item.logoLink))
          fail('Club Logo must be a Google Drive link (https://drive.google.com/...)');
        item.missingNewLogo = !item.existing && !item.imageFile && !item.logoLink;
        if (
          item.supervisorEmail &&
          (!validEmail(item.supervisorEmail) || [item.presidentEmail, item.vicePresidentEmail].includes(item.supervisorEmail))
        )
          fail('Faculty Advisor MIU email is invalid or the same as the President / Vice President');
        if (item.existing?.archivedAt) fail('club is archived; restore it before importing');
        for (const [role, email] of [
          ['President', item.presidentEmail],
          ['Vice President', item.vicePresidentEmail],
          ['Vice President', item.secondVicePresidentEmail]
        ]) {
          if (!validEmail(email)) continue;
          const roleKey = `${role}:${email}`;
          if (assigned.has(roleKey) && assigned.get(roleKey) !== item.identityKey) fail(`${role} email appears for more than one club`);
          assigned.set(roleKey, item.identityKey);
        }
        if (item.errors.length) errors.push(`Row ${rowNumber} · ${item.name || 'Unnamed club'}: ${item.errors.join('; ')}`);
        rows.push(item);
        logRows.push(item);
      }
      if (!rows.length) throw new Error('No club rows were found below the header.');
      if (rows.length > 2000) throw new Error('The maximum is 2,000 club rows per workbook.');
      const newRows = rows.filter(item => !item.existing);
      const previewRows = rows
        .slice(0, 20)
        .map(
          item =>
            `<tr><td>${escape(item.rowNumber)}</td><td>${escape(item.name)}</td><td>${item.existing ? `Update ${escape(item.existing.name)}${item.workbookName ? ` · matched “${escape(item.workbookName)}”, name kept` : ''}${normalize(item.existing.name) !== normalize(item.name) ? ` · use workbook name “${escape(item.name)}”` : ''}` : 'Create new'}</td><td>${escape(describeChanges(item))}</td><td>${escape(item.presidentEmail || 'Not assigned')}</td><td>${escape(item.vicePresidentEmail || 'Not assigned')}</td><td>${escape(item.secondVicePresidentEmail || 'Not assigned')}</td><td>${escape(item.supervisorEmail || 'Not assigned')}</td><td>${item.imageFile ? 'New logo' : item.logoLink ? 'Drive link' : item.existing ? 'Keep current' : 'Missing'}</td></tr>`
        )
        .join('');
      const roleAssignments = countAssignments(rows);
      preview.innerHTML = `<div class="v2-excel-review-summary"><strong>${rows.length.toLocaleString()} rows checked</strong><span>${rows.length - newRows.length} existing · ${newRows.length} new clubs</span><span>${rows.filter(item => item.imageFile || item.logoLink).length} logos</span><span>${roleAssignments} optional role assignments</span><span class="${errors.length ? 'is-error' : ''}">${errors.length} errors</span></div><p class="v2-panel-note">Filled cells replace saved values. Blank cells keep saved data. If a Drive logo is unavailable, the existing logo is kept and new clubs without a usable logo are skipped.</p><div class="v2-excel-table-wrap"><table class="v2-excel-table"><thead><tr><th>Row</th><th>Club</th><th>Action</th><th>Changes</th><th>President</th><th>Vice President</th><th>Second Vice President</th><th>Faculty Advisor</th><th>Logo</th></tr></thead><tbody>${previewRows}</tbody></table></div>${rows.length > 20 ? `<p class="v2-panel-note">Showing 20 of ${rows.length.toLocaleString()}; all rows were validated.</p>` : ''}${
        errors.length
          ? `<details class="v2-excel-errors"><summary>Validation details</summary><ul>${errors
              .slice(0, 100)
              .map(error => `<li>${escape(error)}</li>`)
              .join('')}</ul>${errors.length > 100 ? `<p>And ${errors.length - 100} more errors.</p>` : ''}</details>`
          : ''
      }<div id="excelNewClubFields"></div><p id="excelImportProgress" class="v2-panel-note" role="status"></p><button id="excelImportConfirm" class="v2-action" type="button" ${errors.length ? 'disabled' : ''}>${errors.length ? 'Fix errors before importing' : 'Review and import clubs'}</button>`;
      const fieldHost = preview.querySelector('#excelNewClubFields');
      fieldHost.innerHTML = '';
      const confirm = preview.querySelector('#excelImportConfirm');
      confirm.disabled = errors.length > 0;
      const logHost = document.createElement('section');
      logHost.className = 'v2-excel-row-log';
      logHost.innerHTML = `<h3>Excel row log</h3><p class="v2-panel-note">Result for every row of the sheet.</p><div class="v2-excel-log-toolbar"><label>Show rows<select data-excel-log-filter><option value="all">All rows</option><option value="saved">Inserted / updated</option><option value="issues">Not imported / needs attention</option><option value="pending">Pending</option><option value="skipped">Skipped / undone</option></select></label><p data-excel-log-summary role="status" aria-live="polite"></p></div><div class="v2-excel-table-wrap" tabindex="0" role="region" aria-label="Excel row results"><table class="v2-excel-table"><caption class="v2-sr">Import result for each Excel data row</caption><thead><tr><th scope="col">Excel row</th><th scope="col">Club</th><th scope="col">Result</th><th scope="col">Details / reason</th></tr></thead><tbody data-excel-log-body></tbody></table></div><div class="v2-excel-log-pagination"><button type="button" class="v2-action secondary" data-excel-log-previous>Previous rows</button><span data-excel-log-page></span><button type="button" class="v2-action secondary" data-excel-log-next>Next rows</button></div>`;
      preview.append(logHost);
      const labels = {
        ready: 'Not imported yet',
        invalid: 'Validation failed',
        uploading: 'Uploading image',
        uploaded: 'Image uploaded',
        saving: 'Saving',
        inserted: 'Inserted',
        updated: 'Updated',
        failed: 'Not imported',
        not_imported: 'Not imported',
        unconfirmed: 'Save not confirmed',
        skipped: 'Skipped',
        undone: 'Undone'
      };
      const pendingStates = ['ready', 'uploading', 'uploaded', 'saving'],
        issueStates = ['invalid', 'failed', 'not_imported', 'unconfirmed'];
      let logPage = 1;
      const renderLog = () => {
        const filter = logHost.querySelector('[data-excel-log-filter]').value;
        const filtered = logRows.filter(
          row =>
            filter === 'all' ||
            (filter === 'saved'
              ? ['inserted', 'updated']
              : filter === 'issues'
                ? issueStates
                : filter === 'pending'
                  ? pendingStates
                  : ['skipped', 'undone']
            ).includes(row.logState)
        );
        const pages = Math.max(1, Math.ceil(filtered.length / 50));
        logPage = Math.min(logPage, pages);
        logHost.querySelector('[data-excel-log-body]').innerHTML =
          filtered
            .slice((logPage - 1) * 50, logPage * 50)
            .map(
              row =>
                `<tr data-excel-row="${row.rowNumber}"><td>${row.rowNumber}</td><td>${escape(row.name || '(blank)')}</td><td><span class="v2-excel-row-state" data-state="${row.logState}">${labels[row.logState]}</span></td><td>${escape(row.logReason)}</td></tr>`
            )
            .join('') || '<tr><td colspan="4">No rows match this filter.</td></tr>';
        const saved = logRows.filter(row => ['inserted', 'updated'].includes(row.logState)).length,
          issues = logRows.filter(row => issueStates.includes(row.logState)).length;
        logHost.querySelector('[data-excel-log-summary]').textContent =
          `${logRows.length} data rows · ${saved} saved · ${issues} need attention`;
        logHost.querySelector('[data-excel-log-page]').textContent = `${filtered.length} rows · Page ${logPage} of ${pages}`;
        logHost.querySelector('[data-excel-log-previous]').disabled = logPage <= 1;
        logHost.querySelector('[data-excel-log-next]').disabled = logPage >= pages;
      };
      const setRow = (row, state, reason) => {
        row.logState = state;
        row.logReason = reason;
        renderLog();
      };
      for (const row of rows) {
        row.logState = row.errors.length ? 'invalid' : 'ready';
        row.logReason = row.errors.length
          ? row.errors.join('; ')
          : errors.length
            ? 'Not imported: fix workbook validation errors before confirming any rows.'
            : 'Validation passed. Waiting for you to confirm the import.';
      }
      activeLogRows = logRows;
      renderActiveLog = renderLog;
      activeImportId = null;
      logHost.querySelector('[data-excel-log-filter]').onchange = () => {
        logPage = 1;
        renderLog();
      };
      logHost.querySelector('[data-excel-log-previous]').onclick = () => {
        logPage--;
        renderLog();
      };
      logHost.querySelector('[data-excel-log-next]').onclick = () => {
        logPage++;
        renderLog();
      };
      renderLog();
      confirm.addEventListener('click', async () => {
        if (errors.length || importing || undoing) return;
        importing = true;
        const undoButton = undoHost.querySelector('button');
        if (undoButton) undoButton.disabled = true;
        confirm.disabled = true;
        input.disabled = true;
        let done = 0,
          undoMayExist = false;
        const importId =
          window.crypto?.randomUUID?.() ||
          'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, character => {
            const random = (Math.random() * 16) | 0;
            return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
          });
        activeImportId = importId;
        for (const row of rows) {
          row.logState = 'ready';
          row.logReason = 'Waiting for this batch to start.';
        }
        renderLog();
        const progress = preview.querySelector('#excelImportProgress');
        try {
          let created = 0,
            updated = 0,
            rolesAssigned = 0,
            skipped = 0;
          const chunkSize = 25;
          for (let offset = 0; offset < rows.length; offset += chunkSize) {
            const workbookBatch = rows.slice(offset, offset + chunkSize),
              uploaded = [];
            let batch = workbookBatch,
              cursor = 0,
              submitted = false;
            try {
              progress.textContent = `Uploading images for clubs ${offset + 1}-${offset + batch.length} of ${rows.length}…`;
              const uploads = await Promise.allSettled(
                Array.from({ length: Math.min(3, batch.length) }, async () => {
                  while (cursor < batch.length) {
                    const item = batch[cursor++];
                    item.image = null;
                    item.logoKept = false;
                    item.skipForLogo = item.missingNewLogo;
                    if (item.skipForLogo) {
                      setRow(item, 'failed', 'New club needs a logo. Add an embedded image or a public Google Drive image link.');
                      continue;
                    }
                    if (!item.imageFile && !item.logoLink) continue;
                    setRow(
                      item,
                      'uploading',
                      item.imageFile ? 'Uploading the embedded club image.' : 'Downloading the logo from Google Drive.'
                    );
                    try {
                      item.image = item.imageFile
                        ? await window.uploadImageToCloudinary(item.imageFile, 'club')
                        : await request('/api/admin/clubs/import/drive-logo', {
                            method: 'POST',
                            body: JSON.stringify({ url: item.logoLink })
                          });
                      uploaded.push(item.image.publicId);
                      setRow(item, 'uploaded', 'Logo uploaded. Waiting for this batch to save.');
                    } catch (error) {
                      // A Drive logo that cannot be fetched (private file, slow Drive, dropped connection) never stops the import:
                      // an existing club keeps its logo, a new club is skipped and listed. Only embedded-picture uploads can stop it.
                      if (!item.imageFile) {
                        if (item.existing?.image) {
                          item.logoKept = true;
                          setRow(item, 'ready', 'Drive logo is unavailable. The existing logo will be kept.');
                        } else {
                          item.skipForLogo = true;
                          setRow(item, 'failed', 'Logo unavailable. Add an embedded image or a public Google Drive image link.');
                        }
                        continue;
                      }
                      setRow(item, 'failed', 'Logo upload failed: ' + (error.message || 'The image could not be uploaded.'));
                      throw error;
                    }
                  }
                })
              );
              const uploadFailure = uploads.find(result => result.status === 'rejected');
              if (uploadFailure) throw uploadFailure.reason;
              batch = workbookBatch.filter(item => !item.skipForLogo);
              skipped += workbookBatch.length - batch.length;
              if (!batch.length) continue;
              submitted = true;
              for (const item of batch) {
                item.logState = 'saving';
                item.logReason = 'Saving club details and supplied role assignments.';
              }
              renderLog();
              const result = await request('/api/admin/clubs/import', {
                method: 'POST',
                body: JSON.stringify({
                  importId,
                  source,
                  records: batch.map(
                    ({
                      rowNumber,
                      name,
                      category,
                      committee,
                      tagline,
                      requirements,
                      description,
                      presidentName,
                      presidentEmail,
                      vicePresidentName,
                      vicePresidentEmail,
                      image,
                      presidentUniversityId,
                      presidentPhone,
                      presidentFacultyYear,
                      vicePresidentUniversityId,
                      vicePresidentPhone,
                      vicePresidentFacultyYear,
                      supervisorName,
                      supervisorEmail,
                      mission,
                      vision,
                      facultyAdvisor,
                      clubNumber,
                      socialLinks,
                      secondVicePresidentName,
                      secondVicePresidentEmail,
                      secondVicePresidentUniversityId,
                      secondVicePresidentPhone,
                      secondVicePresidentFacultyYear
                    }) => ({
                      rowNumber,
                      name,
                      category,
                      committee,
                      tagline,
                      requirements,
                      description,
                      presidentName,
                      presidentEmail,
                      vicePresidentName,
                      vicePresidentEmail,
                      image,
                      presidentUniversityId,
                      presidentPhone,
                      presidentFacultyYear,
                      vicePresidentUniversityId,
                      vicePresidentPhone,
                      vicePresidentFacultyYear,
                      supervisorName,
                      supervisorEmail,
                      mission,
                      vision,
                      facultyAdvisor,
                      clubNumber,
                      socialLinks,
                      secondVicePresidentName,
                      secondVicePresidentEmail,
                      secondVicePresidentUniversityId,
                      secondVicePresidentPhone,
                      secondVicePresidentFacultyYear
                    })
                  )
                })
              });
              const expectedRoles = countAssignments(batch);
              if (
                result.imported !== batch.length ||
                !Number.isSafeInteger(result.created) ||
                !Number.isSafeInteger(result.updated) ||
                result.created + result.updated !== batch.length ||
                result.rolesAssigned !== expectedRoles ||
                result.importId !== importId ||
                result.undoAvailable !== true
              ) {
                const error = new Error('The server response did not confirm every club, supplied role assignment and undo point.');
                error.commitUncertain = true;
                throw error;
              }
              if (
                !Array.isArray(result.rowResults) ||
                result.rowResults.length !== batch.length ||
                batch.some(
                  item =>
                    result.rowResults.filter(
                      row => row.rowNumber === item.rowNumber && row.name === item.name && ['inserted', 'updated'].includes(row.status)
                    ).length !== 1
                )
              ) {
                const error = new Error('The server did not confirm an individual result for every Excel row.');
                error.commitUncertain = true;
                throw error;
              }
              for (const item of batch) {
                const resultRow = result.rowResults.find(row => row.rowNumber === item.rowNumber);
                item.logState = resultRow.status;
                item.logReason = resultRow.reason + (item.logoKept ? ' Existing logo kept because the Drive image was unavailable.' : '');
              }
              renderLog();
              undoMayExist = true;
              created += result.created;
              updated += result.updated;
              rolesAssigned += result.rolesAssigned;
              done += batch.length;
              progress.textContent = `Saved ${done}/${rows.length} clubs…`;
            } catch (error) {
              if (uploaded.length && !submitted)
                request('/api/admin/clubs/import/cleanup', { method: 'POST', body: JSON.stringify({ publicIds: uploaded }) }).catch(
                  () => {}
                );
              const uncertain = submitted && (!Number.isInteger(error.status) || error.commitUncertain);
              for (const item of batch)
                if (item.logState !== 'failed' || submitted) {
                  item.logState = uncertain ? 'unconfirmed' : 'not_imported';
                  item.logReason = uncertain
                    ? `The batch save could not be confirmed. Check the website or undo the latest import before retrying. ${error.message}`
                    : submitted
                      ? `This batch was rejected; no rows in it were imported. ${error.message}`
                      : `This batch was not submitted because an image upload failed. ${error.message}`;
                }
              for (const item of rows.slice(offset + workbookBatch.length)) {
                item.logState = 'not_imported';
                item.logReason = 'Not attempted: import stopped at an earlier batch. ' + error.message;
              }
              renderLog();
              undoMayExist ||= uncertain;
              throw new Error(
                `Import stopped. ${done} clubs were confirmed saved before this batch. ${uncertain ? 'The last batch may have committed, but its response was not confirmed. ' : ''}${error.message}Check the website, then retrying the workbook is safe; clubs are matched by name.`
              );
            }
          }
          status.textContent = `Import finished · ${created} created · ${updated} updated · ${rolesAssigned} role assignments · ${skipped} skipped.`;
          progress.textContent = skipped ? 'See the row log for clubs that still need a usable logo.' : `Saved all ${done} clubs.`;
          confirm.textContent = 'Import finished';
          input.disabled = false;
          if (done) {
            preview.querySelector('.v2-excel-review-summary')?.classList.add('is-complete');
            invalidate();
            refresh();
          }
        } catch (error) {
          status.textContent = error.message || 'The import could not be completed.';
          confirm.disabled = false;
          input.disabled = false;
          progress.textContent = `Import stopped · ${done} clubs confirmed saved. See the row log for each result and reason.`;
        } finally {
          importing = false;
          if (!undoMayExist && undoButton) undoButton.disabled = false;
          await refreshLatestImport();
        }
      });
      status.textContent = `${sheet.name}: all ${rows.length.toLocaleString()} rows checked locally. Nothing is saved until you confirm.`;
    }
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      preview.innerHTML = '';
      if (!file) {
        status.textContent = 'Choose the workbook to start a local review.';
        return;
      }
      if (!/\.xlsx$/i.test(file.name)) {
        status.textContent = 'Choose an .xlsx workbook.';
        return;
      }
      if (file.size > 50 * 1024 * 1024) {
        status.textContent = 'Choose a workbook up to 50 MB.';
        return;
      }
      input.disabled = true;
      status.textContent = 'Reading and validating every row locally…';
      try {
        const ExcelJS = await loadExcel();
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(await file.arrayBuffer());
        const sheets = workbook.worksheets.filter(sheet => sheet.name !== 'How to fill' && sheet.rowCount > 0 && findHeaderRow(sheet));
        if (!sheets.length)
          throw new Error('No club sheet was found. One sheet needs a "Club Name" (or "Club") column in its top 10 rows.');
        await review(workbook, sheets.length === 1 ? sheets[0] : mergeClubSheets(workbook, sheets), {
          fileName: file.name,
          sheetNames: sheets.map(sheet => sheet.name)
        });
      } catch (error) {
        status.textContent = error.message || 'Could not read this .xlsx workbook.';
      } finally {
        input.disabled = false;
      }
    });
  };
})();
