const MAX_FEED_VIDEO_BYTES = 50 * 1024 * 1024;
const FEED_MEDIA_FOLDER = 'miu-feed-media';
function looksLikeVideo(source) {
  return typeof source === 'string' && (/^data:video\//i.test(source) || /\/video\/(?:upload|authenticated|private)\//i.test(source));
}
async function validateFeedMedia(type, body, previous, { cloudinary, cloudName }) {
  const source = typeof body.image === 'string' ? body.image : previous || '';
  if (!looksLikeVideo(source)) return source;
  if (type !== 'feed') throw Object.assign(new Error('Videos are supported in feed posts only.'), { status: 400 });
  if (source === previous) return source;
  try {
    const url = new URL(source),
      publicId = body.videoPublicId;
    if (
      !cloudName ||
      url.protocol !== 'https:' ||
      url.hostname !== 'res.cloudinary.com' ||
      !url.pathname.startsWith(`/${cloudName}/video/upload/`) ||
      typeof publicId !== 'string' ||
      !publicId.startsWith(`${FEED_MEDIA_FOLDER}/${FEED_MEDIA_FOLDER}-`)
    )
      throw new Error();
    const asset = await cloudinary.api.resource(publicId, { resource_type: 'video', type: 'upload' });
    if (
      asset.resource_type !== 'video' ||
      !['mp4', 'webm'].includes(asset.format) ||
      !Number.isFinite(asset.bytes) ||
      asset.bytes <= 0 ||
      asset.bytes > MAX_FEED_VIDEO_BYTES ||
      asset.secure_url !== url.href
    )
      throw new Error();
    return url.href;
  } catch {
    throw Object.assign(new Error('Choose a valid MP4 or WebM video up to 50 MB and upload it again.'), { status: 400 });
  }
}
// Extra photos/videos of a feed post (after the first, which stays in `image`), up to 9 more.
// Photos must be this site's Cloudinary image uploads; videos get the same check as the first item.
// Items already saved on the record are kept without re-checking. Returns the list of URLs.
const MAX_FEED_EXTRA_MEDIA = 9;
async function validateFeedMediaList(type, list, previous, options) {
  if (list === undefined) return Array.isArray(previous) ? previous : [];
  if (type !== 'feed' || !Array.isArray(list) || list.length > MAX_FEED_EXTRA_MEDIA) {
    throw Object.assign(new Error(`Add up to ${MAX_FEED_EXTRA_MEDIA + 1} photos or videos to a post.`), { status: 400 });
  }
  const kept = new Set(Array.isArray(previous) ? previous : []);
  const result = [];
  for (const entry of list) {
    const url = typeof entry === 'string' ? entry : entry?.url;
    if (typeof url !== 'string' || !url)
      throw Object.assign(new Error('One of the post photos is missing. Upload it again.'), { status: 400 });
    if (kept.has(url)) {
      result.push(url);
      continue;
    }
    if (looksLikeVideo(url)) {
      result.push(await validateFeedMedia(type, { image: url, videoPublicId: entry?.publicId }, '', options));
      continue;
    }
    let valid = false;
    try {
      const parsed = new URL(url);
      valid =
        Boolean(options.cloudName) &&
        parsed.protocol === 'https:' &&
        parsed.hostname === 'res.cloudinary.com' &&
        parsed.pathname.startsWith(`/${options.cloudName}/image/upload/`) &&
        url.length <= 2000;
    } catch {
      valid = false;
    }
    if (!valid) throw Object.assign(new Error('Choose PNG, JPG or WebP photos up to 10 MB and upload them again.'), { status: 400 });
    result.push(url);
  }
  return [...new Set(result)];
}
module.exports = { validateFeedMedia, validateFeedMediaList, MAX_FEED_VIDEO_BYTES, FEED_MEDIA_FOLDER, MAX_FEED_EXTRA_MEDIA };
