// The approval workflow of this site: who is asking, and what happens when a request is approved, changed or deleted.
const { validSponsorAttachment } = require('../security/attachment-validation');
const persistence = require('../../database');
const { validateFeedMedia, validateFeedMediaList } = require('../content/feed-video');
const { parseInteraction } = require('../content/student-feedback');
const { cairoDay, cleanText } = require('../platform/helpers');
const {
  Club,
  UniversityContent,
  ClubAccount,
  ContentRequest,
  SpeakerRequest,
  SpeakerCvUpload,
  EventRegistration,
  AttendanceActivityClosure,
  AttendanceRecord,
  AuditLog
} = require('../../database/app-models');
const { validateSpeakerPayload, validatePublicSpeakerInvitePayload } = require('../speakers/speaker-requests');
const { missingRequiredPublicContentImage } = require('../content/request-fields');
const { contentPublishAt } = require('../content/content-schedule');
const { correctionProblem } = require('../content/content-requirements');
const { requireMiuEventsDashboard, isAdminSessionValid } = require('../accounts/admin-guards');
const { getConfiguredAdminEmail } = require('../accounts/admin-session');
const { getClubAccountFromRequest } = require('../accounts/club-session');
const { getStudentAccountFromRequest, requireStudentAuth } = require('../accounts/student-session');
const { adminIdentityFromRequest } = require('../admin/admin-identity');
const {
  contentClubField,
  clubFieldFor,
  buildPublishedItem,
  publishYearPlan,
  removePublishedItem,
  lastContentId
} = require('../content/published-items');
const {
  cloudinary,
  cloudinaryConfigured,
  cloudinaryCredentials,
  isOwnCloudinaryImageUrl,
  readCloudinaryAsset,
  cloudinaryFolders,
  verifyEventReportPhoto
} = require('../platform/images');
const { toApiRecord } = require('../platform/live-database');
const { getMailTransport, emailGreeting, emailTemplates } = require('../platform/mail');
const { dispatchPublishedContentNotifications, pushNotice } = require('../platform/notifications');
const { isSameOriginRequest } = require('../platform/request');
const { site } = require('../platform/site-state');

const { verifySpeakerRequestAttachments, uploadSpeakerCv } = require('../speakers/speaker-attachments').createSpeakerAttachments({
  cloudinary,
  SpeakerCvUpload
});
async function workflowActor(req, res) {
  // An administrator acting as a club role sees that club's requests only, exactly as the club does.
  const acting = await getClubAccountFromRequest(req, res);
  const actingClub = acting?.adminActing && require('../admin/admin-acting').CLUB_ROLES.includes(acting.role);
  const admin = actingClub ? null : await adminIdentityFromRequest(req, res);
  if (admin) return { admin: true, email: admin.email, assignments: [{ role: 'admin' }] };
  const account = acting;
  if (account) {
    const assignments = require('../staff/staff-google-auth').staffRoleAssignments(account);
    if (account.role.startsWith('custom_'))
      return {
        email: account.email.toLowerCase(),
        role: account.role,
        assignments: assignments.filter(item => item.role === account.role),
        customRoles: (account.customRoles || []).filter(role => role.key === account.role),
        admin: false
      };
    return {
      email: account.email.toLowerCase(),
      role: account.role,
      assignments,
      customRoles: account.customRoles || [],
      admin: assignments.some(item => item.role === 'software_development')
    };
  }
  const student = await getStudentAccountFromRequest(req, res, false);
  return student ? { email: student.email.toLowerCase(), role: 'student', assignments: [] } : null;
}
async function announcePublishedContent(record) {
  if (!record.type || record.status !== 'published') return;
  const activeClub = await Club.findOne({ id: record.clubId, archivedAt: null }).select('id').lean();
  // An event that waited for a report past its own day appears without announcing it as something new to attend.
  if (record.type === 'event' && /^\d{4}-\d{2}-\d{2}/.test(record.date || '') && record.date.slice(0, 10) < cairoDay()) return;
  if (activeClub)
    await dispatchPublishedContentNotifications({
      source: 'club',
      contentId: record.id,
      revision: record.publishedAt?.getTime() || Date.now(),
      type: record.type,
      title: record.title
    });
}
const dynamicWorkflowEngine = require('./workflow-engine').createWorkflowEngine({
  database: persistence,
  ContentRequest,
  SpeakerRequest,
  ClubAccount,
  AuditLog,
  adminEmail: getConfiguredAdminEmail,
  customRoles: require('../staff/custom-staff-role-model').CustomStaffRole,
  transport: getMailTransport,
  greetingFor: emailGreeting,
  emailTemplate: emailTemplates.get,
  afterCommit: announcePublishedContent,
  push: pushNotice,
  owesEventReport: async clubId => (await postEventReports.blockStatus(Number(clubId))).blocked,
  publish: async (record, session) => {
    if (record.type === 'entry_permit') return;
    if (missingRequiredPublicContentImage(record.type, record))
      throw new (require('./workflow-policy').WorkflowError)(422, 'Add the required image before final approval.');
    await require('./workflow-content-publisher').publishApprovedContent(record, session, {
      Club,
      contentClubField,
      clubFieldFor,
      buildPublishedItem,
      publishYearPlan
    });
  },
  // A deleted request also leaves the club's page. An approved year plan stays: the club removes it from its own calendar.
  unpublish: async (record, session) => {
    const club = clubFieldFor(record) && (await Club.findOne({ id: record.clubId }).session(session));
    if (!club) return;
    removePublishedItem(club, record);
    await club.save({ session });
  },
  // Speaker CVs are private files that only the request points to.
  afterRemove: async record => {
    if (!cloudinaryConfigured) return;
    const files = new Set([record.cvPublicId, ...(record.speakerAttachments || []).map(item => item.publicId)].filter(Boolean));
    await Promise.all([...files].map(id => cloudinary.uploader.destroy(id, { resource_type: 'raw', type: 'authenticated' })));
  },
  validatePatch: async (record, patch, actor, session) => {
    const { WorkflowError } = require('./workflow-policy');
    if (patch.publishAt !== undefined) {
      const publishAt = contentPublishAt(record.type, patch.publishAt);
      if (publishAt.error) throw new WorkflowError(422, publishAt.error);
      patch.publishAt = publishAt.value;
    }
    const savedMedia = [record.image, ...(Array.isArray(record.images) ? record.images : [])].filter(Boolean);
    if (patch.image !== undefined)
      patch.image = await validateFeedMedia(
        record.type,
        { image: patch.image },
        savedMedia.includes(patch.image) ? patch.image : record.image || '',
        { cloudinary, cloudName: cloudinaryCredentials?.cloud_name }
      );
    if (patch.images !== undefined)
      patch.images = await validateFeedMediaList(record.type, patch.images, savedMedia, {
        cloudinary,
        cloudName: cloudinaryCredentials?.cloud_name
      });
    if (patch.sponsorAttachment !== undefined && !validSponsorAttachment(patch.sponsorAttachment))
      throw new WorkflowError(422, 'Choose a valid supporting attachment.');
    if (
      patch.sponsorLogo !== undefined &&
      patch.sponsorLogo &&
      !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(patch.sponsorLogo) &&
      !isOwnCloudinaryImageUrl(patch.sponsorLogo)
    )
      throw new WorkflowError(422, 'Choose a valid company logo image.');
    const problem = record.type && correctionProblem(record, patch);
    if (problem) throw new WorkflowError(422, problem);
    if (!record.type) {
      const merged = { ...record, ...patch };
      if (record.requesterType === 'club') {
        const result = validateSpeakerPayload(merged);
        if (result.error) throw new WorkflowError(422, result.error);
      } else {
        const result = validatePublicSpeakerInvitePayload({ ...merged, fullName: merged.speakerName, email: merged.speakerEmail });
        if (result.error) throw new WorkflowError(422, result.error);
      }
      if (patch.speakerAttachments) {
        const upload = await verifySpeakerRequestAttachments(
          { attachmentUploads: patch.speakerAttachments },
          { type: 'club', email: actor.email, id: `club:${record.clubId}:${actor.email}`, clubId: record.clubId },
          session
        );
        if (upload.error) throw new WorkflowError(422, upload.error);
        patch.speakerAttachments = upload.attachments;
        // CV aliases are internal derivatives, never arbitrary client properties.
        patch.cvPublicId = upload.attachments[0]?.publicId || '';
        patch.cvFormat = upload.attachments[0]?.format || 'pdf';
        patch.cvName = upload.attachments[0]?.name || '';
      }
    }
  }
});
const universityPublishingDeps = {
  UniversityContent,
  EventRegistration,
  databaseReady: () => site.dbReady,
  sameOrigin: isSameOriginRequest,
  cleanText,
  parseInteraction,
  readCloudinaryAsset,
  cloudinary,
  cloudinaryFolders,
  cloudinaryConfigured,
  dispatchPublishedContentNotifications,
  toApiRecord,
  requireMiuEventsDashboard,
  actorEmail: req => req.clubAccount?.email || getConfiguredAdminEmail() || 'MIU Admin'
};
const postEventReports = require('../reports/post-event-reports').createPostEventReports({
  Club,
  AttendanceActivityClosure,
  AttendanceRecord,
  EventRegistration,
  getAccount: getClubAccountFromRequest,
  isAdminSessionValid,
  getStudentAccount: getStudentAccountFromRequest,
  requireStudentAuth,
  sameOrigin: isSameOriginRequest,
  databaseReady: () => site.dbReady,
  verifyPhoto: verifyEventReportPhoto,
  verifyVideo: video =>
    validateFeedMedia('feed', { image: video?.url, videoPublicId: video?.publicId }, '', {
      cloudinary,
      cloudName: cloudinaryCredentials?.cloud_name
    }),
  transaction: async work => {
    const session = await persistence.startSession();
    try {
      let result;
      await session.withTransaction(async () => {
        result = await work(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  },
  // The report was reviewed together with its post, so the post goes live with the final approval.
  publishPost: async (post, club, session) => {
    const id = (await lastContentId(session)) + 1;
    const [image, ...images] = post.media.map(item => item.url);
    const [record] = await ContentRequest.create(
      [
        {
          id,
          clubId: club.id,
          clubName: club.name,
          type: 'feed',
          title: post.title,
          description: post.text,
          date: post.date,
          image,
          images,
          status: 'published',
          publishedAt: new Date(),
          clubNotice: 'Posted from your approved event report.'
        }
      ],
      { session }
    );
    const saved = record.toObject();
    await require('./workflow-content-publisher').publishApprovedContent(saved, session, {
      Club,
      contentClubField,
      clubFieldFor,
      buildPublishedItem,
      publishYearPlan
    });
    return saved;
  },
  afterFinalApproval: async post => {
    if (post) await announcePublishedContent(post);
    await dynamicWorkflowEngine.publishDue();
  }
});

function registerPostEventReports(app) {
  app.use('/api/post-event-reports', postEventReports.router);
  postEventReports.registerPublicRoutes(app);
}

module.exports = {
  dynamicWorkflowEngine,
  universityPublishingDeps,
  workflowActor,
  uploadSpeakerCv,
  verifySpeakerRequestAttachments,
  postEventReports,
  registerPostEventReports
};
