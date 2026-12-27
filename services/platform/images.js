// Pictures and files on Cloudinary: signing uploads, checking what was uploaded, and removing what nobody uses.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { getCloudinaryCredentials } = require('./cloudinary-config');
const { verifyPublicCloudinaryImage, verifyCloudinaryUploadResponse } = require('./cloudinary-image-validation');
const { FEED_MEDIA_FOLDER } = require('../content/feed-video');
const { Application } = require('../../database/app-models');
const { picsDirectory } = require('./site-state');

// Upload and mail SDKs load on first use so serverless cold starts stay fast.
let cloudinarySdk;
const cloudinary = new Proxy(
  {},
  {
    get(target, key) {
      if (!cloudinarySdk) {
        cloudinarySdk = require('cloudinary').v2;
        if (cloudinaryConfigured) cloudinarySdk.config({ ...cloudinaryCredentials, secure: true });
      }
      return cloudinarySdk[key];
    }
  }
);

const cloudinaryCredentials = getCloudinaryCredentials();
const cloudinaryConfigured = Boolean(cloudinaryCredentials);
const MAX_IMAGE_UPLOAD_BYTES = 10 * 1024 * 1024;
const cloudinaryFolders = Object.freeze({
  feed: FEED_MEDIA_FOLDER,
  club: 'miu-clubs',
  applicant: 'miu-applicants',
  university: 'miu-university-content',
  eventReport: 'miu-event-reports'
});

// allowed_formats is part of the signature, so Cloudinary itself refuses any other file type.
function signCloudinaryUpload(folder, allowedFormats = 'jpg,png,webp') {
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `${folder}-${crypto.randomUUID()}`;
  const params = {
    allowed_formats: allowedFormats,
    folder,
    timestamp,
    public_id: publicId,
    overwrite: false
  };
  return {
    cloudName: cloudinaryCredentials.cloud_name,
    apiKey: cloudinaryCredentials.api_key,
    signature: cloudinary.utils.api_sign_request(params, cloudinaryCredentials.api_secret),
    timestamp,
    folder,
    publicId,
    allowedFormats
  };
}

// Signed browser uploads return https://res.cloudinary.com/<cloud>/image/upload/... URLs.
function isOwnCloudinaryImageUrl(value) {
  try {
    const url = new URL(value);
    return (
      Boolean(cloudinaryCredentials?.cloud_name) &&
      url.protocol === 'https:' &&
      url.hostname === 'res.cloudinary.com' &&
      url.pathname.startsWith(`/${cloudinaryCredentials.cloud_name}/image/upload/`)
    );
  } catch {
    return false;
  }
}

async function readCloudinaryAsset(url, publicId, expectedFolder) {
  if (typeof url !== 'string' || typeof publicId !== 'string') return null;
  try {
    const cloudName = cloudinaryCredentials?.cloud_name;
    const publicIdParts = publicId.split('/');
    const leafId = publicIdParts.at(-1);
    if (
      !leafId?.startsWith(`${expectedFolder}-`) ||
      !new RegExp(`^${expectedFolder}-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, 'i').test(leafId) ||
      publicIdParts.length > 2 ||
      (publicIdParts.length === 2 && publicIdParts[0] !== expectedFolder)
    )
      return null;

    // Cloudinary's Admin API can be unavailable even when a signed browser
    // upload completed. Verify the public asset over HTTPS instead, bounded by
    // the same size and image-format rules as the client upload.
    const verification = await verifyPublicCloudinaryImage(url, publicId, cloudName, MAX_IMAGE_UPLOAD_BYTES);
    if (!verification.valid) {
      console.warn('Cloudinary image verification failed:', verification.reason);
      return null;
    }
    return { url, publicId };
  } catch {
    return null;
  }
}

async function getApplicantPhoto(payload) {
  if (payload?.photoPublicId) {
    if (payload.photoUploadSignature && payload.photoVersion) {
      const verified = verifyCloudinaryUploadResponse(
        payload.photo,
        payload.photoPublicId,
        payload.photoVersion,
        payload.photoUploadSignature,
        cloudinaryFolders.applicant,
        cloudinaryCredentials?.cloud_name,
        cloudinaryCredentials?.api_secret,
        cloudinary.utils
      );
      return verified ? { url: payload.photo, publicId: payload.photoPublicId } : null;
    }
    return readCloudinaryAsset(payload.photo, payload.photoPublicId, cloudinaryFolders.applicant);
  }
  const match = typeof payload?.photo === 'string' ? payload.photo.match(/^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+=*)$/) : null;
  if (!match) return null;
  const image = Buffer.from(match[2], 'base64');
  if (!image.length || image.length > MAX_IMAGE_UPLOAD_BYTES) return null;
  return { url: payload.photo, publicId: '' };
}

function removeManagedImage(imagePath) {
  const fileName = String(imagePath || '')
    .split('/')
    .pop();
  if (!/^club-\d+\.(png|jpg|webp)$/.test(fileName)) return;

  const filePath = path.join(picsDirectory, fileName);
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
}

async function removeClubImage(club) {
  if (club?.imagePublicId && cloudinaryConfigured) {
    try {
      await cloudinary.uploader.destroy(club.imagePublicId, { resource_type: 'image' });
    } catch (error) {
      console.error('Cloudinary image cleanup failed:', error.name);
    }
    return;
  }

  removeManagedImage(club?.image);
}

async function removeApplicantPhoto(publicId) {
  if (!cloudinaryConfigured || typeof publicId !== 'string' || !publicId.split('/').pop().startsWith(`${cloudinaryFolders.applicant}-`))
    return;
  try {
    // A profile photo can be shared by several applications.
    if (
      (await require('../accounts/account-photo').AccountPhoto.exists({ publicId })) ||
      (await Application.exists({ photoPublicId: publicId }))
    )
      return;
    await cloudinary.uploader.destroy(publicId, { resource_type: 'image', type: 'upload' });
  } catch (error) {
    console.error('Cloudinary applicant photo cleanup failed:', error.name);
  }
}
// Event report photos are verified Cloudinary uploads; small inline images are accepted when Cloudinary is not configured.
const MAX_INLINE_REPORT_PHOTO_BYTES = 1.5 * 1024 * 1024;
function verifyEventReportPhoto(photo) {
  if (photo && typeof photo.publicId === 'string' && photo.publicId) {
    return verifyCloudinaryUploadResponse(
      photo.url,
      photo.publicId,
      photo.version,
      photo.signature,
      cloudinaryFolders.eventReport,
      cloudinaryCredentials?.cloud_name,
      cloudinaryCredentials?.api_secret,
      cloudinary.utils
    )
      ? { url: photo.url, publicId: photo.publicId }
      : null;
  }
  if (cloudinaryConfigured) return null;
  const match = typeof photo?.url === 'string' ? photo.url.match(/^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+=*)$/) : null;
  const bytes = match ? Buffer.from(match[2], 'base64') : null;
  return bytes && bytes.length && bytes.length <= MAX_INLINE_REPORT_PHOTO_BYTES ? { url: photo.url, publicId: '' } : null;
}

module.exports = {
  cloudinaryConfigured,
  cloudinaryFolders,
  signCloudinaryUpload,
  MAX_IMAGE_UPLOAD_BYTES,
  readCloudinaryAsset,
  cloudinary,
  cloudinaryCredentials,
  isOwnCloudinaryImageUrl,
  verifyEventReportPhoto,
  removeApplicantPhoto,
  removeClubImage,
  getApplicantPhoto
};
