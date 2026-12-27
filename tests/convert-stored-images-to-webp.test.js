const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { convertDataUrls } = require('../changed database script/convert-stored-images-to-webp.cjs');

test('PNG data URLs, also inside JSON, become smaller WebP; other text and bad images stay', async () => {
  const png = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#2a7' } })
    .png()
    .toBuffer();
  const url = `data:image/png;base64,${png.toString('base64')}`;
  const bad = 'data:image/png;base64,AAAA';
  const webp = await sharp(png).webp().toBuffer();
  const text = JSON.stringify({ a: url, note: 'keep', b: bad, c: `data:image/webp;base64,${webp.toString('base64')}` });
  const result = await convertDataUrls(text);
  const parsed = JSON.parse(result.text);
  assert.equal(result.count, 1);
  assert.ok(parsed.a.startsWith('data:image/webp;base64,') && parsed.a.length < url.length);
  assert.equal(parsed.note, 'keep');
  assert.equal(parsed.b, bad);
  assert.equal(parsed.c, JSON.parse(text).c);
  assert.equal((await convertDataUrls('no images here')).text, 'no images here');
});
