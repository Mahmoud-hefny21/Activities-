// The documents sent with a speaker request. They are kept private, and each upload is used once, by the account that made it.
const { requesterKey, validateSpeakerCvAsset } = require('./speaker-requests');

function createSpeakerAttachments({ cloudinary, SpeakerCvUpload }) {
  async function verifySpeakerCvUpload(uploadId, identity) {
    if (!uploadId) return { publicId: '' };
    if (typeof uploadId !== 'string' || !/^[a-f0-9-]{36}$/i.test(uploadId)) {
      return { error: 'The CV upload could not be verified. Upload the PDF again.' };
    }
    const grant = await SpeakerCvUpload.findOne({
      _id: uploadId,
      requesterKey: requesterKey(identity, identity.type === 'club' ? identity.clubId : 0),
      consumedAt: null,
      expiresAt: { $gt: new Date() }
    }).lean();
    if (!grant) return { error: 'This CV upload expired or belongs to another account. Upload it again.' };
    try {
      const asset = await cloudinary.api.resource(grant.publicId, { resource_type: 'raw', type: 'authenticated' });
      if (!validateSpeakerCvAsset(asset)) {
        return { error: 'The uploaded file must be a PDF no larger than 5 MB.' };
      }
      const claimed = await SpeakerCvUpload.findOneAndUpdate(
        { _id: grant._id, consumedAt: null, expiresAt: { $gt: new Date() } },
        { $set: { consumedAt: new Date() } },
        { new: true }
      ).lean();
      if (!claimed) return { error: 'This CV upload has already been used. Upload it again.' };
      return { publicId: grant.publicId };
    } catch (error) {
      console.error('Speaker CV verification failed:', error.name);
      return { error: 'Could not verify the uploaded CV. Please upload it again.' };
    }
  }

  function sanitizeSpeakerAttachmentName(value, format) {
    let name = String(value || '')
      .split(/[\\/]/)
      .pop()
      .replace(/[^\p{L}\p{N} ._()\-]/gu, '')
      .trim()
      .slice(0, 180);
    if (!name || !name.toLowerCase().endsWith(`.${format}`)) name = `speaker-material.${format}`;
    return name;
  }

  async function verifySpeakerCvUploads(items, identity, session) {
    if (!Array.isArray(items)) return { error: 'The attachment list is invalid.' };
    if (items.length > 5) return { error: 'Choose up to five supporting documents.' };
    if (!items.length) return { attachments: [] };
    const ids = items.map(item => String(item?.uploadId || ''));
    if (ids.some(id => !/^[a-f0-9-]{36}$/i.test(id)) || new Set(ids).size !== ids.length) {
      return { error: 'One of the uploads could not be verified. Upload the files again.' };
    }
    const ownerKey = requesterKey(identity, identity.type === 'club' ? identity.clubId : 0);
    try {
      const grants = await Promise.all(
        ids.map(id => {
          const query = SpeakerCvUpload.findOne({ _id: id, requesterKey: ownerKey, consumedAt: null, expiresAt: { $gt: new Date() } });
          return (session ? query.session(session) : query).lean();
        })
      );
      if (grants.some(grant => !grant)) return { error: 'An upload expired or belongs to another account. Upload the files again.' };
      const assets = await Promise.all(
        grants.map(grant => cloudinary.api.resource(grant.publicId, { resource_type: 'raw', type: 'authenticated' }))
      );
      if (assets.some(asset => !validateSpeakerCvAsset(asset))) {
        return { error: 'Each attachment must be a valid PDF, DOC, DOCX, PPT, or PPTX no larger than 5 MB.' };
      }
      const consumedAt = new Date();
      const claimed = [];
      for (const grant of grants) {
        const claimQuery = SpeakerCvUpload.findOneAndUpdate(
          { _id: grant._id, requesterKey: ownerKey, consumedAt: null, expiresAt: { $gt: consumedAt } },
          { $set: { consumedAt } },
          { new: true }
        );
        const result = await (session ? claimQuery.session(session) : claimQuery).lean();
        if (!result) return { error: 'An upload was already used. Select and upload the files again.' };
        claimed.push(result);
      }
      return {
        attachments: claimed.map((grant, index) => {
          const format = String(assets[index].format).toLowerCase();
          return {
            publicId: grant.publicId,
            name: sanitizeSpeakerAttachmentName(items[index].name, format),
            format
          };
        })
      };
    } catch (error) {
      console.error('Speaker attachments verification failed:', error.name);
      return { error: 'Could not verify the uploaded documents. Please upload them again.' };
    }
  }

  async function verifySpeakerRequestAttachments(body, identity, session) {
    if (Array.isArray(body?.attachmentUploads)) return verifySpeakerCvUploads(body.attachmentUploads, identity, session);
    const legacy = await verifySpeakerCvUpload(body?.cvUploadId, identity);
    if (legacy.error) return legacy;
    if (!legacy.publicId) return { attachments: [] };
    const format = legacy.publicId.split('.').pop().toLowerCase();
    return { attachments: [{ publicId: legacy.publicId, name: sanitizeSpeakerAttachmentName(body?.cvName, format), format }] };
  }

  function uploadSpeakerCv(buffer, publicId) {
    return new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          resource_type: 'raw',
          type: 'authenticated',
          public_id: publicId,
          overwrite: false,
          allowed_formats: ['pdf', 'doc', 'docx', 'ppt', 'pptx']
        },
        (error, result) => (error ? reject(error) : resolve(result))
      );
      stream.end(buffer);
    });
  }

  return { verifySpeakerRequestAttachments, uploadSpeakerCv };
}

module.exports = { createSpeakerAttachments };
