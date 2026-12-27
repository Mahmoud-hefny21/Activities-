// Images that used to live in the code are now on Cloudinary; old records may still hold the local path.
window.MIU_LEGACY_IMAGES = {
  '/assets/img/brand/miu-campus-wide.webp': '/assets/img/brand/miu-campus-evening.webp',
  '/assets/img/brand/miu-campus.webp': '/assets/img/brand/miu-campus-evening.webp',
  '/assets/img/brand/miu-logo.webp':
    'https://res.cloudinary.com/dksecydgj/image/upload/v1796119897/miu-activities/static/brand/miu-logo.webp',
  '/assets/img/pics/acpc.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119898/miu-activities/static/pics/acpc.jpg',
  '/assets/img/pics/cdc.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119898/miu-activities/static/pics/cdc.jpg',
  '/assets/img/pics/dimas.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119900/miu-activities/static/pics/dimas.jpg',
  '/assets/img/pics/gamerslegacy.jpg':
    'https://res.cloudinary.com/dksecydgj/image/upload/v1796119901/miu-activities/static/pics/gamerslegacy.jpg',
  '/assets/img/pics/ieee.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119902/miu-activities/static/pics/ieee.jpg',
  '/assets/img/pics/ihepc.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119903/miu-activities/static/pics/ihepc.jpg',
  '/assets/img/pics/logo.svg.png': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png',
  '/assets/img/pics/msp.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119906/miu-activities/static/pics/msp.jpg',
  '/assets/img/pics/mun.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119909/miu-activities/static/pics/mun.jpg',
  '/assets/img/pics/tedx.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119913/miu-activities/static/pics/tedx.jpg',
  '/assets/img/pics/theater.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119915/miu-activities/static/pics/theater.jpg',
  '/assets/img/pics/tuners.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119917/miu-activities/static/pics/tuners.jpg',
  '/assets/img/pics/utopia.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119918/miu-activities/static/pics/Utopia.jpg'
};
// Smaller images for lists and cards: Cloudinary pictures are resized and compressed on the fly
// (f_auto,q_auto,w_N). Full-size views keep the original.
window.miuImage = function miuImage(value, width = 480) {
  if (typeof value !== 'string' || !value) return value;
  try {
    let url = new URL(value, location.origin);
    // The old campus photo was also saved with its Cloudinary address.
    const legacy = window.MIU_LEGACY_IMAGES[url.pathname.replace(/^.*\/static(?=\/brand\/miu-campus)/, `/assets/img`).toLowerCase()];
    if (legacy) url = new URL(legacy, location.origin);
    if (url.hostname === 'res.cloudinary.com' && /\/image\/upload\/v\d+\//.test(url.pathname)) {
      url.pathname = url.pathname.replace('/image/upload/', `/image/upload/f_auto,q_auto,w_${width},c_limit/`);
      return url.href;
    }
    if (legacy) return legacy;
  } catch {
    /* keep the original */
  }
  return value;
};

window.isMiuEventLogo = function isMiuEventLogo(value) {
  if (typeof value !== 'string' || !value) return false;
  try {
    const path = new URL(value, location.origin).pathname;
    return /\/(?:logo[.-]svg\.png|miu-logo(?:-dark)?\.(?:webp|png|svg))$/i.test(path);
  } catch {
    return false;
  }
};

// Club events use their upload or their own logo. Official events may use the red MIU logo.
window.miuEventPictures = function miuEventPictures(event, width = 480) {
  const clubLogo = event.clubImage;
  const miuLogo = window.MIU_LEGACY_IMAGES['/assets/img/brand/miu-logo.webp'];
  const cover = event.university && /\/logo[.-]svg\.png(?:[?#]|$)/i.test(event.image || '') ? miuLogo : event.image;
  const sources = [
    { value: cover, isLogo: event.image === clubLogo || event.image === event.organization?.image || window.isMiuEventLogo(event.image) },
    { value: event.university ? event.organization?.image || miuLogo : clubLogo, isLogo: true },
    { value: event.university ? miuLogo : null, isLogo: true }
  ];
  const seen = new Set();
  return sources.flatMap(({ value, isLogo }) => {
    if (typeof value !== 'string' || !value.trim() || (!event.university && window.isMiuEventLogo(value))) return [];
    const raw = value.trim();
    try {
      const url = new URL(raw, location.origin);
      if (!['http:', 'https:'].includes(url.protocol) && !/^data:image\//i.test(raw)) return [];
    } catch {
      return [];
    }
    const source = event.university && /\/logo[.-]svg\.png(?:[?#]|$)/i.test(raw) ? miuLogo : raw;
    const src = window.miuImage(source, width);
    if (seen.has(src)) return [];
    seen.add(src);
    return [{ src, isLogo }];
  });
};

window.openMiuEventPhoto = (() => {
  let viewer;
  return (picture, label) => {
    if (!picture?.src) return;
    if (!viewer) {
      viewer = document.createElement('dialog');
      viewer.className = 'event-photo-dialog';
      viewer.setAttribute('aria-label', 'Event image');
      viewer.innerHTML =
        '<form method="dialog"><button type="submit" aria-label="Close image" autofocus>&times;</button></form><img alt="">';
      viewer.addEventListener('click', event => {
        if (event.target === viewer) viewer.close();
      });
      document.body.append(viewer);
    }
    const image = viewer.querySelector('img');
    image.src = picture.src;
    image.alt = label || 'Event image';
    image.classList.toggle('is-logo', picture.isLogo);
    if (!viewer.open) viewer.showModal();
  };
})();

window.showMiuEventPicture = function showMiuEventPicture(image, event, width, frame = image) {
  const pictures = window.miuEventPictures(event, width);
  const show = index => {
    const picture = pictures[index];
    frame.hidden = !picture;
    image.classList.toggle('university-brand-image', picture?.isLogo === true);
    image.onerror = picture ? () => show(index + 1) : null;
    if (picture) image.src = picture.src;
    else image.removeAttribute('src');
  };
  show(0);
};

// Any popup picture (booth, sponsor, club logo) opens bigger in the same fixed-size viewer as event pictures.
document.addEventListener('click', event => {
  const image = event.target.closest?.(
    '#boothDetail .booth-sheet-logo img, #sponsorDetail .booth-sheet-logo img, #clubDetail .detail-logo-frame img'
  );
  if (!image?.getAttribute('src') || !window.openMiuEventPhoto) return;
  window.openMiuEventPhoto({ src: image.currentSrc || image.src, isLogo: true }, image.alt || 'Image');
});
