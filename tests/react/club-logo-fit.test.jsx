import { readFileSync } from 'node:fs';
import { afterEach, expect, test, vi } from 'vitest';

// shared.js is a classic script: take only the part that fits the logos.
const source = readFileSync('public/assets/js/shared.js', 'utf8').replaceAll('\r', '');
const start = source.indexOf('(() => {', source.indexOf('// Every club logo on the site goes through here'));
const fitter = source.slice(start, source.indexOf('\n})();', start) + 6);

const SIZE = 100;
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// Loads a 100 x 100 upload drawn by `paint(x, y)` (a grey level) into `markup` and returns how it was drawn.
function fit(paint, markup, src) {
  const drawn = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({
    drawImage: (image, ...box) => drawn.push(box),
    getImageData: (x0, y0, w, h) => ({
      data: Uint8ClampedArray.from({ length: w * h * 4 }, (_, i) => (i % 4 === 3 ? 255 : paint((i >> 2) % w, Math.floor((i >> 2) / w))))
    })
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,AA==');
  let probe;
  vi.stubGlobal(
    'Image',
    class {
      constructor() {
        probe = this;
        this.naturalWidth = this.naturalHeight = SIZE;
      }
    }
  );
  document.body.innerHTML = markup;
  const img = document.querySelector('img');
  img.src = src;
  img.dispatchEvent(new Event('load'));
  probe.onload();
  return { img, box: drawn.at(-1) };
}
new Function(fitter)();

const inside = (x, y, [x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2;

test('a logo that fills its upload to the edge gets the same margin on every side', () => {
  const { img, box } = fit(
    (x, y) => (inside(x, y, [1, 1, 98, 98]) && !inside(x, y, [5, 5, 94, 94]) ? 0 : 255),
    '<div id="clubGrid"><img class="club-image"></div>',
    'https://x.test/full.png'
  );
  expect(box).toEqual([1, 1, 98, 98, 10, 10, 98, 98]);
  expect(img.style.getPropertyValue('--logo-tile-color')).toBe('rgb(255,255,255)');
  expect(img.dataset.logoReady).toBe('');
});

test('a blurred frame along the edges of the upload is left out', () => {
  const smudge = (x, y) => y < 6 && x > 20 && x < 80;
  const { box } = fit(
    (x, y) => (inside(x, y, [30, 30, 69, 69]) ? 0 : smudge(x, y) ? 180 : 250),
    '<div id="clubGrid"><img class="club-image"></div>',
    'https://x.test/frame.png'
  );
  expect(box).toEqual([30, 30, 40, 40, 4, 4, 40, 40]);
});

test('a round logo gets a smaller margin, its corners are empty already', () => {
  const ring = (x, y) => Math.abs(Math.hypot(x - 50, y - 50) - 37) <= 3.5;
  const { box } = fit((x, y) => (ring(x, y) ? 0 : 255), '<div id="clubGrid"><img class="club-image"></div>', 'https://x.test/round.png');
  expect(box).toEqual([10, 10, 81, 81, 2, 2, 81, 81]);
});

test.each([
  '<span class="collab-logos"><img></span>',
  '<span class="collab-mark"><img></span>',
  '<ul class="feed-club-list"><img></ul>',
  '<li class="fq-result"><img></li>',
  '<img class="my-form-logo">',
  '<button class="student-club-card"><img></button>',
  '<article class="req-card"><img></article>',
  '<article class="supervisor-request-card"><img></article>',
  '<div class="attendance-review-club-avatar"><img></div>',
  '<img id="requestDetailImage">',
  '<img class="ad-avatar">'
])('the small logos are fitted the same way: %s', markup => {
  const { img } = fit((x, y) => (inside(x, y, [20, 20, 79, 79]) ? 0 : 255), markup, 'https://x.test/' + encodeURIComponent(markup));
  expect(img.dataset.logoReady).toBe('');
});
