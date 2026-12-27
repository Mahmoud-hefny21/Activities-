// The browser uploads straight to Cloudinary with a signature from here.
const { MAX_FEED_VIDEO_BYTES } = require('../content/feed-video');
const { getVisitorIpAddress } = require('../security/visitor-network');
const { allowAttempt } = require('../security/attempt-limit');
const headPermissions = require('../clubs/head-permissions');
const { isAdminSessionValid } = require('../accounts/admin-guards');
const { getClubAccountFromRequest } = require('../accounts/club-session');
const { headHasAssignedContent } = require('../accounts/club-session-routes');
const { contentTypesFor, canManageClubContent } = require('../clubs/club-access');
const { cloudinaryConfigured, cloudinaryFolders, signCloudinaryUpload, MAX_IMAGE_UPLOAD_BYTES } = require('./images');

const uploadSignatureAttempts = new Map();

function registerUploads(app) {
  app.post('/api/uploads/cloudinary-signature', async (req, res) => {
    if (!cloudinaryConfigured) {
      return res.status(503).json({ message: 'Image uploads are temporarily unavailable. Please try again later.' });
    }
    const purpose = req.body?.purpose;
    if (!Object.hasOwn(cloudinaryFolders, purpose)) return res.status(400).json({ message: 'Unsupported image upload.' });
    try {
      if (purpose === 'applicant') {
        if (!allowAttempt(uploadSignatureAttempts, getVisitorIpAddress(req) || 'unknown', 10, 10 * 60 * 1000))
          return res.status(429).json({ message: 'Too many photo uploads. Wait a few minutes and try again.' });
      }
      if (purpose === 'feed') {
        const account = await getClubAccountFromRequest(req, res);
        if (!account || !(contentTypesFor(account).length || (await headHasAssignedContent(account))))
          return res.status(403).json({ message: 'Club president or assigned committee head access is required to upload feed media.' });
      } else if (purpose === 'university') {
        const account = await getClubAccountFromRequest(req, res);
        if (account?.role !== 'miu_events' && !(await isAdminSessionValid(req, res)))
          return res.status(401).json({ message: 'University Events dashboard access is required.' });
      } else if (purpose === 'eventReport') {
        const account = await getClubAccountFromRequest(req, res);
        if (!canManageClubContent(account) && !headPermissions.headCan(account, 'events'))
          return res.status(403).json({ message: 'Only the club president, vice president or Head of Media uploads event report photos.' });
      } else if (purpose === 'club') {
        const account = await getClubAccountFromRequest(req, res);
        if (
          !(await isAdminSessionValid(req, res)) &&
          (!account || !['president', 'vice_president', 'pr', 'english', 'security', 'sso', 'dean'].includes(account.role))
        ) {
          return res.status(403).json({ message: 'This account cannot upload club images.' });
        }
      }
      const video = purpose === 'feed' && req.body.mediaType === 'video';
      return res.json({
        ...signCloudinaryUpload(cloudinaryFolders[purpose], video ? 'mp4,webm' : 'jpg,png,webp'),
        maxBytes: video ? MAX_FEED_VIDEO_BYTES : MAX_IMAGE_UPLOAD_BYTES
      });
    } catch (error) {
      console.error('Cloudinary signature generation failed:', error.name);
      return res.status(503).json({ message: 'Could not prepare the image upload. Please try again.' });
    }
  });
}

module.exports = { registerUploads };
