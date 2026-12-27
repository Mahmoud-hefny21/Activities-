// Speaker requests: the club's invitation link, the speaker's own form, the club's requests and the answers of the club and the Dean.
const crypto = require('crypto');
const { cleanText } = require('../platform/helpers');
const { allowAttempt } = require('../security/attempt-limit');
const { getVisitorIpAddress } = require('../security/visitor-network');
const { assignedIds } = require('../staff/supervisor-dashboard');
const { mayView } = require('../workflow/workflow-policy');
const { speakerManagerIdentity } = require('./speaker-manager-access');
const { registerStaffSpeakerInvites } = require('./staff-speaker-invites');
const {
  CV_UPLOAD_TTL_MS,
  requesterKey,
  resolveSpeakerHosting,
  speakerInviteTokenHash,
  publicSpeakerDuplicateKey,
  validateSpeakerPayload,
  validatePublicSpeakerInvitePayload,
  canReviewSpeakerRequest,
  canClubReviewSpeakerRequest,
  validClubSpeakerDecision,
  validSpeakerDecision,
  speakerResubmissionStatus,
  validateSpeakerCvAsset,
  decodeSpeakerCvData
} = require('./speaker-requests');

function publicSpeakerRequest(record) {
  const storedAttachments = Array.isArray(record.speakerAttachments) ? record.speakerAttachments : [];
  const attachments = storedAttachments.length
    ? storedAttachments
    : record.cvPublicId
      ? [
          {
            publicId: record.cvPublicId,
            name: record.cvName || 'speaker-material.pdf',
            format: record.cvFormat || 'pdf'
          }
        ]
      : [];
  return {
    id: String(record._id),
    clubId: record.clubId,
    clubName: record.clubName,
    hostingType: record.hostingType || 'club',
    speakerName: record.speakerName,
    speakerEmail: record.speakerEmail || '',
    professionalDetails: record.professionalDetails,
    jobTitleCompany: record.jobTitleCompany || '',
    linkedinProfile: record.linkedinProfile || '',
    speakerSelectionReason: record.speakerSelectionReason || '',
    expectedStudentBenefit: record.expectedStudentBenefit || '',
    shortBio: record.shortBio || '',
    sessionFormat: record.sessionFormat || '',
    availability: record.availability || '',
    specialRequirements: record.specialRequirements || '',
    contactDetails: record.contactDetails,
    proposedTopic: record.proposedTopic,
    eventPurpose: record.eventPurpose,
    proposedDate: record.proposedDate,
    status: record.status,
    reviewerComment: record.reviewerComment || '',
    clubReviewerComment: record.clubReviewerComment || '',
    clubReviewedAt: record.clubReviewedAt || null,
    requesterType: record.requesterType,
    requesterId: record.requesterId,
    requesterEmail: record.requesterEmail || '',
    assignedHeadEmail: record.assignedHeadEmail || '',
    submittedAt: record.submittedAt,
    updatedAt: record.updatedAt,
    decidedAt: record.decidedAt,
    attachments: attachments.map((item, index) => ({
      index,
      name: item.name || `speaker-material.${item.format || 'pdf'}`,
      format: item.format || 'pdf'
    })),
    cvAvailable: attachments.length > 0,
    cvName: attachments[0]?.name || record.cvName || '',
    ...(record.workflow
      ? { workflow: { state: record.workflow.state, stageId: record.workflow.stageId, revision: record.workflow.revision } }
      : {}),
    ...(record.requesterType ? { requesterName: record.requesterName || '' } : {})
  };
}

function registerSpeakerRequests(app, deps) {
  const {
    requireClubAuth,
    requireSpeakerManager,
    requireLiveDatabase,
    isSameOriginRequest,
    getClubAccountFromRequest,
    mayInviteSpeakers,
    recordedRole,
    Club,
    SpeakerRequest,
    SpeakerCvUpload,
    SpeakerInvite,
    persistence,
    cloudinary,
    cloudinaryConfigured,
    adminSecret,
    verifySpeakerRequestAttachments,
    uploadSpeakerCv,
    workflowEngine,
    notifySpeakerWorkflow
  } = deps;
  const speakerUploadAttempts = new Map();

  async function findSpeakerInvite(token) {
    if (typeof token !== 'string' || !/^[a-f0-9]{64}$/i.test(token)) return null;
    return SpeakerInvite.findOne({
      tokenHash: speakerInviteTokenHash(token),
      revokedAt: null,
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }]
    }).lean();
  }

  function deriveStableSpeakerInviteToken(inviteId) {
    const secret = process.env.SPEAKER_INVITE_SECRET || process.env.ADMIN_SESSION_SECRET || adminSecret();
    if (!secret) throw new Error('Configure SPEAKER_INVITE_SECRET to create stable speaker links.');
    return crypto.createHmac('sha256', secret).update(`miu-speaker-invite:v1:${inviteId}`).digest('hex');
  }

  async function getOrCreateStableSpeakerInvite(club, actor, rotate = false) {
    const createdByEmail = String(actor.email || '').toLowerCase();
    const ownerFilter = { clubId: club.id, createdByEmail, revokedAt: null };
    if (!rotate) {
      const existing = await SpeakerInvite.findOne({ ...ownerFilter, stableToken: true, expiresAt: null }).lean();
      if (existing) {
        const token = deriveStableSpeakerInviteToken(existing._id);
        return { invite: existing, token, reused: true };
      }
    } else {
      await SpeakerInvite.updateMany(ownerFilter, { $set: { revokedAt: new Date() } });
    }

    const inviteId = new persistence.Types.ObjectId();
    const token = deriveStableSpeakerInviteToken(inviteId);
    try {
      const invite = await SpeakerInvite.create({
        _id: inviteId,
        clubId: club.id,
        clubName: club.name,
        createdByEmail,
        createdByName: actor.name || actor.committee || 'University organizer',
        createdByRole: recordedRole(actor.role),
        tokenHash: speakerInviteTokenHash(token),
        stableToken: true,
        expiresAt: null
      });
      return { invite, token, reused: false };
    } catch (error) {
      // A unique partial index makes concurrent requests from multiple devices
      // converge on the same permanent link.
      if (error?.code !== 11000) throw error;
      const existing = await SpeakerInvite.findOne({ ...ownerFilter, stableToken: true, expiresAt: null }).lean();
      if (!existing) throw error;
      return { invite: existing, token: deriveStableSpeakerInviteToken(existing._id), reused: true };
    }
  }

  function speakerInviteResponse(invite, token, reused) {
    return {
      url: `/speaker-intake.html?t=${token}`,
      expiresAt: invite.expiresAt || null,
      permanent: Boolean(invite.stableToken),
      reused,
      clubName: invite.clubName
    };
  }

  async function getSpeakerRequester(req, res) {
    if (req.speakerRequester) return req.speakerRequester;
    if (req.query?.as === 'student' || req.body?.requesterType === 'student') return null;
    return speakerManagerIdentity(await getClubAccountFromRequest(req, res));
  }

  app.post('/api/club/speaker-invites', requireClubAuth, requireSpeakerManager, async (req, res) => {
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    // Invitation links speak for the whole club: the president's. Heads still answer speaker requests assigned to them.
    if (!mayInviteSpeakers(req.clubAccount))
      return res.status(403).json({ message: 'Only the club president or vice president can create speaker invitation links.' });
    if (!requireLiveDatabase(res)) return;
    try {
      const club = await Club.findOne({ id: Number(req.clubAccount.clubId), archivedAt: null })
        .select('id name')
        .lean();
      if (!club) return res.status(404).json({ message: 'This club is not available.' });
      const result = await getOrCreateStableSpeakerInvite(club, req.clubAccount, req.body?.rotate === true);
      res.status(result.reused ? 200 : 201).json(speakerInviteResponse(result.invite, result.token, result.reused));
    } catch (error) {
      console.error('Speaker invitation creation failed:', error.name);
      res
        .status(503)
        .json({ message: error.message.includes('SPEAKER_INVITE_SECRET') ? error.message : 'Could not create a speaker invitation link.' });
    }
  });

  registerStaffSpeakerInvites(app, {
    requireClubAuth,
    getClubAccountFromRequest,
    requireLiveDatabase,
    isSameOriginRequest,
    Club,
    getOrCreateStableSpeakerInvite,
    speakerInviteResponse
  });

  app.get('/api/public/speaker-invites/:token', async (req, res) => {
    if (!requireLiveDatabase(res)) return;
    try {
      const invite = await findSpeakerInvite(req.params.token);
      if (!invite) return res.status(404).json({ message: 'This link no longer works. Ask the club for a new one.' });
      res.json({ clubName: invite.clubName, expiresAt: invite.expiresAt });
    } catch (error) {
      console.error('Public speaker invitation lookup failed:', error.name);
      res.status(503).json({ message: 'Could not load this speaker form. Please try again.' });
    }
  });

  app.post('/api/public/speaker-invites/:token/submit', async (req, res) => {
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'Reload the form and try again.' });
    if (!requireLiveDatabase(res)) return;
    let uploadedPublicId = '';
    try {
      const invite = await findSpeakerInvite(req.params.token);
      if (!invite) return res.status(404).json({ message: 'This link no longer works. Ask the club for a new one.' });
      if (!allowAttempt(speakerUploadAttempts, `public:${getVisitorIpAddress(req) || 'unknown'}`, 5, 10 * 60 * 1000))
        return res.status(429).json({ message: 'Too many submissions from this connection. Try again later.' });
      const validated = validatePublicSpeakerInvitePayload(req.body);
      if (validated.error) return res.status(400).json({ message: validated.error });
      if (!validated.value.speakerEmail)
        return res.status(400).json({ message: 'Provide an email address so the club can contact you and prevent duplicate requests.' });
      const club =
        invite.clubId === 0 && ['dean', 'supervisor'].includes(invite.createdByRole)
          ? { id: 0, name: 'MIU' }
          : await Club.findOne({ id: invite.clubId, archivedAt: null }).select('id name').lean();
      if (!club) return res.status(404).json({ message: 'The hosting club is no longer available.' });
      const activeRequesterKey = publicSpeakerDuplicateKey(club.id, validated.value.speakerEmail);
      if (await SpeakerRequest.exists({ activeRequesterKey }))
        return res.status(409).json({ message: 'You already have an active speaker request with this club.' });
      const materialData = req.body?.materialFileData || req.body?.cvFileData;
      let materialFormat = 'pdf';
      let materialName = '';
      if (materialData) {
        if (!cloudinaryConfigured)
          return res
            .status(503)
            .json({ message: 'Private attachment storage is unavailable right now. Submit without a file or try again later.' });
        const decoded = decodeSpeakerCvData(materialData);
        if (decoded.error) return res.status(400).json({ message: decoded.error });
        materialFormat = decoded.format;
        materialName = String(req.body?.materialName || '')
          .replace(/[^\p{L}\p{N} ._()\-]/gu, '')
          .trim()
          .slice(0, 180);
        if (!materialName || !materialName.toLowerCase().endsWith(`.${materialFormat}`))
          materialName = `speaker-material.${materialFormat}`;
        uploadedPublicId = `miu-speaker-cvs/${crypto.randomUUID()}.${materialFormat}`;
        const asset = await uploadSpeakerCv(decoded.buffer, uploadedPublicId);
        if (!validateSpeakerCvAsset(asset)) {
          await cloudinary.uploader.destroy(uploadedPublicId, { resource_type: 'raw', type: 'authenticated' }).catch(() => {});
          uploadedPublicId = '';
          return res.status(400).json({ message: 'The attachment must be a valid PDF, DOC, DOCX, PPT, or PPTX file no larger than 5 MB.' });
        }
      }
      const speakerAttachments = uploadedPublicId ? [{ publicId: uploadedPublicId, name: materialName, format: materialFormat }] : [];
      const speakerValues = {
        ...validated.value,
        clubId: club.id,
        clubName: club.name,
        requesterType: 'speaker',
        requesterId: `speaker:${validated.value.speakerEmail}`,
        requesterEmail: validated.value.speakerEmail,
        requesterRole: 'speaker',
        requesterName: validated.value.speakerName,
        hostingType: club.id === 0 ? 'miu' : 'club',
        assignedHeadEmail: ['president', 'vice_president', 'head'].includes(invite.createdByRole) ? invite.createdByEmail : '',
        inviteId: invite._id,
        cvPublicId: uploadedPublicId,
        cvFormat: materialFormat,
        cvName: materialName,
        speakerAttachments,
        status: club.id === 0 ? 'pending_dean' : 'pending_club',
        activeRequesterKey,
        decisionHistory: [{ action: 'submitted', role: 'speaker', email: validated.value.speakerEmail }]
      };
      await workflowEngine.createNew('speaker', speakerValues, { email: validated.value.speakerEmail, role: 'speaker' });
      res.status(201).json({ saved: true, message: 'Thank you! Your response was sent.' });
    } catch (error) {
      if (uploadedPublicId)
        await cloudinary.uploader.destroy(uploadedPublicId, { resource_type: 'raw', type: 'authenticated' }).catch(() => {});
      if (error?.code === 11000) return res.status(409).json({ message: 'You already have an active speaker request with this club.' });
      console.error('Public speaker request submission failed:', error.name);
      if (error.status) return res.status(error.status).json({ message: error.message });
      res.status(503).json({ message: 'Your proposal could not be saved. Please try again.' });
    }
  });

  app.get('/api/speaker-requests/context', requireSpeakerManager, async (req, res) => {
    if (!requireLiveDatabase(res)) return;
    try {
      const identity = await getSpeakerRequester(req, res);
      if (!identity) return res.status(401).json({ message: 'Sign in as an authorized club representative to request a speaker.' });
      const clubs = identity.type === 'student' ? await Club.find({ archivedAt: null }).select('id name').sort({ name: 1 }).lean() : [];
      const club =
        identity.type === 'club'
          ? req.speakerClub || (await Club.findOne({ id: identity.clubId, archivedAt: null }).select('id name').lean())
          : null;
      const clubRequestFilter =
        identity.role === 'head'
          ? {
              clubId: identity.clubId,
              $or: [{ assignedHeadEmail: { $in: ['', null] } }, { assignedHeadEmail: identity.email.toLowerCase() }]
            }
          : { clubId: identity.clubId };
      const requests = await SpeakerRequest.find(
        identity.type === 'student' ? { requesterType: 'student', requesterId: identity.id } : clubRequestFilter
      )
        .sort({ submittedAt: -1 })
        .lean();
      const visibleRequests = requests.filter(
        record =>
          !record.workflow || mayView({ email: identity.email, assignments: [{ role: identity.role, clubId: identity.clubId }] }, record)
      );
      res.json({
        identity: { type: identity.type, name: identity.name, email: identity.email, role: identity.role, clubId: identity.clubId || null },
        club,
        clubs,
        requests: visibleRequests.map(publicSpeakerRequest)
      });
    } catch (error) {
      console.error('Speaker request context failed:', error.name);
      res.status(503).json({ message: 'Could not load speaker request information. Please try again.' });
    }
  });

  app.post('/api/speaker-requests/cv-upload', requireSpeakerManager, async (req, res) => {
    if (!isSameOriginRequest(req))
      return res.status(403).json({ message: 'This upload request could not be verified. Reload and try again.' });
    if (!requireLiveDatabase(res)) return;
    if (!cloudinaryConfigured)
      return res.status(503).json({ message: 'Private CV uploads are unavailable because file storage is not configured.' });
    try {
      const identity = await getSpeakerRequester(req, res);
      if (!identity) return res.status(401).json({ message: 'Sign in as an authorized club representative before uploading a CV.' });
      const clubId = identity.type === 'club' ? identity.clubId : 0;
      const ownerKey = requesterKey(identity, clubId);
      if (!allowAttempt(speakerUploadAttempts, ownerKey, 5, 10 * 60 * 1000))
        return res.status(429).json({ message: 'Too many CV uploads. Wait a few minutes and try again.' });
      const decoded = decodeSpeakerCvData(req.body?.fileData);
      if (decoded.error) return res.status(400).json({ message: decoded.error });
      const publicId = `miu-speaker-cvs/${crypto.randomUUID()}.${decoded.format}`;
      const asset = await uploadSpeakerCv(decoded.buffer, publicId);
      if (!validateSpeakerCvAsset(asset)) {
        await cloudinary.uploader.destroy(publicId, { resource_type: 'raw', type: 'authenticated' }).catch(() => {});
        return res.status(400).json({ message: 'The uploaded file must be a valid PDF, DOC, DOCX, PPT, or PPTX no larger than 5 MB.' });
      }
      const uploadId = crypto.randomUUID();
      try {
        await SpeakerCvUpload.create({
          _id: uploadId,
          publicId,
          requesterKey: ownerKey,
          expiresAt: new Date(Date.now() + CV_UPLOAD_TTL_MS)
        });
      } catch (error) {
        await cloudinary.uploader.destroy(publicId, { resource_type: 'raw', type: 'authenticated' }).catch(() => {});
        throw error;
      }
      res.json({ uploadId });
    } catch (error) {
      console.error('Speaker CV upload setup failed:', error.name);
      res.status(503).json({ message: 'Could not prepare the private CV upload. Please try again.' });
    }
  });

  app.get('/api/speaker-requests', requireSpeakerManager, async (req, res) => {
    if (!requireLiveDatabase(res)) return;
    try {
      const identity = await getSpeakerRequester(req, res);
      if (!identity) return res.status(401).json({ message: 'Sign in to view your speaker requests.' });
      const filter =
        identity.type === 'student'
          ? { requesterType: 'student', requesterId: identity.id }
          : identity.role === 'head'
            ? {
                clubId: identity.clubId,
                $or: [{ assignedHeadEmail: { $in: ['', null] } }, { assignedHeadEmail: identity.email.toLowerCase() }]
              }
            : { clubId: identity.clubId };
      const records = await SpeakerRequest.find(filter).sort({ submittedAt: -1 }).lean();
      res.json(
        records
          .filter(
            record =>
              !record.workflow ||
              mayView({ email: identity.email, assignments: [{ role: identity.role, clubId: identity.clubId }] }, record)
          )
          .map(publicSpeakerRequest)
      );
    } catch (error) {
      console.error('Speaker request list failed:', error.name);
      res.status(503).json({ message: 'Could not load your speaker requests.' });
    }
  });

  app.post('/api/speaker-requests', requireSpeakerManager, async (req, res) => {
    if (!isSameOriginRequest(req))
      return res.status(403).json({ message: 'This form submission could not be verified. Reload and try again.' });
    if (!requireLiveDatabase(res)) return;
    try {
      const identity = await getSpeakerRequester(req, res);
      if (!identity) return res.status(401).json({ message: 'Sign in as an authorized club representative to submit this request.' });
      const validated = validateSpeakerPayload(req.body);
      if (validated.error) return res.status(400).json({ message: validated.error });
      const hosting = resolveSpeakerHosting(identity, req.body);
      if (!hosting) {
        return res.status(400).json({ message: 'Choose a valid hosting club or MIU official university event.' });
      }
      const { hostingType, clubId } = hosting;
      const club =
        hostingType === 'miu'
          ? { id: 0, name: 'MIU (Official University)' }
          : req.speakerClub || (await Club.findOne({ id: clubId, archivedAt: null }).select('id name').lean());
      if (!club) return res.status(404).json({ message: 'The selected club was not found.' });
      const activeRequesterKey = requesterKey(identity, clubId);
      if (await SpeakerRequest.exists({ activeRequesterKey })) {
        return res.status(409).json({ message: 'You already have a request here. Update it instead.' });
      }
      const upload = await verifySpeakerRequestAttachments(req.body, identity);
      if (upload.error) return res.status(400).json({ message: upload.error });
      const attachments = upload.attachments || [];
      const primaryAttachment = attachments[0];
      const speakerValues = {
        ...validated.value,
        clubId,
        clubName: club.name,
        hostingType,
        requesterType: identity.type,
        requesterId: identity.id,
        requesterEmail: identity.email,
        requesterRole: identity.role,
        requesterName: identity.name,
        speakerAttachments: attachments,
        cvPublicId: primaryAttachment?.publicId || '',
        cvFormat: primaryAttachment?.format || 'pdf',
        cvName: primaryAttachment?.name || '',
        status: identity.type === 'club' ? 'pending_supervisor' : hostingType === 'miu' ? 'pending_dean' : 'pending_club',
        activeRequesterKey,
        decisionHistory: [{ action: 'submitted', role: identity.role, email: identity.email }]
      };
      const record = await workflowEngine.createNew('speaker', speakerValues, { email: identity.email, role: identity.role });
      res.status(201).json(publicSpeakerRequest(record.toObject()));
    } catch (error) {
      if (error?.code === 11000) return res.status(409).json({ message: 'You already have a request here. Update it instead.' });
      console.error('Speaker request submission failed:', error.name);
      res
        .status(error.status || 503)
        .json({ message: error.status ? error.message : 'The speaker request was not saved. Please try again.' });
    }
  });

  app.post('/api/club/speaker-requests/:id/decision', requireClubAuth, async (req, res) => {
    if (!['president', 'vice_president', 'head'].includes(req.clubAccount?.role))
      return res.status(403).json({ message: 'Only the club president, vice president or a committee head can review speaker requests.' });
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'This decision could not be verified. Reload and try again.' });
    if (!requireLiveDatabase(res)) return;
    const action = req.body?.action;
    const comment = cleanText(req.body?.comment, 2000);
    if (!validClubSpeakerDecision('pending_club', action)) return res.status(400).json({ message: 'Choose accept or reject.' });
    if (action === 'reject' && !comment) return res.status(400).json({ message: 'Add a short reason before rejecting this request.' });
    try {
      if (!persistence.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Speaker request not found.' });
      const existing = await SpeakerRequest.findById(req.params.id).select('clubId status requesterEmail assignedHeadEmail').lean();
      if (!existing || Number(existing.clubId) !== Number(req.clubAccount.clubId))
        return res.status(404).json({ message: 'Speaker request not found.' });
      if (!canClubReviewSpeakerRequest(req.clubAccount, existing))
        return res
          .status(403)
          .json({ message: 'You cannot review this request. It may be assigned to another head, or you submitted it yourself.' });
      if (!validClubSpeakerDecision(existing.status, action))
        return res.status(409).json({ message: 'This request is no longer waiting for club review.' });
      const nextStatus = action === 'accept' ? 'pending_supervisor' : 'rejected';
      const now = new Date();
      const update = {
        $set: {
          status: nextStatus,
          clubReviewerEmail: req.clubAccount.email,
          clubReviewerRole: req.clubAccount.role,
          clubReviewerComment: comment,
          clubReviewedAt: now
        },
        $push: {
          decisionHistory: {
            action: action === 'accept' ? 'club_accepted' : 'club_rejected',
            role: req.clubAccount.role,
            email: req.clubAccount.email,
            comment,
            createdAt: now
          }
        }
      };
      if (action === 'reject') update.$unset = { activeRequesterKey: 1 };
      const record = await SpeakerRequest.findOneAndUpdate({ _id: req.params.id, status: existing.status }, update, {
        new: true,
        runValidators: true
      }).lean();
      if (!record) return res.status(409).json({ message: 'Another reviewer updated this request. Refresh before trying again.' });
      await notifySpeakerWorkflow(record);
      res.json(publicSpeakerRequest(record));
    } catch (error) {
      console.error('Club speaker request decision failed:', error.name);
      res.status(503).json({ message: 'The club decision was not saved. Please try again.' });
    }
  });

  app.patch('/api/speaker-requests/:id/resubmit', requireSpeakerManager, async (req, res) => {
    if (!isSameOriginRequest(req))
      return res.status(403).json({ message: 'This form submission could not be verified. Reload and try again.' });
    if (!requireLiveDatabase(res)) return;
    try {
      const identity = await getSpeakerRequester(req, res);
      if (!identity) return res.status(401).json({ message: 'Sign in to update your speaker request.' });
      const validated = validateSpeakerPayload(req.body);
      if (validated.error) return res.status(400).json({ message: validated.error });
      if (!persistence.isValidObjectId(req.params.id))
        return res.status(404).json({ message: 'This request is not available for changes.' });
      const existing = await SpeakerRequest.findOne({ _id: req.params.id, status: 'changes_requested' })
        .select(
          'status speakerEmail clubId hostingType requesterType requesterId requesterEmail assignedHeadEmail clubReviewedAt speakerAttachments cvPublicId cvFormat cvName'
        )
        .lean();
      if (!existing) return res.status(404).json({ message: 'This request is not available for changes.' });
      const isStudentOwner = identity.type === 'student' && existing.requesterType === 'student' && existing.requesterId === identity.id;
      const isClubOwner =
        identity.type === 'club' &&
        Number(existing.clubId) === identity.clubId &&
        (['president', 'vice_president'].includes(identity.role) ||
          existing.requesterId === identity.id ||
          (existing.assignedHeadEmail && existing.assignedHeadEmail.toLowerCase() === identity.email.toLowerCase()));
      if (!isStudentOwner && !isClubOwner) return res.status(404).json({ message: 'This request is not available for changes.' });
      const oldAttachments =
        Array.isArray(existing.speakerAttachments) && existing.speakerAttachments.length
          ? existing.speakerAttachments
          : existing.cvPublicId
            ? [
                {
                  publicId: existing.cvPublicId,
                  name: existing.cvName || `speaker-material.${existing.cvFormat || 'pdf'}`,
                  format: existing.cvFormat || 'pdf'
                }
              ]
            : [];
      if (Array.isArray(req.body?.attachmentUploads) && oldAttachments.length + req.body.attachmentUploads.length > 5) {
        return res
          .status(400)
          .json({ message: 'A request can have up to five supporting documents total. Remove an existing attachment before adding more.' });
      }
      const upload = await verifySpeakerRequestAttachments(req.body, identity);
      if (upload.error) return res.status(400).json({ message: upload.error });
      const resubmissionStatus = speakerResubmissionStatus(existing);
      const fields = {
        ...validated.value,
        speakerEmail: validated.value.speakerEmail || existing.speakerEmail || '',
        status: resubmissionStatus,
        reviewerComment: '',
        reviewerEmail: '',
        reviewerRole: '',
        decidedAt: null
      };
      if (resubmissionStatus === 'pending_club') fields.clubReviewerComment = '';
      const newAttachments = upload.attachments || [];
      if (newAttachments.length) {
        fields.speakerAttachments = [...oldAttachments, ...newAttachments];
        fields.cvPublicId = fields.speakerAttachments[0]?.publicId || '';
        fields.cvFormat = fields.speakerAttachments[0]?.format || 'pdf';
        fields.cvName = fields.speakerAttachments[0]?.name || '';
      }
      const record = await SpeakerRequest.findOneAndUpdate(
        { _id: req.params.id, status: 'changes_requested' },
        { $set: fields, $push: { decisionHistory: { action: 'resubmitted', role: identity.role, email: identity.email } } },
        { new: true, runValidators: true }
      ).lean();
      if (!record) return res.status(409).json({ message: 'This request was already updated. Refresh your list before trying again.' });
      await notifySpeakerWorkflow(record);
      res.json(publicSpeakerRequest(record));
    } catch (error) {
      console.error('Speaker request update failed:', error.name);
      res.status(503).json({ message: 'The updated request was not saved. Please try again.' });
    }
  });

  app.get('/api/speaker-requests/:id/cv', async (req, res) => {
    if (!requireLiveDatabase(res)) return;
    if (!cloudinaryConfigured) return res.status(503).json({ message: 'Private CV storage is temporarily unavailable.' });
    try {
      const identity = await getSpeakerRequester(req, res);
      const committee = await getClubAccountFromRequest(req, res);
      if (!persistence.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Speaker request not found.' });
      const record = await SpeakerRequest.findById(req.params.id).lean();
      if (!record) return res.status(404).json({ message: 'Speaker request not found.' });
      const owner =
        identity &&
        ((record.requesterType === 'student' && identity.type === 'student' && record.requesterId === identity.id) ||
          (identity.type === 'club' &&
            ['president', 'vice_president', 'head'].includes(identity.role) &&
            Number(record.clubId) === identity.clubId &&
            (['president', 'vice_president'].includes(identity.role) ||
              !record.assignedHeadEmail ||
              record.assignedHeadEmail.toLowerCase() === identity.email.toLowerCase())));
      const dean =
        committee?.role === 'dean' &&
        (record.hostingType === 'miu' || Boolean(record.clubReviewedAt)) &&
        canReviewSpeakerRequest(committee.role, record.requesterEmail, committee.email);
      const supervisor = committee?.role === 'supervisor' && assignedIds(committee).includes(Number(record.clubId));
      if (!owner && !dean && !supervisor) return res.status(403).json({ message: 'You do not have access to this attachment.' });
      const storedAttachments = Array.isArray(record.speakerAttachments) ? record.speakerAttachments : [];
      const attachments = storedAttachments.length
        ? storedAttachments
        : record.cvPublicId
          ? [{ publicId: record.cvPublicId, format: record.cvFormat || 'pdf' }]
          : [];
      const attachmentIndex = req.query.attachmentIndex === undefined ? 0 : Number(req.query.attachmentIndex);
      if (!Number.isInteger(attachmentIndex) || attachmentIndex < 0 || attachmentIndex >= attachments.length)
        return res.status(404).json({ message: 'This request has no attachment at that position.' });
      const attachment = attachments[attachmentIndex];
      const url = cloudinary.utils.private_download_url(attachment.publicId, attachment.format || 'pdf', {
        resource_type: 'raw',
        type: 'authenticated',
        expires_at: Math.floor(Date.now() / 1000) + 300,
        attachment: true
      });
      res.json({ url });
    } catch (error) {
      console.error('Speaker CV access failed:', error.name);
      res.status(503).json({ message: 'Could not prepare a secure CV download.' });
    }
  });

  app.get('/api/dean/speaker-requests', requireClubAuth, async (req, res) => {
    if (req.clubAccount?.role !== 'dean')
      return res.status(403).json({ message: 'Only the Dean of Student Life can review external speaker requests.' });
    if (!requireLiveDatabase(res)) return;
    try {
      const records = await SpeakerRequest.find({
        workflow: { $exists: false },
        $or: [
          { status: 'pending_dean' },
          {
            status: { $in: ['approved', 'rejected', 'changes_requested'] },
            reviewerRole: 'dean',
            $or: [{ hostingType: 'miu' }, { clubReviewedAt: { $ne: null } }]
          }
        ]
      })
        .sort({ submittedAt: -1 })
        .lean();
      records.sort((left, right) => Number(right.status === 'pending_dean') - Number(left.status === 'pending_dean'));
      res.json(
        records.map(record => ({
          ...publicSpeakerRequest(record),
          requesterType: record.requesterType,
          requesterEmail: record.requesterEmail
        }))
      );
    } catch (error) {
      console.error('Dean speaker request list failed:', error.name);
      res.status(503).json({ message: 'Could not load speaker requests right now.' });
    }
  });

  app.post('/api/dean/speaker-requests/:id/decision', requireClubAuth, async (req, res) => {
    if (req.clubAccount?.role !== 'dean')
      return res.status(403).json({ message: 'Only the Dean of Student Life can review external speaker requests.' });
    if (!isSameOriginRequest(req)) return res.status(403).json({ message: 'This decision could not be verified. Reload and try again.' });
    if (!requireLiveDatabase(res)) return;
    const action = req.body?.action;
    const comment = cleanText(req.body?.comment, 2000);
    if (!validSpeakerDecision('pending_dean', action))
      return res.status(400).json({ message: 'Choose approve, reject, or request changes.' });
    if (action === 'request_changes' && !comment)
      return res.status(400).json({ message: 'Add a comment explaining what changes are needed.' });
    try {
      if (!persistence.isValidObjectId(req.params.id)) return res.status(404).json({ message: 'Speaker request not found.' });
      const existing = await SpeakerRequest.findById(req.params.id).select('status requesterEmail').lean();
      if (!existing) return res.status(404).json({ message: 'Speaker request not found.' });
      if (!canReviewSpeakerRequest(req.clubAccount.role, existing.requesterEmail, req.clubAccount.email)) {
        return res.status(403).json({ message: 'A requester cannot review their own speaker request.' });
      }
      const status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'changes_requested';
      const now = new Date();
      const update = {
        $set: { status, reviewerRole: 'dean', reviewerEmail: req.clubAccount.email, reviewerComment: comment, decidedAt: now },
        $push: { decisionHistory: { action: status, role: 'dean', email: req.clubAccount.email, comment, createdAt: now } }
      };
      if (status === 'approved' || status === 'rejected') update.$unset = { activeRequesterKey: 1 };
      const record = await SpeakerRequest.findOneAndUpdate({ _id: req.params.id, status: 'pending_dean' }, update, {
        new: true,
        runValidators: true
      }).lean();
      if (!record) return res.status(409).json({ message: 'This request has already changed. Refresh the list before reviewing it.' });
      await notifySpeakerWorkflow(record);
      res.json(publicSpeakerRequest(record));
    } catch (error) {
      console.error('Dean speaker request decision failed:', error.name);
      res.status(503).json({ message: 'The decision was not saved. Please try again.' });
    }
  });
}

module.exports = { publicSpeakerRequest, registerSpeakerRequests };
