const documents = require('./document');

const applicationFieldSchema = new documents.Schema(
  {
    committee: { type: String, default: '', maxlength: 100 },
    key: { type: String, required: true },
    label: { type: String, required: true, trim: true },
    type: { type: String, enum: ['text', 'textarea', 'select'], default: 'text' },
    required: { type: Boolean, default: false },
    options: { type: [String], default: [] }
  },
  { _id: false }
);

const clubMemberSchema = new documents.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, default: '', trim: true, lowercase: true, maxlength: 254 },
    universityId: { type: String, default: '', trim: true, maxlength: 40 },
    major: { type: String, default: '', trim: true, maxlength: 120 },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    motivation: { type: String, default: '', trim: true, maxlength: 2000 },
    interviewAnswers: { type: [documents.Schema.Types.Mixed], default: [] },
    interviewNotes: { type: String, default: '', trim: true, maxlength: 2000 },
    interviewRating: { type: Number, min: 0, max: 5, default: 0 },
    committee: { type: String, required: true, trim: true, maxlength: 100 },
    position: { type: String, required: true, trim: true, maxlength: 100 },
    // The committee that was taken away while they were in it (services/clubs/club-committees.js).
    unassignedFrom: { type: String, default: undefined, trim: true, maxlength: 100 },
    memberType: { type: String, enum: ['new', 'senior'], default: undefined } // old records only: nothing writes it
  },
  { _id: false, timestamps: true }
);

const committeeAvailabilitySchema = new documents.Schema(
  {
    committee: { type: String, required: true, trim: true, maxlength: 100 },
    status: { type: String, enum: ['open', 'full', 'closed'], default: 'open' },
    // Added by the president or vice president: it stays a committee while it has no head.
    created: { type: Boolean, default: undefined }
  },
  { _id: false }
);

const clubSchema = new documents.Schema(
  {
    registrationRevision: { type: Number, default: 0 },
    id: { type: Number, required: true, unique: true, index: true },
    sortOrder: { type: Number, required: true, default: 0, index: true },
    name: { type: String, required: true, trim: true },
    committee: { type: String, required: true, trim: true },
    category: { type: String, required: true, trim: true },
    tagline: { type: String, required: true, trim: true },
    image: { type: String, required: true },
    imagePublicId: { type: String, default: '' },
    imageFit: { type: String, enum: ['contain', 'cover'], default: 'contain' },
    status: { type: String, enum: ['open', 'opening-soon', 'full', 'closed'], default: 'open' },
    applicationCycleStartedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null, index: true },
    pinned: { type: Boolean, default: false },
    seats: { type: Number, min: 0, default: 0 },
    members: { type: Number, min: 0, default: 0 },
    memberRoster: { type: [clubMemberSchema], default: [] },
    removedMembers: { type: [documents.Schema.Types.Mixed], default: [] },
    committeeAvailability: { type: [committeeAvailabilitySchema], default: [] },
    applicants: { type: Number, min: 0, default: 0 },
    description: { type: String, required: true },
    requirements: { type: String, required: true },
    applicationIntro: { type: String, trim: true, default: '' },
    applicationFields: { type: [applicationFieldSchema], default: [] },
    interviewForms: { type: [documents.Schema.Types.Mixed], default: [] },
    // Interview times the president offers: { id, date, start, end, capacity, location } (services/clubs/interview-slots.js).
    interviewSlots: { type: [documents.Schema.Types.Mixed], default: [] },
    questionHistory: { type: [documents.Schema.Types.Mixed], default: [] },
    events: { type: [documents.Schema.Types.Mixed], default: [] },
    posts: { type: [documents.Schema.Types.Mixed], default: [] },
    stories: { type: [documents.Schema.Types.Mixed], default: undefined },
    sponsors: { type: [documents.Schema.Types.Mixed], default: [] },
    booths: { type: [documents.Schema.Types.Mixed], default: [] },
    // Yearly activity plan uploaded by the president as an Excel sheet.
    yearPlan: { type: [documents.Schema.Types.Mixed], default: [] },
    yearPlanUpdatedAt: { type: Date, default: null },
    // From the clubs Excel import, internal only (admin and roles): never sent in public club data.
    profile: { type: documents.Schema.Types.Mixed, default: {} },
    officers: { type: documents.Schema.Types.Mixed, default: {} }
  },
  { timestamps: true }
);

const applicationSchema = new documents.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    studentName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    // Set only when the application was submitted in an authenticated student session.
    // This is the trusted recipient key for transactional push notifications.
    studentAccountId: { type: documents.Schema.Types.ObjectId, ref: 'StudentAccount', default: null, index: true },
    // Sparse unique key makes duplicate submissions atomic across concurrent requests.
    studentClubKey: { type: String, default: undefined },
    universityId: { type: String, default: '' },
    major: { type: String, default: '' },
    phone: { type: String, default: '' },
    slot: { type: String, default: '' },
    // The booked interview slot id from the club's interviewSlots; `slot` keeps its readable label.
    // Mixed (stored inside the JSON record), so no SQL column or migration is needed; the value is a text id.
    interviewSlotId: { type: documents.Schema.Types.Mixed, default: '' },
    clubId: { type: Number, required: true, index: true },
    committee: { type: String, default: '' },
    // As in the roster. Mixed (stored inside the JSON record), so no SQL column or migration is needed.
    unassignedFrom: { type: documents.Schema.Types.Mixed, default: undefined },
    memberPosition: { type: String, default: 'Member', trim: true, maxlength: 100 },
    memberType: { type: String, enum: ['new', 'senior'], default: 'new' },
    motivation: { type: String, default: '' },
    notes: { type: String, default: '' },
    rating: { type: Number, min: 0, max: 5, default: 0 },
    interviewed: { type: Boolean, default: false },
    interviewEvaluations: { type: [documents.Schema.Types.Mixed], default: [] },
    status: { type: String, enum: ['pending', 'accepted', 'rejected', 'removed'], default: 'pending' },
    photo: { type: String, default: '' },
    photoPublicId: { type: String, default: '' },
    managementTokenHash: { type: String, default: '' },
    answerHistory: { type: [documents.Schema.Types.Mixed], default: [] },
    answers: { type: documents.Schema.Types.Mixed, default: () => [] }
  },
  { timestamps: true }
);
applicationSchema.index({ studentClubKey: 1 }, { unique: true, sparse: true });
applicationSchema.index({ status: 1, clubId: 1, email: 1 });
applicationSchema.index({ clubId: 1, createdAt: 1 });

const siteSettingSchema = new documents.Schema(
  {
    key: { type: String, required: true, unique: true },
    title: { type: String, required: true },
    subtitle: { type: String, required: true },
    // 'miu-stories' record: MIU Hub stories posted by MIU Events (JSON payload only).
    stories: { type: [documents.Schema.Types.Mixed], default: undefined },
    // 'view-counts' record: views per club and per event (JSON payload only, services/content/view-counts.js).
    views: { type: documents.Schema.Types.Mixed, default: undefined },
    // 'email-template:<id>' records: { kind, content } (JSON payload only, services/platform/admin-emails.js).
    email: { type: documents.Schema.Types.Mixed, default: undefined }
  },
  { timestamps: true }
);

const universityContentSchema = new documents.Schema(
  {
    attendanceSettings: { type: documents.Schema.Types.Mixed, default: () => ({}) },
    interaction: { type: String, enum: ['none', 'poll', 'evaluation'], default: 'none' },
    question: { type: String, default: '', maxlength: 300 },
    options: { type: [String], default: [] },
    id: { type: Number, required: true, unique: true, index: true },
    type: { type: String, enum: ['event', 'announcement'], required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    date: { type: String, default: '' },
    time: { type: String, default: '' },
    registrationEnabled: { type: Boolean, default: false },
    attendanceEnabled: { type: Boolean, default: false },
    attendanceAudience: { type: String, enum: ['members', 'all_students'], default: 'all_students', index: true },
    location: { type: String, default: '', trim: true, maxlength: 160 },
    image: { type: String, default: '' },
    imagePublicId: { type: String, default: '' },
    publishedBy: { type: String, default: '' },
    // Who the content is published as: MIU itself or one faculty (key from services/content/faculties.js).
    publisherType: { type: String, enum: ['miu', 'faculty'], default: 'miu' },
    publisherKey: { type: String, default: '', trim: true, maxlength: 60 },
    // Scheduled posts: hidden from every public read while publishAt is set; set to null when the post goes live.
    publishAt: { type: Date, default: null },
    // When a scheduled post went live (null for posts published straight away: they use createdAt).
    publishedAt: { type: Date, default: null }
  },
  { timestamps: true }
);
universityContentSchema.index({ createdAt: -1, id: -1 });

const siteVisitorSchema = new documents.Schema(
  {
    visitorId: { type: String, required: true, unique: true, index: true },
    deviceType: { type: String, enum: ['mobile', 'tablet', 'desktop', 'unknown'], default: 'unknown', index: true },
    deviceName: { type: String, default: 'Unknown device' },
    browserName: { type: String, default: 'Unknown browser' },
    accountType: { type: String, enum: ['guest', 'admin', 'club', 'student'], default: 'guest', index: true },
    accountEmail: { type: String, default: '', lowercase: true, trim: true, index: true },
    accountName: { type: String, default: '' },
    accountLabel: { type: String, default: '' },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true, index: true }
  },
  { versionKey: false }
);

const siteNetworkSchema = new documents.Schema(
  {
    ipHash: { type: String, required: true, unique: true, index: true },
    firstSeenAt: { type: Date, required: true },
    lastSeenAt: { type: Date, required: true }
  },
  { versionKey: false }
);

const siteVisitorPresenceSchema = new documents.Schema(
  {
    visitorId: { type: String, required: true, unique: true, index: true },
    ipAddress: { type: String, default: '' },
    expiresAt: { type: Date, required: true, index: { expires: 0 } }
  },
  { versionKey: false }
);

const clubRoleAssignmentSchema = new documents.Schema(
  {
    role: { type: String, validate: require('../services/staff/staff-role-keys').isStaffRole, required: true },
    clubId: { type: Number, required: true, default: 0 },
    assignedClubIds: { type: [Number], default: [] },
    committee: { type: String, default: '' },
    // A committee head's extra permissions in this club (services/clubs/head-permissions.js).
    permissions: { type: [String], default: undefined }
  },
  { _id: false }
);

const clubAccountSchema = new documents.Schema(
  {
    googleSub: { type: String, unique: true, sparse: true },
    clubId: { type: Number, required: true, index: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    salt: { type: String, required: true },
    passwordHash: { type: String, required: true },
    sessionVersion: { type: Number, default: 0 },
    passwordChangedAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    role: { type: String, validate: require('../services/staff/staff-role-keys').isStaffRole, default: 'president' },
    roleAssignments: { type: [clubRoleAssignmentSchema], default: [] },
    assignedClubIds: { type: [Number], default: [] },
    committee: { type: String, default: '' }
  },
  { timestamps: true, autoIndex: false }
);

const contentRequestSchema = new documents.Schema(
  {
    attendanceSettings: { type: documents.Schema.Types.Mixed, default: undefined },
    workflow: { type: documents.Schema.Types.Mixed, default: undefined },
    // Year plan requests carry the parsed Excel activities until the Dean publishes them.
    yearPlanEntries: { type: [documents.Schema.Types.Mixed], default: undefined },
    id: { type: Number, required: true, unique: true, index: true },
    clubId: { type: Number, required: true, index: true },
    clubName: { type: String, default: '' },
    assignedHeadEmail: { type: String, default: '', lowercase: true, trim: true },
    type: { type: String, enum: ['event', 'feed', 'sponsor', 'booth', 'entry_permit', 'year_plan'], required: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '' },
    date: { type: String, default: '' },
    time: { type: String, default: '' },
    registrationEnabled: { type: Boolean, default: true },
    attendanceEnabled: { type: Boolean, default: true },
    attendanceAudience: { type: String, enum: ['members', 'all_students'], default: undefined, index: true },
    location: { type: String, default: '' },
    budget: { type: String, default: '' },
    image: { type: String, default: '' },
    // Feed posts: extra photos/videos after `image` (JSON payload only, no SQL column).
    images: { type: [String], default: undefined },
    // Events and feed posts: invited collaborating clubs { clubId, clubName, status: pending|accepted|declined } (payload only).
    collaborators: { type: [documents.Schema.Types.Mixed], default: undefined },
    // Events: when it ends ('HH:MM', same day). Published as attendanceSettings.endTime. Payload only.
    endTime: { type: documents.Schema.Types.Mixed, default: undefined },
    // Feed requests: 'story' publishes into club.stories (24-hour stories) instead of club.posts. Payload only.
    format: { type: documents.Schema.Types.Mixed, default: undefined },
    permitItems: [
      {
        quantity: { type: Number, min: 1 },
        number: { type: String, trim: true, maxlength: 80 },
        details: { type: String, trim: true, maxlength: 1000 }
      }
    ],
    sponsorName: { type: String, default: '' },
    sponsorCompany: { type: String, default: '' },
    sponsorContact: { type: String, default: '' },
    sponsorEmail: { type: String, default: '' },
    sponsorPhone: { type: String, default: '' },
    sponsorType: { type: String, default: '' },
    sponsorAmount: { type: String, default: '' },
    sponsorBenefits: { type: String, default: '' },
    sponsorDescription: { type: String, default: '' },
    sponsorLogo: { type: String, default: '' },
    sponsorAttachment: { type: String, default: '' },
    sponsorNotes: { type: String, default: '' },
    boothName: { type: String, default: '' },
    boothPurpose: { type: String, default: '' },
    boothDescription: { type: String, default: '' },
    boothLocation: { type: String, default: '' },
    boothSize: { type: String, default: '' },
    boothEquipment: { type: String, default: '' },
    boothSetupDate: { type: String, default: '' },
    boothOpenDate: { type: String, default: '' },
    boothCloseDate: { type: String, default: '' },
    boothContact: { type: String, default: '' },
    boothNotes: { type: String, default: '' },
    status: {
      type: String,
      enum: [
        'draft',
        'pending_supervisor',
        'pending_pr',
        'pending_english',
        'pending_security',
        'pending_dean',
        'changes_requested',
        'rejected',
        'published',
        'approved',
        'scheduled',
        'deleted'
      ],
      default: 'draft',
      index: true
    },
    // Optional publication time chosen by the club. Approved content stays 'scheduled' (hidden) until then; null = publish on approval.
    publishAt: { type: Date, default: null },
    resubmitTo: { type: String, enum: ['pending_supervisor', 'pending_pr', 'pending_english', 'pending_security'], default: 'pending_pr' },
    editRequestedBy: { type: String, enum: ['', 'supervisor', 'pr', 'english', 'security'], default: '' },
    supervisorNextStage: {
      type: String,
      enum: ['pending_pr', 'pending_english', 'pending_security', 'pending_dean'],
      default: 'pending_pr'
    },
    supervisorReviewerEmail: { type: String, default: '' },
    supervisorReviewedAt: { type: Date, default: null },
    skipEnglishOnNextPrApproval: { type: Boolean, default: false },
    clubNotice: { type: String, default: '' },
    workflowHistory: [
      {
        role: { type: String, enum: ['club', 'supervisor', 'pr', 'english', 'security', 'dean'], required: true },
        actorRole: { type: String, default: '' },
        actorEmail: { type: String, default: '' },
        action: { type: String, required: true },
        fromStatus: { type: String, default: '' },
        toStatus: { type: String, default: '' },
        comment: { type: String, default: '' },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    comments: {
      supervisor: { type: String, default: '' },
      pr: { type: String, default: '' },
      english: { type: String, default: '' },
      security: { type: String, default: '' },
      dean: { type: String, default: '' }
    },
    commentHistory: [
      {
        role: { type: String, enum: ['supervisor', 'pr', 'english', 'security', 'dean'], required: true },
        text: { type: String, required: true },
        createdAt: { type: Date, default: Date.now },
        deletedAt: { type: Date, default: null }
      }
    ],
    hiddenCommentRoles: { type: [String], default: [] },
    submittedAt: { type: Date, default: Date.now },
    publishedAt: { type: Date },
    deletedAt: { type: Date }
  },
  { timestamps: true }
);

const speakerRequestSchema = new documents.Schema(
  {
    workflow: { type: documents.Schema.Types.Mixed, default: undefined },
    clubId: { type: Number, required: true, index: true },
    clubName: { type: String, required: true, trim: true, maxlength: 120 },
    hostingType: { type: String, enum: ['club', 'miu'], default: 'club', index: true },
    requesterType: { type: String, enum: ['student', 'club', 'speaker'], required: true },
    requesterId: { type: String, required: true, index: true },
    requesterEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    requesterName: { type: String, default: '', trim: true, maxlength: 160 },
    requesterRole: { type: String, default: '' },
    inviteId: { type: documents.Schema.Types.ObjectId, default: null, index: true },
    assignedHeadEmail: { type: String, default: '', lowercase: true, trim: true, maxlength: 254 },
    speakerEmail: { type: String, default: '', lowercase: true, trim: true, maxlength: 254 },
    speakerName: { type: String, required: true, trim: true, maxlength: 160 },
    jobTitleCompany: { type: String, default: '', trim: true, maxlength: 300 },
    linkedinProfile: { type: String, default: '', trim: true, maxlength: 500 },
    speakerSelectionReason: { type: String, default: '', trim: true, maxlength: 2000 },
    expectedStudentBenefit: { type: String, default: '', trim: true, maxlength: 2000 },
    shortBio: { type: String, default: '', trim: true, maxlength: 2000 },
    sessionFormat: { type: String, enum: ['', 'On-campus', 'Online', 'Either'], default: '' },
    availability: { type: String, default: '', trim: true, maxlength: 500 },
    specialRequirements: { type: String, default: '', trim: true, maxlength: 1500 },
    professionalDetails: { type: String, default: '', trim: true, maxlength: 2000 },
    contactDetails: { type: String, default: '', trim: true, maxlength: 500 },
    proposedTopic: { type: String, required: true, trim: true, maxlength: 300 },
    eventPurpose: { type: String, default: '', trim: true, maxlength: 2000 },
    proposedDate: { type: Date, default: null },
    cvPublicId: { type: String, default: '' },
    cvFormat: { type: String, default: 'pdf', enum: ['pdf', 'doc', 'docx', 'ppt', 'pptx'] },
    cvName: { type: String, default: '', trim: true, maxlength: 180 },
    speakerAttachments: [
      {
        publicId: { type: String, required: true },
        name: { type: String, required: true, trim: true, maxlength: 180 },
        format: { type: String, enum: ['pdf', 'doc', 'docx', 'ppt', 'pptx'], required: true }
      }
    ],
    status: {
      type: String,
      enum: ['pending', 'pending_club', 'pending_supervisor', 'pending_dean', 'approved', 'rejected', 'changes_requested'],
      default: 'pending_club',
      index: true
    },
    activeRequesterKey: { type: String, default: undefined },
    supervisorReviewerEmail: { type: String, default: '' },
    supervisorReviewedAt: { type: Date, default: null },
    clubReviewerEmail: { type: String, default: '', lowercase: true, trim: true },
    clubReviewerRole: { type: String, default: '' },
    clubReviewerComment: { type: String, default: '', trim: true, maxlength: 2000 },
    clubReviewedAt: { type: Date, default: null },
    reviewerEmail: { type: String, default: '', lowercase: true, trim: true },
    reviewerRole: { type: String, default: '' },
    reviewerComment: { type: String, default: '', trim: true, maxlength: 2000 },
    submittedAt: { type: Date, default: Date.now },
    decidedAt: { type: Date, default: null },
    decisionHistory: [
      {
        action: {
          type: String,
          enum: [
            'submitted',
            'club_accepted',
            'club_rejected',
            'supervisor_approved',
            'approved',
            'rejected',
            'changes_requested',
            'resubmitted'
          ],
          required: true
        },
        role: { type: String, required: true },
        email: { type: String, required: true, lowercase: true, trim: true },
        comment: { type: String, default: '', maxlength: 2000 },
        createdAt: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);
speakerRequestSchema.index({ activeRequesterKey: 1 }, { unique: true, sparse: true });
speakerRequestSchema.index({ status: 1, submittedAt: -1 });

const speakerCvUploadSchema = new documents.Schema(
  {
    _id: { type: String, required: true },
    publicId: { type: String, required: true, unique: true },
    requesterKey: { type: String, required: true, index: true },
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null }
  },
  { timestamps: true }
);
speakerCvUploadSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const speakerInviteSchema = new documents.Schema(
  {
    clubId: { type: Number, required: true, index: true },
    clubName: { type: String, required: true, trim: true, maxlength: 120 },
    createdByEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    createdByName: { type: String, default: '', trim: true, maxlength: 160 },
    createdByRole: { type: String, enum: ['president', 'head', 'dean', 'supervisor'], required: true },
    tokenHash: { type: String, required: true, unique: true },
    stableToken: { type: Boolean, default: false },
    expiresAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null }
  },
  { timestamps: true }
);
speakerInviteSchema.index({ clubId: 1, createdByEmail: 1, revokedAt: 1 });
speakerInviteSchema.index(
  { clubId: 1, createdByEmail: 1 },
  { unique: true, partialFilterExpression: { stableToken: true, revokedAt: null } }
);

const auditLogSchema = new documents.Schema(
  {
    id: { type: Number, required: true, unique: true, index: true },
    actorEmail: { type: String, required: true, trim: true, index: true },
    actorRole: { type: String, default: 'admin' },
    action: { type: String, required: true, trim: true },
    targetType: { type: String, default: '' },
    targetId: { type: String, default: '' },
    targetName: { type: String, default: '' },
    details: { type: String, default: '' },
    ip: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now, index: true }
  },
  { timestamps: true }
);

const eventRegistrationSchema = new documents.Schema(
  {
    studentAccountId: { type: documents.Schema.Types.ObjectId, ref: 'StudentAccount' },
    eventRequestId: { type: Number },
    registrationKey: { type: String },
    id: { type: Number, required: true, unique: true, index: true },
    clubId: { type: Number, required: true, index: true },
    eventIndex: { type: Number, required: true },
    eventTitle: { type: String, default: '' },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 }
  },
  { timestamps: true }
);
// Array positions can change when club events are republished or reordered.
eventRegistrationSchema.index({ clubId: 1, eventIndex: 1, email: 1 });
eventRegistrationSchema.index(
  { clubId: 1, eventRequestId: 1, email: 1 },
  { unique: true, partialFilterExpression: { eventRequestId: { $type: 'number' } } }
);
eventRegistrationSchema.index({ registrationKey: 1 }, { unique: true, sparse: true });

const attendanceSessionSchema = new documents.Schema(
  {
    clubId: { type: Number, required: true, index: true },
    sourceType: { type: String, enum: ['club', 'miu'], default: 'club', index: true },
    attendanceAudience: { type: String, enum: ['members', 'all_students'], default: 'members', index: true },
    assignedSupervisorEmail: { type: String, default: '', lowercase: true, trim: true },
    itemType: { type: String, enum: ['event', 'booth'], default: 'event', index: true },
    eventRequestId: { type: Number, required: true },
    eventTitle: { type: String, required: true, trim: true },
    eventDate: { type: String, default: '' },
    eventTime: { type: String, default: '' },
    tokenHash: { type: String, required: true, unique: true },
    active: { type: Boolean, default: true, index: true },
    createdBy: { type: String, required: true, lowercase: true, trim: true },
    assignedMemberEmail: { type: String, default: '', lowercase: true, trim: true, index: true },
    assignedDeviceHash: { type: String, default: '' },
    assignedMemberAccepted: { type: Boolean, default: false },
    assignedAcceptedAt: { type: Date, default: null }
  },
  { timestamps: true }
);
attendanceSessionSchema.index({ clubId: 1, itemType: 1, eventRequestId: 1, active: 1 });

const attendanceActivityClosureSchema = new documents.Schema(
  {
    clubId: { type: Number, required: true, index: true },
    itemType: { type: String, enum: ['event', 'booth'], required: true },
    eventRequestId: { type: Number, required: true },
    eventTitle: { type: String, required: true, trim: true },
    eventDate: { type: String, default: '' },
    endedByEmail: { type: String, required: true, lowercase: true, trim: true },
    endedByRole: { type: String, enum: ['president', 'head', 'pr', 'sso', 'dean', 'admin', 'software_development'], required: true },
    endedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);
attendanceActivityClosureSchema.index({ clubId: 1, itemType: 1, eventRequestId: 1 }, { unique: true });

const attendanceAssignmentSchema = new documents.Schema(
  {
    clubId: { type: Number, required: true, index: true },
    clubName: { type: String, required: true, trim: true },
    itemType: { type: String, enum: ['event', 'booth'], required: true },
    eventRequestId: { type: Number, required: true },
    eventTitle: { type: String, required: true, trim: true },
    eventDate: { type: String, default: '' },
    eventTime: { type: String, default: '' },
    memberEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    checkInDeviceHash: { type: String, default: '' },
    activeMemberDayKey: { type: String, default: undefined },
    memberName: { type: String, required: true, trim: true },
    committee: { type: String, required: true, trim: true },
    assignedBy: { type: String, required: true, lowercase: true, trim: true },
    // { clubId, clubName } when the Primary Organizer assigns a member of a collaborating club (JSON payload only, no SQL
    // column); unset = a member of clubId.
    memberClub: { type: documents.Schema.Types.Mixed, default: undefined },
    status: { type: String, enum: ['assigned', 'accepted'], default: 'assigned', index: true },
    acceptedAt: { type: Date, default: null }
  },
  { timestamps: true }
);
// Several members can take attendance at one event (each collaborating club sends its own), each member once.
attendanceAssignmentSchema.index({ clubId: 1, itemType: 1, eventRequestId: 1, memberEmail: 1 }, { unique: true });
attendanceAssignmentSchema.index({ memberEmail: 1, eventDate: 1 });
attendanceAssignmentSchema.index(
  { activeMemberDayKey: 1 },
  {
    unique: true,
    partialFilterExpression: { activeMemberDayKey: { $type: 'string' } }
  }
);

const attendanceRecordSchema = new documents.Schema(
  {
    accountEventKey: { type: String, unique: true, sparse: true },
    reverseAttendance: { type: documents.Schema.Types.Mixed },
    eventParticipation: {
      role: { type: String, enum: ['attendee', 'organizer', 'usher', 'president', 'vice_president', 'head'] }
    },
    // The student's permanent account: their history stays complete whatever club, role or name they have later.
    studentAccountId: { type: documents.Schema.Types.ObjectId, ref: 'StudentAccount', default: null },
    universityId: { type: String, default: '', trim: true, maxlength: 40 },
    major: { type: String, default: '', trim: true, maxlength: 120 },
    attendanceAudience: { type: String, enum: ['members', 'all_students'], default: 'members', index: true },
    membershipStatus: { type: String, enum: ['member', 'non_member', 'unknown'], default: 'unknown', index: true },
    memberClubNames: { type: [String], default: [] },
    supervisorEmail: { type: String, default: '', lowercase: true, trim: true },
    sessionId: { type: documents.Schema.Types.ObjectId, required: true, index: true },
    clubId: { type: Number, required: true, index: true },
    itemType: { type: String, enum: ['event', 'booth'], default: 'event', index: true },
    eventRequestId: { type: Number, required: true },
    eventTitle: { type: String, required: true },
    eventDate: { type: String, default: '' },
    eventTime: { type: String, default: '' },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    deviceHash: { type: String, select: false },
    note: { type: String, default: '', trim: true, maxlength: 500 },
    approvalStatus: {
      type: String,
      enum: ['pending_supervisor', 'pending_pr', 'pending_sso', 'pending_dean', 'approved', 'rejected'],
      default: 'pending_supervisor',
      index: true
    },
    approvalHistory: [
      {
        role: { type: String, enum: ['supervisor', 'pr', 'sso', 'dean'], required: true },
        email: { type: String, default: '', lowercase: true, trim: true },
        action: { type: String, enum: ['approved', 'rejected', 'noted'], required: true },
        note: { type: String, default: '', trim: true, maxlength: 500 },
        createdAt: { type: Date, default: Date.now }
      }
    ],
    attendedAt: { type: Date, required: true, default: Date.now },
    checkedOutAt: { type: Date, default: null }
  },
  { timestamps: true }
);
attendanceRecordSchema.index({ clubId: 1, itemType: 1, eventRequestId: 1, email: 1 }, { unique: true });
attendanceRecordSchema.index(
  { clubId: 1, itemType: 1, eventRequestId: 1, deviceHash: 1 },
  {
    unique: true,
    partialFilterExpression: { deviceHash: { $type: 'string' } }
  }
);
attendanceRecordSchema.index({ studentAccountId: 1 });

const studentAccountSchema = new documents.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true, maxlength: 160 },
    universityId: { type: String, default: '', trim: true, maxlength: 40 },
    major: { type: String, default: '', trim: true, maxlength: 120 },
    phone: { type: String, default: '', trim: true, maxlength: 40 },
    salt: { type: String, default: '' },
    passwordHash: { type: String, default: '' },
    googleSub: { type: String, unique: true, sparse: true },
    emailNotificationsEnabled: { type: Boolean, default: false },
    sessionVersion: { type: Number, default: 0 },
    lastLoginAt: { type: Date, default: null }
  },
  { timestamps: true }
);

const studentInterestSchema = new documents.Schema(
  {
    studentEmail: { type: String, required: true, lowercase: true, trim: true },
    clubId: { type: Number, required: true },
    eventIndex: { type: Number, required: true },
    eventTitle: { type: String, default: '', trim: true, maxlength: 140 },
    detailViews: { type: Number, default: 0 },
    registered: { type: Boolean, default: false },
    lastViewedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);
studentInterestSchema.index({ studentEmail: 1, clubId: 1, eventIndex: 1 }, { unique: true });
studentInterestSchema.index({ clubId: 1, eventIndex: 1 });

const loginAttemptSchema = new documents.Schema(
  {
    sourceHash: { type: String, required: true, unique: true },
    windowStart: { type: Date, required: true },
    failures: { type: Number, required: true, default: 0 },
    lockedUntil: { type: Date, default: null },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);
loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const passwordRecoveryRateLimitSchema = new documents.Schema(
  {
    sourceHash: { type: String, required: true, unique: true },
    windowStart: { type: Date, required: true },
    count: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true }
  },
  { timestamps: true }
);
passwordRecoveryRateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const notificationDispatchSchema = new documents.Schema(
  {
    eventKey: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['sending', 'sent', 'no_recipient', 'failed'], required: true },
    providerMessageId: { type: String, default: '' },
    errorCode: { type: String, default: '' },
    attemptedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

const adminAuthStateSchema = new documents.Schema(
  {
    googleSub: { type: String, unique: true, sparse: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    salt: { type: String, required: true },
    passwordHash: { type: String, required: true },
    sessionVersion: { type: Number, default: 0 },
    passwordChangedAt: { type: Date, default: Date.now },
    lastLoginAt: { type: Date, default: null }
  },
  { timestamps: true }
);

const supervisorReviewSchema = new documents.Schema(
  {
    supervisorId: { type: documents.Schema.Types.ObjectId, required: true, ref: 'ClubAccount' },
    supervisorEmail: { type: String, required: true, lowercase: true, trim: true },
    clubId: { type: Number, required: true, index: true },
    targetType: { type: String, enum: ['content', 'speaker'], required: true },
    targetId: { type: String, required: true },
    note: { type: String, required: true, trim: true, maxlength: 2000 }
  },
  { timestamps: true }
);
supervisorReviewSchema.index({ supervisorId: 1, clubId: 1, targetType: 1, targetId: 1 }, { unique: true });
const SupervisorReview = documents.models.SupervisorReview || documents.model('SupervisorReview', supervisorReviewSchema);

const EventRegistration = documents.models.EventRegistration || documents.model('EventRegistration', eventRegistrationSchema);
const AttendanceSession = documents.models.AttendanceSession || documents.model('AttendanceSession', attendanceSessionSchema);
const AttendanceActivityClosure =
  documents.models.AttendanceActivityClosure || documents.model('AttendanceActivityClosure', attendanceActivityClosureSchema);
const AttendanceAssignment = documents.models.AttendanceAssignment || documents.model('AttendanceAssignment', attendanceAssignmentSchema);
const AttendanceRecord = documents.models.AttendanceRecord || documents.model('AttendanceRecord', attendanceRecordSchema);
const StudentAccount = documents.models.StudentAccount || documents.model('StudentAccount', studentAccountSchema);
const StudentInterest = documents.models.StudentInterest || documents.model('StudentInterest', studentInterestSchema);
const LoginAttempt = documents.models.LoginAttempt || documents.model('LoginAttempt', loginAttemptSchema);
const PasswordRecoveryRateLimit =
  documents.models.PasswordRecoveryRateLimit || documents.model('PasswordRecoveryRateLimit', passwordRecoveryRateLimitSchema);
const NotificationDispatch = documents.models.NotificationDispatch || documents.model('NotificationDispatch', notificationDispatchSchema);
const AdminAuthState = documents.models.AdminAuthState || documents.model('AdminAuthState', adminAuthStateSchema);

const Club = documents.models.Club || documents.model('Club', clubSchema);
const Application = documents.models.Application || documents.model('Application', applicationSchema);
const SiteSetting = documents.models.SiteSetting || documents.model('SiteSetting', siteSettingSchema);
const UniversityContent = documents.models.UniversityContent || documents.model('UniversityContent', universityContentSchema);
const SiteVisitor = documents.models.SiteVisitor || documents.model('SiteVisitor', siteVisitorSchema);
const SiteNetwork = documents.models.SiteNetwork || documents.model('SiteNetwork', siteNetworkSchema);
const SiteVisitorPresence = documents.models.SiteVisitorPresence || documents.model('SiteVisitorPresence', siteVisitorPresenceSchema);
const ClubAccount = documents.models.ClubAccount || documents.model('ClubAccount', clubAccountSchema);
const ContentRequest = documents.models.ContentRequest || documents.model('ContentRequest', contentRequestSchema);
const SpeakerRequest = documents.models.SpeakerRequest || documents.model('SpeakerRequest', speakerRequestSchema);
const SpeakerCvUpload = documents.models.SpeakerCvUpload || documents.model('SpeakerCvUpload', speakerCvUploadSchema);
const SpeakerInvite = documents.models.SpeakerInvite || documents.model('SpeakerInvite', speakerInviteSchema);
const AuditLog = documents.models.AuditLog || documents.model('AuditLog', auditLogSchema);

module.exports = Object.fromEntries(
  Object.entries({
    SupervisorReview,
    Club,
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
    AuditLog,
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
    AdminAuthState
  }).map(([name, model]) => [name, require('.').bindModel(model)])
);
