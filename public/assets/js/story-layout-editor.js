(() => {
  const shareCard = window.MiuStoryShareCard;
  const editor = document.createElement('dialog');
  const swatches = ['#111827', '#ffffff', '#98243d', '#ed6938', '#e4a928', '#3d7a54', '#235c91', '#803e9e'];
  editor.className = 'story-layout-editor';
  editor.setAttribute('aria-labelledby', 'storyLayoutTitle');
  editor.innerHTML = `<header class="story-layout-header">
      <button type="button" class="story-layout-icon" data-layout-cancel aria-label="Close story editor">&times;</button>
      <div><h2 id="storyLayoutTitle" tabindex="-1" autofocus>Edit story</h2>
        <p id="storyLayoutHelp">Drag to move · Pinch to resize</p></div>
      <button type="button" class="story-layout-icon story-color-toggle" aria-label="Background colors" aria-expanded="false" aria-controls="storyColorPalette">
        <span aria-hidden="true"></span>
      </button>
    </header>
    <div class="story-layout-preview" tabindex="0" aria-label="Story preview" aria-describedby="storyLayoutHelp">
      <div class="story-ambient" aria-hidden="true"></div>
      <div class="story-card-canvas">
        <div class="story-card-position"></div>
        <span class="story-layout-guide story-layout-guide-x" hidden></span>
        <span class="story-layout-guide story-layout-guide-y" hidden></span>
      </div>
      <span class="story-color-sample" hidden aria-hidden="true"></span>
    </div>
      <div id="storyColorPalette" class="story-color-palette" hidden>
        <div class="story-palette-heading">
          <button type="button" data-color-cancel>Cancel</button><strong>Background</strong><button type="button" data-color-done>Done</button>
        </div>
        <button type="button" data-story-eyedropper aria-pressed="false" aria-label="Pick a color from the image">Pick</button>
        <button type="button" data-story-color="" aria-label="Automatic background">Auto</button>
        ${swatches.map(color => `<button type="button" data-story-color="${color}" aria-label="Background ${color}"></button>`).join('')}
        <label class="story-custom-color">Custom <input type="color" value="#98243d" aria-label="Custom background color"></label>
      </div>
    <div class="story-layout-controls">
      <label class="story-desktop-size">Size <input type="range" min="50" max="150" value="100" aria-label="Card size"></label>
      <div class="story-layout-actions">
        <button type="button" class="secondary-btn" data-layout-center>Center</button>
        <button type="button" class="primary-btn" data-layout-publish>Share to story</button>
      </div>
      <p role="status"></p>
    </div>`;
  document.body.append(editor);
  const preview = editor.querySelector('.story-layout-preview');
  const canvas = editor.querySelector('.story-card-canvas');
  const card = editor.querySelector('.story-card-position');
  const size = editor.querySelector('input[type="range"]');
  const colorToggle = editor.querySelector('.story-color-toggle');
  const palette = editor.querySelector('#storyColorPalette');
  const colorInput = palette.querySelector('input');
  const eyedropper = palette.querySelector('[data-story-eyedropper]');
  const sample = editor.querySelector('.story-color-sample');
  const guideX = editor.querySelector('.story-layout-guide-x');
  const guideY = editor.querySelector('.story-layout-guide-y');
  const publish = editor.querySelector('[data-layout-publish]');
  const cancel = editor.querySelector('[data-layout-cancel]');
  const feedback = editor.querySelector('[role="status"]');
  const pointers = new Map();
  let publishLayout,
    placement,
    drag,
    guideTimer,
    pixels,
    picking = false,
    samplePointer,
    previousColor;

  function clearGuides() {
    clearTimeout(guideTimer);
    guideX.hidden = guideY.hidden = true;
  }

  function move(x, y) {
    const snap = value => (Math.abs(value - 50) <= 2.5 ? 50 : Math.min(85, Math.max(15, value)));
    placement.x = snap(x);
    placement.y = snap(y);
    clearGuides();
    guideX.hidden = placement.x !== 50;
    guideY.hidden = placement.y !== 50;
    shareCard.position(card, placement);
  }

  function gesture() {
    const [a, b] = pointers.values();
    if (!b) return { x: a.x, y: a.y, distance: 0 };
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(a.x - b.x, a.y - b.y) };
  }

  function startDrag() {
    drag = { ...placement, start: gesture(), bounds: canvas.getBoundingClientRect() };
  }

  function setBackground(color) {
    placement.background = color || undefined;
    preview.style.setProperty('background', color || '');
    preview.classList.toggle('has-story-color', Boolean(color));
    colorToggle.style.setProperty('--selected-story-color', color || '');
    if (color) colorInput.value = color;
  }

  function stopPicking() {
    picking = false;
    samplePointer = undefined;
    sample.hidden = true;
    eyedropper.setAttribute('aria-pressed', 'false');
    preview.classList.remove('is-picking-color');
  }

  function loadImagePixels() {
    const photo = card.querySelector('img');
    if (!photo) return;
    const source = new Image();
    source.crossOrigin = 'anonymous';
    source.onload = () => {
      if (card.querySelector('img') !== photo) return;
      const raster = document.createElement('canvas');
      const ratio = Math.min(1, 512 / Math.max(source.naturalWidth, source.naturalHeight));
      raster.width = Math.max(1, Math.round(source.naturalWidth * ratio));
      raster.height = Math.max(1, Math.round(source.naturalHeight * ratio));
      try {
        const context = raster.getContext('2d', { willReadFrequently: true });
        context.drawImage(source, 0, 0, raster.width, raster.height);
        pixels = context.getImageData(0, 0, raster.width, raster.height);
      } catch {
        /* Custom colors remain available when the image cannot be sampled. */
      }
    };
    source.src = photo.src;
  }

  function sampleAt(event) {
    const photo = card.querySelector('img');
    if (!photo || !pixels) return;
    const rect = photo.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    // Undo the card's slight tilt and zoom, then account for the cover crop.
    const tilt = (1.5 * Math.PI) / 180;
    const x = (dx * Math.cos(tilt) - dy * Math.sin(tilt)) / placement.scale;
    const y = (dx * Math.sin(tilt) + dy * Math.cos(tilt)) / placement.scale;
    const width = photo.offsetWidth,
      height = photo.offsetHeight;
    if (Math.abs(x) >= width / 2 || Math.abs(y) >= height / 2) return;
    const coverScale = Math.max(width / pixels.width, height / pixels.height);
    const column = Math.min(pixels.width - 1, Math.max(0, Math.floor(x / coverScale + pixels.width / 2)));
    const row = Math.min(pixels.height - 1, Math.max(0, Math.floor(y / coverScale + pixels.height / 2)));
    const offset = (row * pixels.width + column) * 4;
    if (!pixels.data[offset + 3]) return;
    const sampledColor = '#' + [...pixels.data.slice(offset, offset + 3)].map(value => value.toString(16).padStart(2, '0')).join('');
    const bounds = preview.getBoundingClientRect();
    sample.style.left = `${event.clientX - bounds.left}px`;
    sample.style.top = `${event.clientY - bounds.top}px`;
    sample.style.background = sampledColor;
    sample.hidden = false;
    setBackground(sampledColor);
  }

  function showPalette(open) {
    if (open) previousColor = placement.background;
    palette.hidden = !open;
    colorToggle.setAttribute('aria-expanded', String(open));
    if (!open) stopPicking();
  }
  colorToggle.addEventListener('click', () => showPalette(palette.hidden));
  palette.querySelector('[data-color-cancel]').addEventListener('click', () => {
    setBackground(previousColor);
    feedback.textContent = '';
    showPalette(false);
    colorToggle.focus();
  });
  palette.querySelector('[data-color-done]').addEventListener('click', () => {
    feedback.textContent = '';
    showPalette(false);
    colorToggle.focus();
  });
  palette.querySelectorAll('[data-story-color]').forEach(button => {
    const color = button.dataset.storyColor;
    if (color) button.style.background = color;
    button.addEventListener('click', () => {
      stopPicking();
      feedback.textContent = '';
      setBackground(color);
    });
  });
  colorInput.addEventListener('input', () => {
    stopPicking();
    feedback.textContent = '';
    setBackground(colorInput.value);
  });
  eyedropper.addEventListener('click', () => {
    if (picking) {
      stopPicking();
      feedback.textContent = '';
      return;
    }
    if (!pixels) {
      feedback.textContent = 'This image is not ready for sampling. Try again or choose a custom color.';
      return;
    }
    picking = true;
    eyedropper.setAttribute('aria-pressed', 'true');
    preview.classList.add('is-picking-color');
    feedback.textContent = 'Drag over the photo to pick a color.';
  });

  preview.addEventListener('pointerdown', event => {
    if (publish.disabled || event.button !== 0 || event.target.closest('button, label, input')) return;
    if (picking) {
      if (samplePointer !== undefined) return;
      samplePointer = event.pointerId;
      preview.setPointerCapture(event.pointerId);
      sampleAt(event);
      return;
    }
    if (pointers.size >= 2 || (!pointers.size && !card.contains(event.target))) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    preview.setPointerCapture(event.pointerId);
    startDrag();
  });
  preview.addEventListener('pointermove', event => {
    if (samplePointer === event.pointerId) {
      sampleAt(event);
      return;
    }
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const point = gesture();
    if (drag.start.distance > 0) {
      placement.scale = Math.min(1.5, Math.max(0.5, (drag.scale * point.distance) / drag.start.distance));
      size.value = String(Math.round(placement.scale * 100));
    }
    move(drag.x + ((point.x - drag.start.x) * 100) / drag.bounds.width, drag.y + ((point.y - drag.start.y) * 100) / drag.bounds.height);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    preview.addEventListener(name, event => {
      if (samplePointer === event.pointerId) {
        stopPicking();
        feedback.textContent = '';
        return;
      }
      if (!pointers.delete(event.pointerId)) return;
      if (pointers.size) startDrag();
      else drag = null;
      clearGuides();
    });
  }
  preview.addEventListener('keydown', event => {
    const steps = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] };
    const step = steps[event.key];
    if (!step || publish.disabled) return;
    event.preventDefault();
    move(placement.x + step[0], placement.y + step[1]);
    guideTimer = setTimeout(clearGuides, 500);
  });
  size.addEventListener('input', () => {
    placement.scale = Number(size.value) / 100;
    shareCard.position(card, placement);
  });
  editor.querySelector('[data-layout-center]').addEventListener('click', () => {
    move(50, 50);
    guideTimer = setTimeout(clearGuides, 500);
  });
  cancel.addEventListener('click', () => editor.close());
  editor.addEventListener('cancel', event => {
    if (publish.disabled) event.preventDefault();
  });
  editor.addEventListener('close', () => {
    pointers.clear();
    drag = null;
    clearGuides();
    showPalette(false);
  });
  publish.addEventListener('click', async () => {
    publish.disabled = cancel.disabled = true;
    feedback.textContent = 'Sharing…';
    try {
      await publishLayout({ ...placement });
      editor.close();
    } catch (error) {
      feedback.textContent = error.message;
    } finally {
      publish.disabled = cancel.disabled = false;
    }
  });

  window.MiuStoryLayoutEditor = {
    open(item, author, onPublish) {
      if (!item || editor.open) return;
      publishLayout = onPublish;
      placement = { x: 50, y: 50, scale: 1 };
      pixels = undefined;
      size.value = '100';
      colorInput.value = '#98243d';
      feedback.textContent = '';
      card.innerHTML = shareCard.markup(item, author, { preview: true });
      preview.querySelector('.story-ambient').innerHTML = shareCard.backdrop(item);
      setBackground('');
      loadImagePixels();
      shareCard.position(card, placement);
      editor.showModal();
    }
  };
})();
