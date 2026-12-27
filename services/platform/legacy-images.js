// Images moved from public/assets/img to Cloudinary (2026-12-01). Old records may still hold the local
// path; resolveLegacyImage turns it into the Cloudinary URL. Keys are lower-case paths without ?v= tags.
const LEGACY_IMAGES = {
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
  '/assets/img/pics/pwa-icon-192.png':
    'https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png',
  '/assets/img/pics/pwa-icon-512.png':
    'https://res.cloudinary.com/dksecydgj/image/upload/v1796119912/miu-activities/static/pics/pwa-icon-512.png',
  '/assets/img/pics/tedx.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119913/miu-activities/static/pics/tedx.jpg',
  '/assets/img/pics/theater.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119915/miu-activities/static/pics/theater.jpg',
  '/assets/img/pics/tuners.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119917/miu-activities/static/pics/tuners.jpg',
  '/assets/img/pics/utopia.jpg': 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119918/miu-activities/static/pics/Utopia.jpg'
};

function resolveLegacyImage(value) {
  if (typeof value !== 'string' || !value.includes('/assets/img/')) return value;
  const local = value
    .replace(/^https?:\/\/[^/]+/i, '')
    .split('?')[0]
    .toLowerCase()
    .replace(/\/club-thumbnails\/([a-z]+)-480\.jpg$/, '/$1.jpg');
  return LEGACY_IMAGES[local] || value;
}

module.exports = { LEGACY_IMAGES, resolveLegacyImage };
