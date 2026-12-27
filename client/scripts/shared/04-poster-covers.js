// Keep the existing wide-cover treatment for unmarked posters with a plain backdrop.
document.addEventListener(
  'load',
  event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.matches('.miu-hub-cover > img.miu-hub-media')) return;
    const cover = img.parentElement;
    const src = img.currentSrc || img.src;
    if (img.dataset.coverChecked === src) return;
    if (img.classList.contains('university-brand-image')) return;
    img.dataset.coverChecked = src;
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(probe, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;
        const edge = [];
        for (let k = 0; k < size; k += 1) {
          for (const [x, y] of [
            [k, 0],
            [k, size - 1],
            [0, k],
            [size - 1, k]
          ])
            edge.push(data.subarray((y * size + x) * 4, (y * size + x) * 4 + 4));
        }
        const seeThrough = edge.filter(c => c[3] < 200).length > edge.length / 4;
        const solid = edge.filter(c => c[3] >= 200);
        const avg = solid.length ? [0, 1, 2].map(i => Math.round(solid.reduce((sum, c) => sum + c[i], 0) / solid.length)) : [255, 255, 255];
        const spread = solid.length ? Math.max(...solid.map(c => Math.max(...[0, 1, 2].map(i => Math.abs(c[i] - avg[i]))))) : 0;
        if ((img.currentSrc || img.src) !== src) return;
        const boxRatio = cover.clientWidth / Math.max(1, cover.clientHeight);
        const imgRatio = probe.naturalWidth / Math.max(1, probe.naturalHeight);
        const cropped = Math.max(boxRatio / imgRatio, imgRatio / boxRatio) > 1.35;
        if (!cropped || !(seeThrough || spread < 20)) return;
        img.classList.add('university-brand-image');
        if (seeThrough) return; // see-through logo: keep white
        if (avg.every(v => v > 215)) return; // white or light edges: keep white
        let fill = avg;
        if (spread >= 30) {
          // Uneven background (e.g. a logo photographed on a blurry backdrop): use the logo's own main
          // colour from the middle of the image and fade the backdrop away (.is-uneven).
          const buckets = new Map();
          for (let y = 3; y < 21; y += 1) {
            for (let x = 3; x < 21; x += 1) {
              const o = (y * size + x) * 4;
              if (data[o + 3] < 200) continue;
              // Skip pixels that look like the backdrop, so the fill is the logo's own colour.
              if (Math.hypot(data[o] - avg[0], data[o + 1] - avg[1], data[o + 2] - avg[2]) < 45) continue;
              const key = [0, 1, 2].map(i => data[o + i] >> 5).join();
              const bucket = buckets.get(key) || { n: 0, sum: [0, 0, 0] };
              bucket.n += 1;
              [0, 1, 2].forEach(i => {
                bucket.sum[i] += data[o + i];
              });
              buckets.set(key, bucket);
            }
          }
          const top = [...buckets.values()].sort((p, q) => q.n - p.n)[0];
          if (top) fill = top.sum.map(v => Math.round(v / top.n));
          cover.classList.add('is-uneven');
        }
        cover.style.setProperty('background', `rgb(${fill.join(',')})`);
        cover.classList.add('has-logo-fill');
      } catch {
        /* image not readable: keep white */
      }
    };
    probe.src = src;
  },
  true
);
