const test = require('node:test');
const assert = require('node:assert/strict');

test('a page written with line breaks and an indent for reading is read back exactly as it was', async () => {
  const { READ_PAGE, pageText } = await import('../scripts/react-site/page-text.mjs');
  for (const page of [
    '<!DOCTYPE html>\n<html lang="en"><head><meta charset="UTF-8"></head><body><p>One <b>two</b> three</p></body></html>\n',
    '<p title="a > b">\n    kept spaces\n</p><!-- a <b> note --> `${x}` C:\\new \\n <br>  <i> end </i>  ',
    'text only',
    '</div></div><p></p>'
  ])
    assert.equal(new Function(`${READ_PAGE}; return ${pageText(page)};`)(), page);
});
