const express = require('express');
require('./services/platform/async-route-errors');
const compression = require('compression');
const { registerPublicClubMedia } = require('./services/clubs/public-club-media');
const cors = require('cors');
const httpSecurity = require('./services/security/http-security');
const { sendPage, servePages } = require('./services/platform/react-pages');
const persistence = require('./database');
const crypto = require('crypto');
const path = require('path');
const { validateFeedMediaList } = require('./services/content/feed-video');
const { createAskAiRouter } = require('./services/platform/ask-ai');
const { getVisitorIpAddress } = require('./services/security/visitor-network');
const { registerFeedbackRoutes } = require('./services/content/student-feedback');
const { claimOneSignalDispatch, sendOneSignalPush } = require('./services/platform/onesignal');
const { cleanText } = require('./services/platform/helpers');
const {
  Club,
  SupervisorReview,
  Application,
  SiteSetting,
  UniversityContent,
  SiteVisitor,
  SiteNetwork,
  SiteVisitorPresence,
  ClubAccount,
  ContentRequest,
  SpeakerRequest,
  SpeakerCvUpload,
  SpeakerInvite,
  EventRegistration,
  AttendanceSession,
  AttendanceActivityClosure,
  AttendanceAssignment,
  AttendanceRecord,
  StudentAccount,
  StudentInterest,
  LoginAttempt,
  PasswordRecoveryRateLimit,
  NotificationDispatch,
  AdminAuthState,
  AuditLog
} = require('./database/app-models');
const { CV_UPLOAD_TTL_MS, requesterKey, validateSpeakerCvAsset, decodeSpeakerCvData } = require('./services/speakers/speaker-requests');
const headPermissions = require('./services/clubs/head-permissions');
const { clubExternalId } = require('./services/workflow/content-request-notifications');
const { Graduate } = require('./services/graduates/graduate-models');
const committeeHeads = require('./services/clubs/committee-heads');
const { isContentType } = require('./services/content/request-fields');
const collaboration = require('./services/content/collaboration');
// Pictures that moved to Cloudinary: saved events, posts and requests still name the old address.
const { LEGACY_IMAGES } = require('./services/platform/legacy-images');
require('dotenv').config(); // before the modules below, which read the settings when they load

const { requireAdmin, isAdminSessionValid, requireMiuEventsDashboard } = require('./services/accounts/admin-guards');
const { getConfiguredAdminEmail, emailMatches } = require('./services/accounts/admin-session');
const { registerAdminSignIn } = require('./services/accounts/admin-sign-in-routes');
const { getClubAccountFromRequest, requireClubAuth } = require('./services/accounts/club-session');
const { signedInAs, registerClubSession } = require('./services/accounts/club-session-routes');
const { registerGoogleSignIn } = require('./services/accounts/google-sign-in-routes');
const { registerPasswordSignIn } = require('./services/accounts/password-sign-in-routes');
const { syncStudentToClubs, hydrateStudentProfile } = require('./services/accounts/profile-sync');
const { registerSiteSession } = require('./services/accounts/site-session-routes');
const { registerStudentAccount } = require('./services/accounts/student-account-routes');
const { getStudentAccountFromRequest, requireStudentAuth, recordClosedStaffAccount } = require('./services/accounts/student-session');
const { registerAdminApplications } = require('./services/admin/admin-application-routes');
const { registerAdminClubPeople } = require('./services/admin/admin-club-people-routes');
const { registerAdminClubs } = require('./services/admin/admin-club-routes');
const { adminIdentityFromRequest } = require('./services/admin/admin-identity');
const { registerSiteSettings } = require('./services/admin/site-settings-routes');
const { registerSiteVisitors } = require('./services/admin/site-visitors');
const {
  reverseAttendanceService,
  isActivityScheduledToday,
  isAttendanceActivityManuallyEnded,
  isAttendanceActivityEnded,
  attendanceClosureMapFor,
  attendanceActivityKey
} = require('./services/attendance/attendance-access');
const { registerAttendanceAssignments } = require('./services/attendance/attendance-assignment-routes');
const { bindUsherDevice, attendanceDeviceHashes } = require('./services/attendance/attendance-device');
const { registerAttendanceRecords } = require('./services/attendance/attendance-record-routes');
const { registerAttendanceReviews } = require('./services/attendance/attendance-review-routes');
const { registerAttendanceSessions } = require('./services/attendance/attendance-session-routes');
const { requireAttendanceTaskAuth, registerMiuAttendanceTask } = require('./services/attendance/miu-attendance-task-routes');
const { findStudentClubMemberships, registerApplications } = require('./services/clubs/application-routes');
const { isClubOwner, recordedRole, requireClubPermission, requireMemberEditor, contentTypesFor } = require('./services/clubs/club-access');
const { refreshCachedClubAccounts } = require('./services/clubs/club-committee-list');
const { buildClubMemberListing } = require('./services/clubs/club-member-list');
const { registerClubMembers } = require('./services/clubs/club-member-routes');
const { toPublicClubRecord, withLoadedClub, makeClub, DEFAULT_REQUIREMENTS } = require('./services/clubs/club-records');
const { registerClubRoles } = require('./services/clubs/club-role-routes');
const { removeMemberAccess, saveLeader, saveHeadBadge, syncBadgesWithRoles } = require('./services/clubs/club-roles');
const { registerClubStatus } = require('./services/clubs/club-status-routes');
const { registerCommitteeAvailability } = require('./services/clubs/committee-availability-routes');
const { getInterviewFormScope, getInterviewFormSections } = require('./services/clubs/interview-forms');
const { registerMyForms } = require('./services/clubs/my-forms');
const { registerYearPlans } = require('./services/clubs/year-plan-routes');
const { registerClubContent } = require('./services/content/club-content-routes');
const { clubFieldFor, removePublishedItem, appendWorkflowEvent, contentNotice } = require('./services/content/published-items');
const { registerUniversityRegistrations } = require('./services/content/university-registration-routes');
const { registerAppVersion } = require('./services/platform/app-version-routes');
const { sendHttpErrorPage, registerErrorPages } = require('./services/platform/error-pages');
const {
  cloudinaryConfigured,
  cloudinary,
  readCloudinaryAsset,
  cloudinaryFolders,
  cloudinaryCredentials
} = require('./services/platform/images');
const {
  requireLiveDatabase,
  ensureReady,
  databaseErrorReason,
  inTransaction,
  connectDatabase
} = require('./services/platform/live-database');
const { emailTemplates, getMailTransport } = require('./services/platform/mail');
const { registerNotificationRoutes } = require('./services/platform/notification-routes');
const { notifySpeakerWorkflow, pushNotice, notifyContentRequest, notifyAttendanceWorkflow } = require('./services/platform/notifications');
const { registerPageRedirects } = require('./services/platform/page-redirects');
const { viewCounts, registerPublicReads } = require('./services/platform/public-reads');
const { isSameOriginRequest } = require('./services/platform/request');
const { site, sessionSecret, writePrivateClubAccountsFile } = require('./services/platform/site-state');
const { registerUploads } = require('./services/platform/upload-routes');
const { customStaffRoleService, customDashboardActor, selectCustomDashboardForRequest } = require('./services/staff/custom-dashboards');
const { registerPageGuards } = require('./services/staff/page-guards');
const { registerScheduledPosts } = require('./services/workflow/background-jobs');
const { registerCommitteeRequests } = require('./services/workflow/committee-request-routes');
const {
  workflowActor,
  dynamicWorkflowEngine,
  uploadSpeakerCv,
  verifySpeakerRequestAttachments,
  universityPublishingDeps,
  registerPostEventReports
} = require('./services/workflow/site-workflow');

const app = express();
const PORT = process.env.PORT || 1111;
app.use((req, res, next) => {
  site.lastHttpActivityAt = Date.now();
  next();
});
registerScheduledPosts(app);
app.use(compression({ threshold: 1024, level: 4 }));
app.disable('x-powered-by');
const trustProxy = httpSecurity.trustProxySetting();
if (trustProxy !== false) app.set('trust proxy', trustProxy);
app.use(httpSecurity.securityHeaders);
app.use(httpSecurity.stageIndexing());
app.use(cors(httpSecurity.sameOriginCors));
app.use('/api', httpSecurity.protectMutations);
// JSON bodies are capped at 1 MB; only routes that accept base64 files or images allow 15 MB
// (enough for an image whose decoded size is capped at 10 MiB). See services/security/json-body-limits.js.
app.use(require('./services/security/json-body-limits').jsonBodyLimits());
// Public lists cached in memory are refreshed after any successful change request.
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && !/\/view$|visitor|presence|ping/.test(req.path))
    res.on('finish', () => {
      if (res.statusCode < 400) globalThis.miuDataVersion = (globalThis.miuDataVersion || 0) + 1;
    });
  next();
});
// Inside one GET request the same question goes to the database once.
app.use((req, res, next) => (req.method === 'GET' ? require('./database/runtime').oneRequest(next) : next()));
// API responses are always revalidated against their source of truth. In
// particular, browsers and intermediary caches must not reuse old dashboards.
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});
app.use(express.urlencoded({ extended: true }));
app.use(
  '/api',
  require('./services/security/security-audit').auditMiddleware({
    model: AuditLog,
    ready: () => site.dbReady,
    ip: getVisitorIpAddress,
    adminEmail: getConfiguredAdminEmail,
    signedInAs,
    clubNames: async ids =>
      new Map(
        (
          await Club.find({ id: { $in: ids } })
            .select('id name')
            .lean()
        ).map(club => [Number(club.id), club.name])
      )
  })
);
app.use(
  '/api',
  require('./services/security/public-abuse-limits').publicAbuseLimits({
    model: PasswordRecoveryRateLimit,
    ready: () => site.dbReady,
    ip: getVisitorIpAddress,
    secret: () => sessionSecret
  })
);
registerAppVersion(app);
registerUploads(app);
registerSiteVisitors(app);
registerPageGuards(app);
const requireSpeakerManager = require('./services/speakers/speaker-manager-access').createSpeakerManagerGuard({
  getClubAccountFromRequest,
  getStudentAccountFromRequest,
  Club,
  requireLiveDatabase,
  deny(req, res, status, message) {
    if (req.path === '/speaker-request.html') return sendHttpErrorPage(res, status, 'Club Dashboard access required', message);
    return res.status(status).json({ message });
  }
});
app.get('/speaker-request.html', requireSpeakerManager, (req, res) => {
  res.redirect(303, '/club-dashboard#speakerRequestDashboardPanel');
});
require('./services/staff/custom-staff-role-routes').registerCustomStaffRoleRoutes(app, {
  sendHttpErrorPage,
  service: customStaffRoleService,
  actorFor: workflowActor,
  dashboardActorFor: customDashboardActor,
  selectDashboardForRequest: selectCustomDashboardForRequest,
  ready: ensureReady,
  sameOrigin: isSameOriginRequest,
  requireAdmin
});
require('./services/workflow/workflow-routes').registerWorkflowRoutes(app, {
  engine: dynamicWorkflowEngine,
  emailTemplates,
  actorFor: workflowActor,
  requireAdmin,
  ready: ensureReady,
  sameOrigin: isSameOriginRequest,
  attachmentUrl: async attachment => {
    if (!cloudinaryConfigured)
      throw new (require('./services/workflow/workflow-policy').WorkflowError)(503, 'Private attachment storage is unavailable.');
    return cloudinary.utils.private_download_url(attachment.publicId, attachment.format || 'pdf', {
      resource_type: 'raw',
      type: 'authenticated',
      expires_at: Math.floor(Date.now() / 1000) + 300,
      attachment: true
    });
  },
  uploadAttachment: async (record, actor, body) => {
    const { WorkflowError } = require('./services/workflow/workflow-policy');
    if (!cloudinaryConfigured) throw new WorkflowError(503, 'Private attachment storage is unavailable.');
    const decoded = decodeSpeakerCvData(body.fileData);
    if (decoded.error) throw new WorkflowError(422, decoded.error);
    const publicId = `miu-speaker-cvs/${crypto.randomUUID()}.${decoded.format}`;
    const asset = await uploadSpeakerCv(decoded.buffer, publicId);
    if (!validateSpeakerCvAsset(asset)) {
      await cloudinary.uploader.destroy(publicId, { resource_type: 'raw', type: 'authenticated' }).catch(() => {});
      throw new WorkflowError(422, 'Choose a supported document up to 5 MB.');
    }
    const uploadId = crypto.randomUUID();
    try {
      await SpeakerCvUpload.create({
        _id: uploadId,
        publicId,
        requesterKey: requesterKey({ type: 'club', id: `club:${record.clubId}:${actor.email}`, email: actor.email }, record.clubId),
        expiresAt: new Date(Date.now() + CV_UPLOAD_TTL_MS)
      });
    } catch (error) {
      await cloudinary.uploader.destroy(publicId, { resource_type: 'raw', type: 'authenticated' }).catch(() => {});
      throw error;
    }
    return { uploadId };
  }
});

require('./services/speakers/speaker-request-routes').registerSpeakerRequests(app, {
  requireClubAuth,
  requireSpeakerManager,
  requireLiveDatabase,
  isSameOriginRequest,
  getClubAccountFromRequest,
  Club,
  SpeakerRequest,
  SpeakerCvUpload,
  SpeakerInvite,
  persistence,
  cloudinary,
  cloudinaryConfigured,
  adminSecret: () => site.adminCredentials?.sessionSecret,
  // These two are set further down in this file, so they are read when a request arrives.
  mayInviteSpeakers: account => isClubOwner(account) || headPermissions.headCan(account, 'speakers'),
  recordedRole: role => recordedRole(role),
  verifySpeakerRequestAttachments,
  uploadSpeakerCv,
  workflowEngine: dynamicWorkflowEngine,
  notifySpeakerWorkflow
});

app.use(
  '/api/ask-ai',
  createAskAiRouter({
    getPublicClubs: async () => {
      if (!site.dbReady || persistence.connection.readyState !== 1) {
        throw new Error('Live club data is unavailable.');
      }
      const records = await Club.find({ archivedAt: null })
        .select(
          'id sortOrder name committee category tagline description requirements applicationIntro status committeeAvailability events posts'
        )
        .sort({ sortOrder: 1, id: 1 })
        .lean();
      return records.map(toPublicClubRecord);
    }
  })
);

registerPublicClubMedia(app, {
  Club,
  requireLiveDatabase,
  readMedia: require('./database/club-images-query').readPublicClubMedia,
  ensureDatabaseReady: ensureReady
});
require('./services/content/public-content-pagination').registerPublicContentPagination(app, {
  Club,
  UniversityContent,
  ensureReady,
  requireLiveDatabase,
  getMemberClubIds: async (req, res) => {
    const account = await getStudentAccountFromRequest(req, res);
    if (!account) return null;
    return (await findStudentClubMemberships(account)).map(({ club }) => club.id);
  },
  errorReason: databaseErrorReason,
  readPage: require('./database/public-content-query').readPublicContentPage
});
require('./services/content/feed-interactions').registerFeedInteractions(app, {
  Club,
  ensureReady,
  requireLiveDatabase,
  getStudentAccount: getStudentAccountFromRequest,
  sameOrigin: isSameOriginRequest,
  isAdminSessionValid,
  getStaffAccount: getClubAccountFromRequest,
  StudentAccount,
  AccountPhoto: require('./services/accounts/account-photo').AccountPhoto
});
require('./services/content/club-stories').registerClubStories(app, {
  Club,
  SiteSetting,
  ensureReady,
  requireLiveDatabase,
  getStudentAccount: getStudentAccountFromRequest,
  sameOrigin: isSameOriginRequest,
  model: require('./services/content/feed-interactions').FeedInteraction
});
require('./services/content/saved-content').registerSavedContent(app, {
  Club,
  UniversityContent,
  ensureReady,
  requireLiveDatabase,
  sameOrigin: isSameOriginRequest,
  getEmail: async (req, res) => {
    const student = await getStudentAccountFromRequest(req, res, false);
    if (student) return student.email;
    const staff = await getClubAccountFromRequest(req, res);
    if (staff) return staff.email;
    return (await isAdminSessionValid(req, res)) ? getConfiguredAdminEmail() : '';
  }
});
require('./services/platform/public-data-stream').registerPublicDataStream(app, {
  database: persistence,
  ready: () => site.dbReady,
  collections: {
    [Club.collection.name]: ['clubs'],
    [Application.collection.name]: ['clubs'],
    [UniversityContent.collection.name]: ['universityContent'],
    [require('./services/content/student-feedback').StudentFeedback.collection.name]: ['clubs', 'universityContent']
  }
});

// The public club list is the same for everyone: requests in the same 10 seconds share one database read
// (Vercel's edge already caches it for 20 seconds; this keeps the local server fast under load too).
// Any successful change request bumps globalThis.miuDataVersion, so edits show at once.
// Embedded base64 media is always replaced by /api/public-club-media links, so the
// list stays small; `?media=links` is still accepted for existing callers.
app.use(
  ['/api/clubs/:id', '/api/admin/clubs/:id'],
  withLoadedClub(req => req.params.id)
);
app.use(
  '/api/admin/club-heads',
  withLoadedClub(req => req.body?.clubId || req.query.clubId)
);
// An application or request id that is not a whole number is a wrong address (404), not a database failure (503).
const requireNumericId =
  (message, isRouteName = () => false) =>
  (req, res, next) =>
    isRouteName(req.params.id) || Number.isSafeInteger(Number(req.params.id)) ? next() : res.status(404).json({ message });
app.use(
  ['/api/my-forms/:id', '/api/applications/:id', '/api/admin/applications/:id'],
  requireNumericId('This form could not be found.', id => id === 'access')
);
app.use(
  '/api/club/content/:id',
  requireNumericId('Content not found.', id => isContentType(id))
);
app.use(['/api/committee/status/:id', '/api/committee/requests/:id'], requireNumericId('Request not found.'));
registerPublicReads(app);

require('./services/content/university-content').registerPublicUniversityContentDetail(app, {
  UniversityContent,
  ensureReady,
  requireLiveDatabase
});
registerSiteSession(app);

require('./services/accounts/account-photo').registerAccountPhotoRoutes(app, {
  notifyLater: async (req, email) => {
    if (!process.env.ONESIGNAL_APP_ID || !process.env.ONESIGNAL_REST_API_KEY || !process.env.ONESIGNAL_SITE_URL) return;
    const student = await getStudentAccountFromRequest(req);
    const staff = student ? null : await getClubAccountFromRequest(req);
    const externalId = student
      ? String(student._id)
      : staff
        ? clubExternalId(staff)
        : `admin-account:${crypto.createHash('sha256').update(email).digest('hex')}`;
    const eventKey = `account-photo-reminder:${crypto.createHash('sha256').update(email).digest('hex')}`;
    const url = new URL('/?myForms=1&addPhoto=1', process.env.ONESIGNAL_SITE_URL).toString();
    if (!(await claimOneSignalDispatch(eventKey, key => NotificationDispatch.create({ eventKey: key, status: 'sending' })))) return;
    try {
      const result = await sendOneSignalPush({
        appId: process.env.ONESIGNAL_APP_ID,
        apiKey: process.env.ONESIGNAL_REST_API_KEY,
        externalIds: [externalId],
        title: 'Add your profile photo',
        message: 'Add it from the account menu.',
        url
      });
      await NotificationDispatch.updateOne(
        { eventKey },
        { $set: { status: result.messageId ? 'sent' : 'no_recipient', providerMessageId: result.messageId } }
      );
    } catch (error) {
      await NotificationDispatch.updateOne({ eventKey }, { $set: { status: 'failed', errorCode: 'PUSH_FAILED' } });
      console.error('Account photo reminder failed:', error.name);
    }
  },
  databaseReady: () => site.dbReady,
  sameOrigin: isSameOriginRequest,
  validatePhoto: (url, publicId) => readCloudinaryAsset(url, publicId, cloudinaryFolders.applicant),
  getEmail: async (req, res) => {
    const student = await getStudentAccountFromRequest(req, res);
    if (student) return student.email;
    const staff = await getClubAccountFromRequest(req, res);
    if (staff) return staff.email;
    return (await isAdminSessionValid(req, res)) ? getConfiguredAdminEmail() : '';
  }
});
registerNotificationRoutes(app);
registerClubSession(app);
registerClubStatus(app);

require('./services/accounts/missing-details').registerMissingDetails(app, {
  Club,
  Application,
  StudentAccount,
  AccountPhoto: require('./services/accounts/account-photo').AccountPhoto,
  persistence,
  getStaff: getClubAccountFromRequest,
  getStudent: (req, res) => getStudentAccountFromRequest(req, res, false),
  ready: () => site.dbReady,
  sameOrigin: isSameOriginRequest,
  afterSave: syncStudentToClubs
});

require('./services/content/student-event-registration').registerStudentEvents(app, {
  Club,
  Application,
  EventRegistration,
  StudentInterest,
  persistence,
  requireStudentAuth,
  sameOrigin: isSameOriginRequest,
  databaseReady: () => site.dbReady,
  hydrateStudent: hydrateStudentProfile
});
require('./services/clubs/interview-slots').registerInterviewSlotRoutes(app, {
  Club,
  Application,
  requireClubAuth,
  requireLiveDatabase,
  sameOrigin: isSameOriginRequest
});
require('./services/attendance/qr-attendance-routes').registerReverseAttendance(app, {
  service: reverseAttendanceService,
  requireStudentAuth,
  Club,
  UniversityContent,
  EventRegistration,
  AttendanceRecord,
  AttendanceActivityClosure,
  CirclePass: require('./services/attendance/circle-pass-model').CirclePass,
  ready: () => site.dbReady,
  sameOrigin: isSameOriginRequest,
  // The administrator takes attendance for every event, whichever dashboard is open.
  actorFor: async (req, res) => {
    const admin = await adminIdentityFromRequest(req, res);
    if (admin) return { admin: true, role: 'admin', email: admin.email || getConfiguredAdminEmail() };
    const staff = await getClubAccountFromRequest(req, res);
    if (staff) return staff;
    return getStudentAccountFromRequest(req, res);
  }
});
registerUniversityRegistrations(app);
registerAttendanceSessions(app);
registerMiuAttendanceTask(app);

// Assigned MIU ushers record their own attendance with the handler in services/attendance/attendance-participation.js
// (accepted task, bound device, event day, once).
require('./services/attendance/attendance-participation').registerUsherSelfCheckin(app, {
  requireAttendanceTaskAuth,
  requireLiveDatabase,
  sameOrigin: isSameOriginRequest,
  AttendanceSession,
  AttendanceRecord,
  StudentAccount,
  UniversityContent,
  Club,
  Application,
  AttendanceActivityClosure,
  isActivityScheduledToday,
  isAttendanceActivityManuallyEnded,
  bindUsherDevice,
  attendanceDeviceHashes,
  cleanText
});
registerAttendanceRecords(app);
registerCommitteeAvailability(app);
registerAttendanceAssignments(app);
registerYearPlans(app);
registerClubRoles(app);
registerClubMembers(app);
const sendClubMembersWorkbook = require('./services/clubs/club-members-workbook').registerClubMembersExport(app, {
  requireClubAuth,
  requireClubPresident: requireClubPermission('members'),
  requireLiveDatabase,
  Club,
  Application,
  Graduate,
  buildClubMemberListing
});
const removeClubMember = require('./services/clubs/club-member-removal').registerClubMemberRemoval(app, {
  requireClubAuth,
  requireClubPresident: requireMemberEditor,
  requireLiveDatabase,
  persistence,
  Club,
  Application,
  clubs: site.clubs,
  applications: site.applications,
  removeAccess: removeMemberAccess,
  afterRemoval: email => refreshCachedClubAccounts([email])
});

require('./services/clubs/club-questions').registerClubQuestions(app, {
  Club,
  ClubAccount,
  requireClubAuth,
  requireLiveDatabase,
  getInterviewFormScope,
  getInterviewFormSections,
  clubs: site.clubs
});
registerAttendanceReviews(app);
collaboration.registerCollaboration(app, { requireClubAuth, contentTypesFor, Club, ContentRequest, clubFieldFor });
registerClubContent(app);
registerCommitteeRequests(app);
registerGoogleSignIn(app);
registerStudentAccount(app);
registerPasswordSignIn(app);
registerAdminSignIn(app);

registerFeedbackRoutes(app, {
  Club,
  UniversityContent,
  requireStudentAuth,
  isAdminSessionValid,
  getClubAccountFromRequest,
  requireLiveDatabase
});
require('./services/clubs/quiz-analytics').registerQuizAnalytics(app, {
  requireAdmin,
  requireLiveDatabase,
  // From the database: this process's own list misses a club added through another server.
  getClubs: () => Club.find({}).select('id name category tagline description status archivedAt').lean(),
  getAccountEmail: async (req, res) => {
    const student = await getStudentAccountFromRequest(req, res, false);
    if (student) return student.email;
    const staff = await getClubAccountFromRequest(req, res);
    if (staff) return staff.email;
    return (await isAdminSessionValid(req, res)) ? getConfiguredAdminEmail() : '';
  }
});
app.use('/api/admin', requireAdmin);
// A Vice President badge in a members sheet gives the dashboard too, like the same badge in the members list.
const importVicePresidents = {
  emails: async clubId =>
    new Set((await committeeHeads.listLeaders(ClubAccount, clubId, 'vice_president')).map(person => person.email.toLowerCase())),
  add: (clubId, email, badge) => saveLeader({ clubId, email, add: true, badge })
};
// So does a Head or Co-Head badge.
const importHeads = {
  committees: async clubId =>
    new Map((await committeeHeads.listHeads(ClubAccount, clubId)).map(head => [head.email.toLowerCase(), head.committee])),
  save: (clubId, email, badge, mode) => saveHeadBadge({ clubId, mode, email, ...badge })
};
require('./services/admin/admin-member-import').registerAdminMemberImport(app, {
  Club,
  Application,
  Graduate,
  StudentAccount,
  requireLiveDatabase,
  isSameOriginRequest,
  vicePresidents: importVicePresidents,
  heads: importHeads
});
require('./services/admin/admin-member-import').registerClubMemberImport(app, {
  Club,
  Application,
  Graduate,
  StudentAccount,
  requireClubAuth,
  requireClubOwner: requireClubPermission('members'),
  requireLiveDatabase,
  isSameOriginRequest,
  vicePresidents: importVicePresidents,
  heads: importHeads
});
require('./services/clubs/drive-logo').registerDriveLogoImport(app, {
  cloudinary,
  cloudinaryConfigured: () => cloudinaryConfigured,
  folder: cloudinaryFolders.club,
  isSameOriginRequest
});
registerSiteSettings(app);
require('./services/security/security-center').registerSecurityCenter(app, { requireAdmin, AuditLog });
require('./services/staff/staff-account-admin').registerStaffAccountAdmin(app, {
  ClubAccount,
  Club,
  Graduate,
  databaseReady: () => site.dbReady,
  sameOrigin: isSameOriginRequest,
  syncBadges: syncBadgesWithRoles,
  refreshAccount(account) {
    const index = site.clubAccounts.findIndex(item => item.email === account.email);
    if (index < 0) site.clubAccounts.push(account);
    else site.clubAccounts[index] = account;
    writePrivateClubAccountsFile();
  },
  removeAccount(account) {
    site.clubAccounts = site.clubAccounts.filter(item => item.email !== account.email);
    writePrivateClubAccountsFile();
  }
});
require('./services/staff/supervisor-admin').registerSupervisorAdmin(app, {
  ClubAccount,
  StudentAccount,
  Club,
  databaseReady: () => site.dbReady,
  sameOrigin: isSameOriginRequest,
  isAdminEmail: emailMatches,
  removeAccount(email) {
    site.clubAccounts = site.clubAccounts.filter(account => account.email !== email);
    writePrivateClubAccountsFile();
  },
  refreshAccount(account) {
    const index = site.clubAccounts.findIndex(item => item.email === account.email);
    if (index < 0) site.clubAccounts.push(account);
    else site.clubAccounts[index] = account;
    writePrivateClubAccountsFile();
  }
});
require('./services/content/miu-event-admin').registerMiuEventAdmin(app, universityPublishingDeps);
// Stories: clubs share already-published content; MIU Events posts MIU Hub stories (after the /api/miu-events guard above).
require('./services/content/story-sharing').registerStorySharing(app, {
  Club,
  SiteSetting,
  UniversityContent,
  requireClubAuth,
  getShareAccount: getClubAccountFromRequest,
  sameOrigin: isSameOriginRequest,
  clubDatabaseReady: () => site.dbReady,
  validateMedia: list => validateFeedMediaList('feed', list, [], { cloudinary, cloudName: cloudinaryCredentials?.cloud_name })
});
require('./services/reports/report-downloads').registerReportDownloads(app, {
  Club,
  UniversityContent,
  ContentRequest,
  AttendanceRecord,
  AttendanceSession,
  AttendanceActivityClosure,
  EventRegistration,
  StudentAccount,
  Application,
  databaseReady: () => site.dbReady,
  getAccount: async (req, res) => {
    const account = await getClubAccountFromRequest(req, res);
    if (account) return account.role === 'software_development' ? { role: 'admin' } : account;
    return (await isAdminSessionValid(req, res)) ? { role: 'admin' } : null;
  }
});
require('./services/graduates/graduate-routes').registerGraduates(app, {
  Club,
  ClubAccount,
  Application,
  StudentAccount,
  AttendanceRecord,
  AttendanceAssignment,
  AttendanceActivityClosure,
  UniversityContent,
  AuditLog,
  isActivityEnded: isAttendanceActivityEnded,
  databaseReady: () => site.dbReady,
  sameOrigin: isSameOriginRequest,
  getAccount: getClubAccountFromRequest,
  isAdmin: isAdminSessionValid,
  inTransaction,
  recordClosedStaffAccount,
  // The site's SMTP email (SMTP_*, EMAIL_FROM), read on every send; null when it is not set up.
  emailSender() {
    const transporter = getMailTransport();
    return transporter && (mail => transporter.sendMail({ from: process.env.EMAIL_FROM, ...mail }));
  },
  async afterGraduation(email, ended, closed) {
    const { refreshCachedMembership } = require('./services/clubs/club-member-removal');
    for (const { club, removed } of ended) refreshCachedMembership({ clubs: site.clubs, applications: site.applications }, club, removed);
    for (const application of site.applications)
      if (closed.includes(application.id)) {
        application.status = 'removed';
        delete application.studentClubKey;
      }
    await refreshCachedClubAccounts([email]);
  },
  async afterUndo(email, restoredClubs, restoredApplications) {
    const { refreshCachedMembership } = require('./services/clubs/club-member-removal');
    for (const club of restoredClubs) refreshCachedMembership({ clubs: site.clubs, applications: site.applications }, club, []);
    for (const { id, ...change } of restoredApplications)
      Object.assign(site.applications.find(application => application.id === id) || {}, change);
    await refreshCachedClubAccounts([email]);
  }
});
require('./services/platform/chats').registerChats(app, {
  StudentAccount,
  ClubAccount,
  Club,
  AccountPhoto: require('./services/accounts/account-photo').AccountPhoto,
  requireStudentAuth,
  requireAdmin,
  getStudent: getStudentAccountFromRequest,
  getAccount: getClubAccountFromRequest,
  isActing: req => Boolean(req.adminActing),
  customRoles: require('./services/staff/custom-staff-role-model').CustomStaffRole,
  sameOrigin: isSameOriginRequest,
  databaseReady: () => site.dbReady,
  push: pushNotice,
  adminEmail: getConfiguredAdminEmail,
  clubsOf: async person =>
    (await findStudentClubMemberships(person)).map(({ club, member }) => [club.name, member.position || member.committee || 'Member'])
});
require('./services/reports/event-reports').registerEventReports(app, {
  getAccount: getClubAccountFromRequest,
  databaseReady: () => site.dbReady,
  Club,
  EventRegistration,
  AttendanceRecord,
  sameOrigin: isSameOriginRequest
});
registerPostEventReports(app);
require('./services/staff/supervisor-dashboard').registerSupervisorDashboard(app, {
  getAccount: getClubAccountFromRequest,
  databaseReady: () => site.dbReady,
  Club,
  UniversityContent,
  ContentRequest,
  SpeakerRequest,
  AttendanceRecord,
  AttendanceSession,
  AttendanceActivityClosure,
  EventRegistration,
  Review: SupervisorReview,
  sameOrigin: isSameOriginRequest,
  publicSpeakerRequest: require('./services/speakers/speaker-request-routes').publicSpeakerRequest,
  notifyContent: notifyContentRequest,
  notifySpeaker: notifySpeakerWorkflow,
  notifyAttendance: notifyAttendanceWorkflow,
  workflowEngine: dynamicWorkflowEngine,
  attendanceClosureMapFor,
  attendanceActivityKey,
  isAttendanceActivityEnded,
  clubMembers: {
    Application,
    buildClubMemberListing,
    saveLeader,
    sendWorkbook: sendClubMembersWorkbook,
    remove: removeClubMember,
    leaders: (clubId, role) => committeeHeads.listLeaders(ClubAccount, clubId, role)
  }
});

require('./services/content/university-content-admin').registerUniversityContentAdmin(
  app,
  universityPublishingDeps,
  '/api/admin/university-content'
);
require('./services/admin/admin-published-content').registerAdminPublishedContent(app, {
  Club,
  ContentRequest,
  sameOrigin: isSameOriginRequest,
  ready: () => site.dbReady,
  adminEmail: getConfiguredAdminEmail,
  removePublishedItem,
  appendWorkflowEvent,
  contentNotice
});

require('./services/admin/admin-analytics').registerAdminAnalytics(app, {
  databaseReady: () => site.dbReady && persistence.connection.readyState === 1,
  requireLiveDatabase,
  getClubs: () => site.clubs,
  viewCounts,
  Club,
  Application,
  ContentRequest,
  AttendanceRecord,
  AttendanceSession,
  EventRegistration,
  ClubAccount,
  StudentAccount,
  StudentInterest,
  LoginAttempt,
  AuditLog,
  SiteSetting,
  AdminAuthState,
  SiteVisitor,
  SiteNetwork,
  SiteVisitorPresence
});
registerAdminClubPeople(app);
registerAdminClubs(app);

require('./services/clubs/club-import-routes').registerClubImport(app, {
  Club,
  ClubAccount,
  Application,
  ContentRequest,
  EventRegistration,
  AttendanceSession,
  AttendanceAssignment,
  AttendanceRecord,
  SpeakerRequest,
  SpeakerInvite,
  StudentInterest,
  AuditLog,
  Graduate,
  StudentAccount,
  persistence,
  requireLiveDatabase,
  isSameOriginRequest,
  cloudinary,
  cloudinaryConfigured,
  cloudinaryFolders,
  readCloudinaryAsset,
  cleanText,
  emailMatches,
  makeClub,
  DEFAULT_REQUIREMENTS,
  writePrivateClubAccountsFile,
  getClubs: () => site.clubs,
  getClubAccounts: () => site.clubAccounts,
  getSessionSecret: () => sessionSecret,
  adminEmail: () => site.adminAuthState?.email || getConfiguredAdminEmail() || 'admin'
});
registerAdminApplications(app);

require('./services/admin/admin-dashboard-pages').registerAdminDashboardPages(app, { root: __dirname, requireAdmin, Club });
require('./services/admin/admin-dashboard-live').registerAdminDashboardLive(app, {
  requireAdmin,
  sessionSecret,
  ready: () => site.dbReady && persistence.connection.readyState === 1
});

app.get('/dashboards/miu-events-dashboard.html', requireMiuEventsDashboard, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  sendPage(res, '/dashboards/miu-events-dashboard.html');
});
registerApplications(app);
registerMyForms(app);
registerPageRedirects(app);
// Pages are React (client/views), rendered by services/platform/react-pages.js; public/ holds assets only.
app.use(servePages);
app.get(Object.keys(LEGACY_IMAGES), (req, res, next) => {
  const moved = LEGACY_IMAGES[req.path.toLowerCase()];
  if (moved) res.redirect(301, moved);
  else next();
});
app.use(
  express.static(path.join(__dirname, 'public'), {
    setHeaders: require('./services/platform/static-assets').staticAssetHeaders
  })
);
registerErrorPages(app);

const startServer = async () => {
  await connectDatabase();
  const server = app.listen(PORT, () => {
    console.log(`Server running at http://localhost:${PORT}`);
  });

  server.on('error', async error => {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Use the existing site or stop its process before restarting.`);
    } else {
      console.error('Server failed to start:', error.name);
    }
    await persistence.disconnect().catch(() => {});
    process.exit(1);
  });

  // Containers stop the app with SIGTERM: finish open requests, close the SQL pool, exit.
  // Live-update streams never finish on their own, so give up after 10 seconds.
  const shutdown = signal => {
    console.log(`${signal} received, shutting down.`);
    setTimeout(() => process.exit(0), 10000).unref();
    server.close(async () => {
      await persistence.disconnect().catch(() => {});
      process.exit(0);
    });
    server.closeIdleConnections?.();
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
};

if (require.main === module) {
  startServer();
} else {
  ensureReady();
}

module.exports = app;
module.exports.ensureReady = ensureReady;
