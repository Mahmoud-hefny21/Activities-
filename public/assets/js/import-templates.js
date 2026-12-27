// Excel templates for the admin imports, so every upload has the right columns.
// The data sheet has only headers; the example row lives on the "How to fill" sheet so it is never imported.
(() => {
  'use strict';
  const TEMPLATES = {
    clubs: {
      file: 'MIU clubs import template.xlsx',
      title: 'Clubs Import',
      columns: [
        ['Club Name', true, 'Robotics Club'],
        ['Category', false, 'Technology'],
        ['Tagline', false, 'Build robots together'],
        ['Description', true, 'A club for students who love robots and coding.'],
        ['Mission', false, ''],
        ['Vision', false, ''],
        ['Requirements', false, 'Basic coding'],
        ['Committees', false, 'Media, HR, Technical'],
        ['Club Logo (Google Drive link)', false, 'https://drive.google.com/...'],
        ['Social Links', false, 'https://instagram.com/...'],
        ['President Name', false, 'Ahmed Ali'],
        ['President University ID', false, '2024/06700'],
        ['President Faculty / Year', false, 'Engineering / 3'],
        ['President MIU Email', false, 'ahmed2406700@miuegypt.edu.eg'],
        ['President Phone', false, '01012345678'],
        ['Vice President Name', false, ''],
        ['Vice President University ID', false, ''],
        ['Vice President Faculty / Year', false, ''],
        ['Vice President MIU Email', false, ''],
        ['Vice President Phone', false, ''],
        ['Second Vice President Name', false, ''],
        ['Second Vice President University ID', false, ''],
        ['Second Vice President Faculty / Year', false, ''],
        ['Second Vice President MIU Email', false, ''],
        ['Second Vice President Phone', false, ''],
        ['Faculty Advisor Name', false, ''],
        ['Faculty Advisor MIU Email', false, ''],
        ['Faculty Advisor', false, '']
      ],
      rules: [
        'One row for each club, without repeating a club.',
        'New clubs need a Description and a logo (a public Google Drive image link or a picture placed in the row).',
        'Existing clubs are updated by name; empty cells keep the current value.',
        'President, Vice President, Second Vice President and Faculty Advisor roles use their MIU emails.'
      ]
    },
    members: {
      file: 'MIU club members import template.xlsx',
      title: 'Members Import',
      clubColumn: 'Club Name',
      columns: [
        ['Full Name', true, 'Sara Nabil'],
        ['University ID', false, '2025/00123'],
        ['Major', false, 'Pharmacy'],
        ['MIU Email Address', true, 'sara2500123@miuegypt.edu.eg'],
        ['Phone Number', false, '01112223334'],
        ['Club Name', true, 'Choose from the list'],
        ['Role / Position in the club', false, 'Member'],
        ['Board Position', false, 'Head of PR'],
        ['Member Committee', false, 'Media']
      ],
      rules: [
        'One row per member per club. A student in two clubs gets two rows.',
        'Club Name: choose from the dropdown (names match the website).',
        'Members with the same email in the same club are updated, not duplicated.',
        'University ID can be left empty; it is read from the MIU email.'
      ]
    }
  };
  async function download(kind) {
    const spec = TEMPLATES[kind];
    if (!spec) return;
    const { HEADER_ROW, newWorkbook, formatSheet, save } = window.MiuSheets,
      book = await newWorkbook();
    const data = formatSheet(book, [spec.columns.map(([name]) => name)], kind === 'clubs' ? 'Clubs' : 'Members', {
      title: spec.title,
      subtitle: 'Red columns are required. Grey columns are optional.'
    });
    spec.columns.forEach(([name, required], i) => {
      if (!required) data.getCell(HEADER_ROW, i + 1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
      // IDs and phones stay as text (keeps leading zeros).
      if (/University ID|Phone/.test(name)) data.getColumn(i + 1).numFmt = '@';
    });
    if (spec.clubColumn) {
      // Dropdown of the website's club names, so names always match.
      const clubs = await fetch('/api/clubs', { credentials: 'same-origin' })
        .then(r => (r.ok ? r.json() : []))
        .catch(() => []);
      const lists = book.addWorksheet('Club list', { state: 'veryHidden' });
      clubs
        .map(c => c.name)
        .sort()
        .forEach((name, i) => {
          lists.getCell(i + 1, 1).value = name;
        });
      const col = spec.columns.findIndex(c => c[0] === spec.clubColumn) + 1;
      if (clubs.length)
        for (let r = HEADER_ROW + 1; r <= 1000; r++)
          data.getCell(r, col).dataValidation = {
            type: 'list',
            allowBlank: true,
            formulae: [`'Club list'!$A$1:$A$${clubs.length}`],
            showErrorMessage: true,
            errorTitle: 'Unknown club',
            error: 'Choose a club from the list.'
          };
    }
    const rules = [['Step', 'Instructions'], ...spec.rules.map((rule, i) => [i + 1, rule])];
    formatSheet(
      book,
      [
        ...rules,
        ['Column', 'Example'],
        ...spec.columns.map(([name, required, example]) => [name + (required ? ' (required)' : ''), example])
      ],
      'How to fill',
      { title: 'Instructions', subtitle: 'The example is only a guide.', headings: [0, rules.length] }
    );
    await save(book, spec.file);
  }

  // A small "Download template" button for an import screen.
  function button(kind) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'v2-action secondary';
    b.textContent = 'Download the Excel template';
    b.addEventListener('click', async () => {
      b.disabled = true;
      try {
        await download(kind);
      } catch (error) {
        alert(error.message);
      } finally {
        b.disabled = false;
      }
    });
    return b;
  }
  window.MiuImportTemplates = { download, button, TEMPLATES };
})();
