// The one design of every Excel file of the site, used by the server and by the browser. Each sheet starts with a letterhead:
// the report's name on the left, the MIU logo in the middle, "Printed on" on the right. The column names are in row HEADER_ROW.
(function (root) {
  const HEADER_ROW = 4;
  const solid = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
  const printedOn = () => {
    const part = options => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', ...options }).format(new Date());
    return `${part({ day: 'numeric', month: 'long', year: 'numeric' })}, ${part({ hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase()}`;
  };
  const short = (text, max) => (text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text);

  // workbook.miuLogo: the logo's picture id. The date stands at the end of the first screen when a sheet is wider than that.
  function letterhead(workbook, sheet, title, subtitle) {
    const pixels = sheet.columns.map(column => column.width * 7 + 5);
    let last = 0,
      width = 0;
    while (last < pixels.length && (!last || width + pixels[last] <= 1700)) width += pixels[last++];
    const half = width / 2 - 95;
    const put = (row, column, value, font, horizontal) =>
      Object.assign(sheet.getCell(row, column), {
        value,
        font: { name: 'Calibri', ...font },
        alignment: { vertical: row === 1 ? 'bottom' : 'top', horizontal, indent: 1 }
      });
    [26, 26, 12].forEach((height, index) => {
      sheet.getRow(index + 1).height = height;
    });
    put(1, 1, short(title, Math.floor(half / 10)), { size: 16, bold: true, color: { argb: 'FFA8202B' } }, 'left');
    put(2, 1, short(subtitle, Math.floor(half / 6.5)), { size: 11, color: { argb: 'FF64748B' } }, 'left');
    put(1, last, 'Printed on', { size: 10, color: { argb: 'FF64748B' } }, 'right');
    put(2, last, printedOn(), { size: 12, bold: true, color: { argb: 'FF172033' } }, 'right');
    if (workbook.miuLogo === undefined) return;
    let left = (width - 150) / 2,
      column = 0;
    while (left > pixels[column]) left -= pixels[column++];
    sheet.addImage(workbook.miuLogo, {
      tl: { nativeCol: column, nativeColOff: Math.round(left * 9525), nativeRow: 0, nativeRowOff: 6 * 9525 },
      ext: { width: 150, height: 62 }
    });
  }

  // rows[0] are the column names. headings: the rows drawn as column names, when a sheet has several small tables.
  function formatSheet(workbook, rows, name = 'Data', { title = name, subtitle = '', headings = [0] } = {}) {
    // Excel always has one cell selected: an empty one far to the right, so the file opens with no box around a cell.
    const sheet = workbook.addWorksheet(name, {
      views: [{ state: 'frozen', ySplit: HEADER_ROW, showGridLines: false, activeCell: `AZ${HEADER_ROW + 1}` }]
    });
    const headers = rows[0] || [];
    const widths = headers.map((header, index) => {
      const length = Math.max(
        String(header).length,
        ...rows.slice(1, 301).map(row =>
          String(row[index] ?? '')
            .split('\n')
            .reduce((max, part) => Math.max(max, part.length), 0)
        )
      );
      return /email|mail/i.test(header)
        ? 38
        : /date|time|checked|submitted|updated/i.test(header)
          ? Math.max(22, Math.min(length + 4, 30))
          : Math.min(55, Math.max(18, length + 4));
    });
    // Room for the three parts of the letterhead.
    const stretch = Math.max(1, 110 / widths.reduce((sum, width) => sum + width, 0));
    sheet.columns = widths.map(width => ({ width: width * stretch }));
    if (headers.length) letterhead(workbook, sheet, title, subtitle);
    rows.forEach((values, index) => {
      const heading = headings.includes(index),
        row = sheet.getRow(HEADER_ROW + index);
      row.values = values.map(value => (value instanceof Date ? value.toISOString() : (value ?? '')));
      const lines = Math.max(
        1,
        ...values.map((value, column) =>
          String(value ?? '')
            .split('\n')
            .reduce((count, text) => count + Math.max(1, Math.ceil(text.length / Math.max(12, sheet.getColumn(column + 1).width - 3))), 0)
        )
      );
      row.height = heading ? 34 : Math.min(409, Math.max(42, lines * 15 + 14));
      row.eachCell({ includeEmpty: true }, cell => {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true, indent: 1 };
        cell.font = { name: 'Calibri', size: 11, bold: heading, color: { argb: heading ? 'FFFFFFFF' : 'FF172033' } };
        cell.fill = solid(heading ? 'FFA8202B' : index % 2 ? 'FFF1F5F9' : 'FFFFFFFF');
        cell.border = { bottom: { style: 'hair', color: { argb: 'FFDCE3EB' } } };
        // Keep date/time strings and university IDs literal: no locale guessing,
        // lost leading zeros, formulas, scientific notation or #### display.
        if (typeof cell.value === 'string') cell.numFmt = '@';
      });
    });
    if (headers.length && headings.length === 1)
      sheet.autoFilter = {
        from: { row: HEADER_ROW, column: 1 },
        to: { row: Math.max(HEADER_ROW, sheet.rowCount), column: headers.length }
      };
    sheet.pageSetup = {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: headings.length === 1 ? 0 : 1,
      printTitlesRow: `1:${HEADER_ROW}`
    };
    sheet.headerFooter = { oddFooter: '&L&9Misr International University&C&9Printed &D &T&R&9Page &P of &N' };
    return sheet;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { HEADER_ROW, formatSheet };
    return;
  }

  let excel;
  const loadExcel = () =>
    (excel ||= root.ExcelJS
      ? Promise.resolve(root.ExcelJS)
      : new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = '/assets/vendor/exceljs.min.js';
          script.onload = () => resolve(root.ExcelJS);
          script.onerror = () => {
            excel = null;
            reject(new Error('Excel tools could not be loaded. Please try again.'));
          };
          document.head.append(script);
        }));
  async function newWorkbook() {
    const ExcelJS = await loadExcel(),
      workbook = new ExcelJS.Workbook();
    workbook.creator = 'MIU Activities';
    const logo = await fetch('/assets/img/brand/miu-logo-print.png')
      .then(response => (response.ok ? response.arrayBuffer() : null))
      .catch(() => null);
    if (logo) workbook.miuLogo = workbook.addImage({ buffer: logo, extension: 'png' });
    return workbook;
  }
  async function save(workbook, filename) {
    const url = URL.createObjectURL(
      new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  root.MiuSheets = { HEADER_ROW, formatSheet, newWorkbook, save };
})(typeof window === 'undefined' ? globalThis : window);
