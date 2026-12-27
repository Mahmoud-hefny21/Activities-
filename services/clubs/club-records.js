// One club as it is saved, as pages read it, and as it is loaded when this server does not know it yet.
const { sanitizePublicClub } = require('./public-club-media');
const { cleanText } = require('../platform/helpers');
const { Club } = require('../../database/app-models');
const { readCloudinaryAsset, cloudinaryFolders } = require('../platform/images');
const { toApiRecord } = require('../platform/live-database');
const { site } = require('../platform/site-state');

function normalizeApplicationFields(fields) {
  if (!Array.isArray(fields)) return [];

  const usedKeys = new Set();
  const scopeCounts = new Map();
  return fields.flatMap((field, index) => {
    const committee = cleanText(field.committee, 100);
    const scope = committee.toLowerCase();
    if ((scopeCounts.get(scope) || 0) >= 12) return [];
    const label = cleanText(field.label, 100);
    let key = String(field.key || `question_${index + 1}`)
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 40);
    if (!label) return [];
    if (!key || usedKeys.has(key)) key = `question_${index + 1}`;
    while (usedKeys.has(key)) key = `${key}_${index + 1}`;
    usedKeys.add(key);

    const type = ['text', 'textarea', 'select'].includes(field.type) ? field.type : 'text';
    const options =
      type === 'select' && Array.isArray(field.options)
        ? [...new Set(field.options.map(option => cleanText(option, 100)).filter(Boolean))].slice(0, 20)
        : [];
    if (type === 'select' && options.length < 2) return [];

    scopeCounts.set(scope, (scopeCounts.get(scope) || 0) + 1);
    return [{ key, label, type, required: field.required === true, options, committee }];
  });
}

const DEFAULT_REQUIREMENTS = 'Contact the club for current application requirements.';
async function makeClub(payload, existing, id, verifiedImage = null) {
  const status = ['open', 'opening-soon', 'full', 'closed'].includes(payload.status) ? payload.status : 'open';
  const category = cleanText(payload.category, 80);
  const committee = cleanText(payload.committee, 100) || category;
  const socialLinks =
    payload.socialLinks === undefined
      ? existing?.socialLinks || []
      : (Array.isArray(payload.socialLinks) ? payload.socialLinks : String(payload.socialLinks || '').split(/\r?\n/))
          .map(link => cleanText(link, 240))
          .filter(link => /^https:\/\/[^\s]+$/i.test(link))
          .slice(0, 8);
  const club = {
    id,
    sortOrder: existing?.sortOrder ?? id,
    archivedAt: existing?.archivedAt || null,
    pinned: status === 'open' && payload.pinned === true,
    name: cleanText(payload.name, 80),
    committee,
    category,
    tagline: cleanText(payload.tagline, 140),
    image: existing?.image || '',
    imagePublicId: existing?.imagePublicId || '',
    imageFit: payload.imageFit === 'cover' ? 'cover' : 'contain',
    status,
    seats: 0,
    members: existing?.members ?? 0,
    memberRoster: existing?.memberRoster || [],
    committeeAvailability: existing?.committeeAvailability || [],
    applicants: existing?.applicants ?? 0,
    description: cleanText(payload.description, 1200),
    // No form asks for this any more: an edit keeps what is saved, a new club starts with the usual sentence.
    requirements: cleanText(payload.requirements, 600) || existing?.requirements || DEFAULT_REQUIREMENTS,
    applicationIntro: cleanText(payload.applicationIntro, 240),
    socialLinks,
    applicationFields:
      payload.applicationFields === undefined ? existing?.applicationFields || [] : normalizeApplicationFields(payload.applicationFields)
  };

  if (!club.name || !club.category || !club.tagline || !club.description) {
    return null;
  }

  if (verifiedImage) {
    club.image = verifiedImage.url;
    club.imagePublicId = verifiedImage.publicId;
  } else if (payload.imageUrl || payload.imagePublicId) {
    const uploadedImage = await readCloudinaryAsset(payload.imageUrl, payload.imagePublicId, cloudinaryFolders.club);
    if (!uploadedImage) return null;
    club.image = uploadedImage.url;
    club.imagePublicId = uploadedImage.publicId;
  }

  if (!club.image) return null;
  return club;
}

// The club list is read at startup. A club created since then by another server instance is added when it is first needed.
async function loadMissingClubs(ids) {
  const missing = [...new Set(ids.map(Number))].filter(
    id => Number.isSafeInteger(id) && id > 0 && !site.clubs.some(club => Number(club.id) === id)
  );
  if (!missing.length || !site.dbReady) return;
  for (const record of await Club.find({ id: { $in: missing } }).lean()) {
    if (!site.clubs.some(club => Number(club.id) === Number(record.id))) site.clubs.push(toApiRecord(record));
  }
}

const withLoadedClub = pickId => async (req, res, next) => {
  await loadMissingClubs([pickId(req)]).catch(error => console.error('Club could not be loaded:', error.name));
  next();
};

function toPublicClubRecord(record) {
  const club = sanitizePublicClub(toApiRecord(record));
  // Old records may still hold /assets/img/... paths; those images now live on Cloudinary.
  if (club?.image && typeof club.image === 'string' && club.image.includes('/assets/img/')) {
    try {
      club.image = require('../platform/legacy-images').resolveLegacyImage(club.image);
    } catch {
      /* keep the stored value */
    }
  }
  return club;
}

module.exports = { loadMissingClubs, toPublicClubRecord, withLoadedClub, makeClub, DEFAULT_REQUIREMENTS };
