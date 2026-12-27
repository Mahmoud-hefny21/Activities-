// Every club logo on the site goes through here, so all of them, and any club added later, look the same:
// the artwork is trimmed, gets the same margin on every side, and its own background colour fills the tile.
// A new place that shows a club logo only needs its selector in `tiles` (and in the rule in 27-shared-page-parts.css).
(() => {
  const tiles = [
    '#clubGrid .club-image',
    '.miu-featured-image img',
    'img.miu-featured-image',
    '#clubDetail .detail-logo',
    '.club-profile-cover.is-logo',
    '.club-ref-mini-logo img',
    ':is(#boothDetail, #sponsorDetail) .booth-sheet-logo img',
    '.feed-story-logo img',
    'img.feed-author-image',
    '.miu-hub-publisher img',
    '.portal-club-publisher img',
    'img.university-brand-image',
    '.event-photo-dialog img.is-logo',
    '#applicationClubLogo',
    '#clubDashboardLogo',
    '#presidentSidebarLogo',
    '.collab-logos img',
    '.collab-mark img',
    '.feed-club-list img',
    '.fq-result img',
    '.my-form-logo',
    '.student-club-card img',
    '.req-card > img',
    '.supervisor-request-card > img',
    '.attendance-review-club-avatar img',
    '#requestDetailImage',
    '.about-logos img',
    '#supervisorRequestDetailImage',
    'img.ad-avatar:not(.is-photo)'
  ].join(', ');
  const MARGIN = 0.1,
    ROUND_MARGIN = 0.02; // a round logo already leaves the corners of its tile empty
  const sources = new WeakMap();
  // shortcut: unbounded per-page cache of data URLs, fine for the few dozen club logos a page shows.
  const fittedCache = new Map();
  // These two run for every pixel of a logo, so they build no lists; `from` is where the pixel starts in a long list of them.
  const distance = (a, b, from = 0) =>
    Math.max(Math.abs(a[from] - b[0]), Math.abs(a[from + 1] - b[1]), Math.abs(a[from + 2] - b[2]), Math.abs(a[from + 3] - b[3]));
  const white = (color, from = 0) => color[from + 3] > 240 && color[from] > 230 && color[from + 1] > 230 && color[from + 2] > 230;

  document.addEventListener(
    'load',
    ({ target: img }) => {
      if (!(img instanceof HTMLImageElement)) return;
      const src = img.currentSrc || img.src;
      const isLogo = img.matches(tiles);
      if (isLogo && (!src || sources.get(img) === src)) return;
      if (sources.has(img)) {
        img.style.removeProperty('--logo-tile-color');
        img.style.removeProperty('content');
        sources.delete(img);
      }
      if (!isLogo) return;
      sources.set(img, src);
      // Reuse the fitted artwork so re-rendered cards never show the raw image first.
      const apply = ({ color, content }) => {
        if (color) img.style.setProperty('--logo-tile-color', color);
        if (content) img.style.setProperty('content', content);
        img.dataset.logoReady = '';
      };
      if (fittedCache.has(src)) return apply(fittedCache.get(src));
      delete img.dataset.logoReady;

      const probe = new Image();
      probe.crossOrigin = 'anonymous';
      probe.onerror = () => {
        if ((img.currentSrc || img.src) === src) img.dataset.logoReady = '';
      };
      probe.onload = () => {
        if ((img.currentSrc || img.src) !== src || !img.matches(tiles)) return;
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 256 / Math.max(probe.naturalWidth, probe.naturalHeight));
          const w = (canvas.width = Math.max(1, Math.round(probe.naturalWidth * scale)));
          const h = (canvas.height = Math.max(1, Math.round(probe.naturalHeight * scale)));
          const ctx = canvas.getContext('2d', { willReadFrequently: true }); // read back at once: a GPU canvas stalls the page
          ctx.drawImage(probe, 0, 0, w, h);
          const pixels = ctx.getImageData(0, 0, w, h).data;
          const at = (x, y) => pixels.subarray((y * w + x) * 4, (y * w + x) * 4 + 4);
          const uniform = ([left, top, right, bottom]) => {
            const color = at(left, top);
            return [at(right, top), at(left, bottom), at(right, bottom)].every(sample => distance(sample, color) < 27) ? color : null;
          };
          const bounds = ([left, top, right, bottom], color) => {
            let minX = right,
              minY = bottom,
              maxX = left,
              maxY = top,
              count = 0;
            for (let y = top; y <= bottom; y++) {
              for (let x = left; x <= right; x++) {
                const pixel = (y * w + x) * 4;
                if (pixels[pixel + 3] < 32 || distance(pixels, color, pixel) < 36) continue;
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
                count++;
              }
            }
            return count >= 8 ? [minX, minY, maxX, maxY] : null;
          };

          // A soft smudge along an edge of the upload (a blurred frame) is not part of the logo: when clean rows or
          // columns separate it from the artwork, it is left out.
          const withoutFrame = (box, color) => {
            const [left, top, right, bottom] = box;
            const strongest = (x1, y1, x2, y2) => {
              let most = 0;
              for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) most = Math.max(most, distance(pixels, color, (y * w + x) * 4));
              return most;
            };
            // It starts at the very edge, stays pale, and ends in a clean line; real artwork is stronger than that.
            const skip = (size, line) => {
              if (line(0) < 8) return 0;
              for (let i = 0, seen = false; i < size * 0.15; i++) {
                const strength = line(i);
                if (strength > 130) return 0;
                if (strength >= 36) seen = true;
                else if (seen) return i;
              }
              return 0;
            };
            const t = top + skip(h, i => strongest(left, top + i, right, top + i));
            const b = bottom - skip(h, i => strongest(left, bottom - i, right, bottom - i));
            const inner = bounds([left, t, right, b], color);
            if (!inner) return null;
            const l = left + skip(w, i => strongest(left + i, inner[1], left + i, inner[3]));
            const r = right - skip(w, i => strongest(right - i, inner[1], right - i, inner[3]));
            return bounds([l, t, r, b], color);
          };

          // A circle: as wide as it is high, empty corners, and artwork all along its edge.
          const isRound = ([left, top, right, bottom], color) => {
            const rx = (right - left) / 2,
              ry = (bottom - top) / 2;
            if (Math.abs(rx / ry - 1) > 0.06) return false;
            const drawn = (angle, r) =>
              distance(at(Math.round(left + rx + rx * r * Math.cos(angle)), Math.round(top + ry + ry * r * Math.sin(angle))), color) >= 36;
            const angles = Array.from({ length: 48 }, (_, i) => (i * Math.PI) / 24);
            return (
              ![1, 3, 5, 7].some(i => drawn((i * Math.PI) / 4, 1.3)) &&
              angles.filter(angle => drawn(angle, 0.94) || drawn(angle, 0.97)).length >= 43
            );
          };

          const full = [0, 0, w - 1, h - 1];
          const outer = uniform(full);
          if (!outer) return;
          let crop = full;
          let fill = outer;
          // A badge's own colour, clearly apart from the upload's background: a cream background shaded a little is not one.
          const badge = color => color[3] > 240 && !white(color) && distance(color, outer) >= 36;
          if (white(outer) || outer[3] < 32) {
            crop = bounds(full, outer) || full;
            const [left, top, right, bottom] = crop;
            const insetX = Math.floor((right - left) * 0.12);
            const insetY = Math.floor((bottom - top) * 0.12);
            const inner = uniform([left + insetX, top + insetY, right - insetX, bottom - insetY]);
            if (inner && badge(inner)) fill = inner;

            if (white(outer) && fill === outer) {
              // A badge with rounded edges can still have white corners after trimming.
              const midX = Math.round((left + right) / 2);
              const midY = Math.round((top + bottom) / 2);
              const edges = [at(midX, top + insetY), at(midX, bottom - insetY), at(left + insetX, midY), at(right - insetX, midY)];
              const gray = edges.find(
                color =>
                  badge(color) &&
                  color[0] >= 85 &&
                  Math.max(...color.slice(0, 3)) - Math.min(...color.slice(0, 3)) < 20 &&
                  edges.filter(sample => distance(sample, color) < 24).length >= 3
              );
              if (gray) fill = gray;
            }

            if (white(outer) && h > w * 1.4) {
              // Some uploads include a square badge inside a tall white screenshot.
              const edge = Math.floor(w * 0.08);
              const middle = Math.floor(h / 2);
              const color = at(edge, middle);
              const saturated = Math.max(...color.slice(0, 3)) - Math.min(...color.slice(0, 3)) > 70;
              const matches = y => distance(at(edge, y), color) < 36 && distance(at(w - edge - 1, y), color) < 36;
              if (color[3] > 240 && saturated && matches(middle)) {
                let first = middle,
                  last = middle;
                while (first > 0 && matches(first - 1)) first--;
                while (last < h - 1 && matches(last + 1)) last++;
                const height = last - first + 1;
                if (height >= w * 0.75 && height <= w * 1.25) {
                  crop = [0, first, w - 1, last];
                  fill = color;
                }
              }
            }
          }

          if (fill[3] > 240) {
            img.style.setProperty('--logo-tile-color', `rgb(${fill.slice(0, 3).join(',')})`);
          } else if (outer[3] < 32) {
            let visible = 0,
              light = 0;
            for (let i = 0; i < pixels.length; i += 4) {
              if (pixels[i + 3] < 160) continue;
              visible++;
              if (Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) > 200) light++;
            }
            if (visible && light / visible > 0.8) img.style.setProperty('--logo-tile-color', '#151d2d');
          }
          let margin = 0;
          if (fill === outer) {
            const artwork = withoutFrame(full, fill);
            if (!artwork) return;
            crop = artwork;
            margin = Math.ceil(Math.max(crop[2] - crop[0], crop[3] - crop[1]) * (isRound(crop, fill) ? ROUND_MARGIN : MARGIN));
          }
          const [x1, y1, x2, y2] = crop;
          const fitted = document.createElement('canvas');
          const sourceX = probe.naturalWidth / w;
          const sourceY = probe.naturalHeight / h;
          const cropWidth = (x2 - x1 + 1) * sourceX;
          const cropHeight = (y2 - y1 + 1) * sourceY;
          const outputScale = Math.min(1, 1600 / Math.max(cropWidth, cropHeight));
          const drawnWidth = Math.max(1, Math.round(cropWidth * outputScale));
          const drawnHeight = Math.max(1, Math.round(cropHeight * outputScale));
          const room = Math.round(margin * sourceX * outputScale);
          fitted.width = drawnWidth + room * 2;
          fitted.height = drawnHeight + room * 2;
          const fittedContext = fitted.getContext('2d', { willReadFrequently: true });
          fittedContext.imageSmoothingQuality = 'high';
          fittedContext.drawImage(probe, x1 * sourceX, y1 * sourceY, cropWidth, cropHeight, room, room, drawnWidth, drawnHeight);
          if (white(outer) && fill !== outer) {
            const image = fittedContext.getImageData(0, 0, fitted.width, fitted.height);
            for (let y = 0; y < fitted.height; y++) {
              for (const direction of [1, -1]) {
                let x = direction === 1 ? 0 : fitted.width - 1;
                while (x >= 0 && x < fitted.width) {
                  const offset = (y * fitted.width + x) * 4;
                  if (!white(image.data, offset)) break;
                  image.data[offset + 3] = 0;
                  x += direction;
                }
              }
            }
            fittedContext.putImageData(image, 0, 0);
          }
          img.style.setProperty('content', `url("${fitted.toDataURL()}")`);
        } catch {
          // Images that cannot be sampled still use centered contain sizing.
        } finally {
          const result = { color: img.style.getPropertyValue('--logo-tile-color'), content: img.style.getPropertyValue('content') };
          fittedCache.set(src, result);
          apply(result);
        }
      };
      probe.src = src;
    },
    true
  );
})();
