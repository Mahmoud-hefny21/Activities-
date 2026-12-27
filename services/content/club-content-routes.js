// The Content Studio: saving, submitting, rescheduling and deleting a club's requests.
const { validSponsorAttachment } = require('../security/attachment-validation');
const { validateFeedMedia, validateFeedMediaList } = require('./feed-video');
const { cleanText } = require('../platform/helpers');
const { Club, ClubAccount, ContentRequest } = require('../../database/app-models');
const committeeHeads = require('../clubs/committee-heads');
const {
  CONTENT_TYPES,
  isContentType,
  contentSingularLabel,
  extractSponsorFields,
  extractBoothFields,
  validEntryPermitItems,
  extractContentFields,
  contentTitle,
  contentRequiresTitle,
  missingRequiredPublicContentImage
} = require('./request-fields');
const { contentPublishAt } = require('./content-schedule');
const collaboration = require('./collaboration');
const { reviewProblem } = require('./content-requirements');
const { requireClubAuth } = require('../accounts/club-session');
const { contentTypesFor, canManageClubContent, isClubOwner, canManageContentType } = require('../clubs/club-access');
const { shapeClubContentRecord, appendWorkflowEvent, createWithNextContentId, committeeStage, clubFieldFor } = require('./published-items');
const { cloudinary, cloudinaryCredentials } = require('../platform/images');
const { notifyContentRequest } = require('../platform/notifications');
const { site } = require('../platform/site-state');
const { workflowActor, dynamicWorkflowEngine } = require('../workflow/site-workflow');

const refuseContentType = (res, type) =>
  res
    .status(403)
    .json({
      message:
        type === 'entry_permit'
          ? 'Only the club president can create Entry Permits.'
          : 'Only the club president, vice president and Head of Media can create content. Other heads can edit only items assigned to them.'
    });

async function resolveContentHeadAssignment(req, type, rawEmail) {
  const email = cleanText(rawEmail, 254).toLowerCase();
  if (!email) return '';
  if (type === 'entry_permit' || !isClubOwner(req.clubAccount)) return null;
  const heads = await committeeHeads.listHeads(ClubAccount, req.clubAccount.clubId);
  return heads.some(head => head.email === email) ? email : null;
}

async function createContentRequest(req, res, type) {
  try {
    if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
    let media;
    let extraMedia = [];
    try {
      media = await validateFeedMedia(type, req.body, '', { cloudinary, cloudName: cloudinaryCredentials?.cloud_name });
      if (type === 'feed')
        extraMedia = await validateFeedMediaList(type, req.body.images, [], { cloudinary, cloudName: cloudinaryCredentials?.cloud_name });
    } catch (error) {
      return res.status(error.status || 400).json({ message: error.message });
    }
    const title = contentTitle(type, req.body);
    if (!title) {
      return res
        .status(400)
        .json({
          message:
            type === 'event' || type === 'feed'
              ? 'Enter a title.'
              : type === 'sponsor'
                ? 'Enter the sponsor name.'
                : type === 'booth'
                  ? 'Enter the booth name.'
                  : 'Enter a permit title.'
        });
    }
    const description =
      cleanText(req.body.description, 2000) ||
      (type === 'sponsor' ? cleanText(req.body.sponsorDescription, 2000) : '') ||
      (type === 'booth' ? cleanText(req.body.boothDescription, 2000) : '') ||
      (type === 'entry_permit'
        ? Array.isArray(req.body.permitItems)
          ? req.body.permitItems
              .map(item => cleanText(item.details, 1000))
              .filter(Boolean)
              .join(' · ')
              .slice(0, 2000)
          : ''
        : '');
    if (
      type === 'event' &&
      req.body.attendanceAudience !== undefined &&
      !['members', 'all_students'].includes(req.body.attendanceAudience)
    ) {
      return res.status(400).json({ message: 'Choose whether this event is for club members or all university students.' });
    }
    if (type === 'event' && req.body.submit === true && !['members', 'all_students'].includes(req.body.attendanceAudience)) {
      return res.status(400).json({ message: 'Choose an audience before submitting this event for review.' });
    }
    if (type === 'entry_permit' && req.body.submit === true && !validEntryPermitItems(req.body.permitItems)) {
      return res.status(400).json({ message: 'Add at least one complete permit row with a valid quantity, number, and details.' });
    }
    const sponsorFields = type === 'sponsor' ? extractSponsorFields(req.body) : {};
    if (type === 'sponsor' && !validSponsorAttachment(req.body.sponsorAttachment))
      return res.status(422).json({ message: 'Choose a valid PDF, DOC, DOCX, PPT or PPTX attachment up to 3 MB.' });
    const publishAt = contentPublishAt(type, req.body.publishAt);
    if (publishAt.error) return res.status(422).json({ message: publishAt.error });
    const contentForImageCheck = { image: media, ...sponsorFields };
    if (req.body.submit === true && missingRequiredPublicContentImage(type, contentForImageCheck)) {
      return res
        .status(400)
        .json({
          message:
            type === 'sponsor'
              ? 'Add the company logo before submitting this sponsor request.'
              : type === 'feed'
                ? 'Add an image or video before submitting this post.'
                : 'Add an image before submitting this content.'
        });
    }
    const club = site.clubs.find(item => item.id === req.clubAccount.clubId);
    const collaborators =
      req.body.collaboratorIds !== undefined && collaboration.allowsCollaborators(type, req.body.format)
        ? await collaboration.resolveCollaborators(Club, req.body.collaboratorIds, req.clubAccount.clubId)
        : {};
    if (collaborators.error) return res.status(422).json({ message: collaborators.error });
    const assignedHeadEmail = req.body.assignedHeadEmail ? await resolveContentHeadAssignment(req, type, req.body.assignedHeadEmail) : '';
    if (assignedHeadEmail === null) return res.status(400).json({ message: 'Choose a committee head assigned to this club.' });
    const contentValues = {
      clubId: req.clubAccount.clubId,
      clubName: club?.name || '',
      type,
      assignedHeadEmail,
      title,
      description,
      date: type === 'booth' ? cleanText(req.body.boothOpenDate, 40) || cleanText(req.body.date, 40) : cleanText(req.body.date, 40),
      time: cleanText(req.body.time, 40),
      ...(type === 'event'
        ? {
            endTime: cleanText(req.body.endTime, 40),
            registrationEnabled: req.body.registrationEnabled === undefined ? true : req.body.registrationEnabled === true,
            attendanceEnabled: req.body.attendanceEnabled === true,
            attendanceAudience:
              req.body.attendanceAudience === 'members'
                ? 'members'
                : req.body.attendanceAudience === 'all_students'
                  ? 'all_students'
                  : undefined
          }
        : {}),
      location:
        type === 'booth' ? cleanText(req.body.boothLocation, 140) || cleanText(req.body.location, 120) : cleanText(req.body.location, 120),
      budget: cleanText(req.body.budget, 80),
      image: media.slice(0, 4 * 1024 * 1024),
      ...(extraMedia.length ? { images: extraMedia } : {}),
      ...(type === 'feed' && req.body.format === 'story' ? { format: 'story' } : {}),
      ...extractContentFields(type, req.body),
      ...(publishAt.value ? { publishAt: publishAt.value } : {}),
      ...(collaborators.value?.length ? { collaborators: collaborators.value } : {}),
      status: req.body.submit === true ? 'pending_supervisor' : 'draft',
      clubNotice: req.body.submit === true ? `Club submitted a new ${contentSingularLabel(type)} for Faculty Advisor review.` : ''
    };
    const problem = req.body.submit === true && reviewProblem(type, contentValues);
    if (problem) return res.status(422).json({ message: problem });
    const managed = req.body.submit === true && typeof dynamicWorkflowEngine !== 'undefined';
    const record = await createWithNextContentId(id =>
      managed
        ? dynamicWorkflowEngine.createNew('content', { id, ...contentValues }, { email: req.clubAccount.email, role: req.clubAccount.role })
        : ContentRequest.create({ id, ...contentValues })
    );
    if (req.body.submit === true && !managed)
      appendWorkflowEvent(record, 'club', 'submitted', 'draft', 'pending_supervisor', '', req.clubAccount);
    if (req.body.submit === true && !managed) {
      await record.save();
      await notifyContentRequest(record);
    }
    const { _id, __v, ...rest } = record.toObject();
    res.status(201).json(rest);
  } catch (error) {
    console.error('Database operation failed:', error.name);
    res.status(error.status || 503).json({ message: error.status ? error.message : 'Could not save content right now.' });
  }
}

function registerClubContent(app) {
  app.get('/api/club/content', requireClubAuth, async (req, res) => {
    const types = contentTypesFor(req.clubAccount);
    if (!types.length && req.clubAccount.role !== 'head') {
      return res.status(403).json({ message: 'Only club presidents and heads can manage content.' });
    }
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const filter = { clubId: req.clubAccount.clubId };
      if (!canManageClubContent(req.clubAccount)) {
        filter.assignedHeadEmail = req.clubAccount.email;
        filter.type = { $ne: 'entry_permit' };
        filter.status = { $in: ['draft', 'changes_requested', 'rejected'] };
      } else if (!isClubOwner(req.clubAccount)) {
        filter.type = { $ne: 'entry_permit' };
      }
      // A head's permissions add every item of those kinds to the tasks assigned to them.
      const records = await ContentRequest.find(
        !isClubOwner(req.clubAccount) && types.length ? { $or: [filter, { clubId: req.clubAccount.clubId, type: { $in: types } }] } : filter
      )
        .sort({ id: -1 })
        .lean();
      const actor = records.some(record => record.workflow) ? await workflowActor(req, res) : null;
      // canDelete: the club may still take back a request that waits for its first approval.
      res.json(
        records.map(record => ({
          ...shapeClubContentRecord(record),
          ...(record.workflow ? { canDelete: require('../workflow/workflow-policy').clubMayTakeBack(actor, record) } : {})
        }))
      );
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not load content right now.' });
    }
  });

  app.patch('/api/club/content/:id/assignment', requireClubAuth, async (req, res) => {
    if (!isClubOwner(req.clubAccount)) {
      return res.status(403).json({ message: 'Only the club president or vice president can assign a content task.' });
    }
    const email = cleanText(req.body.email, 254).toLowerCase();
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id), clubId: req.clubAccount.clubId });
      if (!record) return res.status(404).json({ message: 'Content not found.' });
      if (email) {
        const head = await ClubAccount.findOne({
          email,
          $or: [
            { clubId: req.clubAccount.clubId, role: 'head' },
            { roleAssignments: { $elemMatch: { clubId: req.clubAccount.clubId, role: 'head' } } }
          ]
        })
          .select('_id')
          .lean();
        if (!head) return res.status(400).json({ message: 'Choose a committee head from this club.' });
        if (record.type === 'entry_permit')
          return res.status(403).json({ message: 'Entry Permits can only be managed by the club president.' });
        if (!['draft', 'changes_requested', 'rejected'].includes(record.status)) {
          return res.status(409).json({ message: 'Only items that need club updates can be assigned to a committee head.' });
        }
      }
      record.assignedHeadEmail = email;
      appendWorkflowEvent(record, 'club', 'assigned', record.status, record.status, '', req.clubAccount);
      await record.save();
      await notifyContentRequest(record);
      res.json({ id: record.id, assignedHeadEmail: record.assignedHeadEmail });
    } catch (error) {
      console.error('Content task assignment failed:', error.name);
      res.status(503).json({ message: 'Could not update the task assignment.' });
    }
  });

  app.post('/api/club/content', requireClubAuth, async (req, res) => {
    if (!contentTypesFor(req.clubAccount).length) return refuseContentType(res);
    if (!isContentType(req.body.type)) {
      return res.status(400).json({ message: `Choose a valid content type: ${CONTENT_TYPES.join(', ')}.` });
    }
    if (!canManageContentType(req.clubAccount, req.body.type)) return refuseContentType(res, req.body.type);
    return createContentRequest(req, res, req.body.type);
  });

  // Each module assigns its own content type automatically.
  for (const moduleType of CONTENT_TYPES) {
    app.post(`/api/club/content/${moduleType}`, requireClubAuth, async (req, res) => {
      if (!canManageContentType(req.clubAccount, moduleType)) return refuseContentType(res, moduleType);
      return createContentRequest(req, res, moduleType);
    });
  }

  app.put('/api/club/content/:id', requireClubAuth, async (req, res) => {
    if (!canManageClubContent(req.clubAccount) && req.clubAccount.role !== 'head') {
      return res.status(403).json({ message: 'Only club presidents and assigned committee heads can manage this content.' });
    }
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id), clubId: req.clubAccount.clubId });
      if (!record) return res.status(404).json({ message: 'Content not found.' });
      if (
        !canManageContentType(req.clubAccount, record.type) &&
        (record.type === 'entry_permit' || record.assignedHeadEmail !== req.clubAccount.email)
      ) {
        return res.status(403).json({ message: 'This content item has not been assigned to your account.' });
      }
      if (!['draft', 'changes_requested', 'rejected'].includes(record.status)) {
        return res.status(409).json({ message: 'This content is already under review or published.' });
      }
      // The content type is fixed by the module that created the request.
      const type = record.type;
      let media;
      let extraMedia;
      try {
        // An item already saved on this post (e.g. an extra photo moved to the cover) is not re-checked.
        const knownCover = (record.images || []).includes(req.body.image) ? req.body.image : record.image;
        media = await validateFeedMedia(type, req.body, knownCover, { cloudinary, cloudName: cloudinaryCredentials?.cloud_name });
        if (type === 'feed' && req.body.images !== undefined) {
          extraMedia = await validateFeedMediaList(type, req.body.images, [...(record.images || []), record.image].filter(Boolean), {
            cloudinary,
            cloudName: cloudinaryCredentials?.cloud_name
          });
        }
      } catch (error) {
        return res.status(error.status || 400).json({ message: error.message });
      }
      if (extraMedia) record.images = extraMedia;
      if (type === 'feed' && req.body.format !== undefined) record.format = req.body.format === 'story' ? 'story' : 'post';
      if (
        type === 'event' &&
        req.body.submit === true &&
        !['members', 'all_students'].includes(req.body.attendanceAudience ?? record.attendanceAudience)
      ) {
        return res.status(400).json({ message: 'Choose an audience before submitting this event for review.' });
      }
      const title = contentTitle(type, req.body);
      if (title && contentRequiresTitle(type)) record.title = title;
      else if (title && (type === 'sponsor' || type === 'booth')) record.title = title;
      if (req.body.description !== undefined || type === 'sponsor' || type === 'booth') {
        const description =
          cleanText(req.body.description, 2000) ||
          (type === 'sponsor' ? cleanText(req.body.sponsorDescription, 2000) : '') ||
          (type === 'booth' ? cleanText(req.body.boothDescription, 2000) : '');
        if (req.body.description !== undefined || description) record.description = description;
      }
      if (req.body.date !== undefined) record.date = cleanText(req.body.date, 40);
      if (req.body.time !== undefined) record.time = cleanText(req.body.time, 40);
      if (type === 'event' && req.body.endTime !== undefined) record.endTime = cleanText(req.body.endTime, 40);
      if (type === 'event' && req.body.registrationEnabled !== undefined) {
        record.registrationEnabled = req.body.registrationEnabled === true;
        if (!record.registrationEnabled) record.attendanceEnabled = false;
      }
      if (type === 'event' && req.body.attendanceEnabled !== undefined) {
        record.attendanceEnabled = req.body.attendanceEnabled === true;
      }
      if (type === 'event' && req.body.attendanceAudience !== undefined) {
        record.attendanceAudience = req.body.attendanceAudience;
      }
      if (req.body.location !== undefined) record.location = cleanText(req.body.location, 120);
      if (req.body.budget !== undefined) record.budget = cleanText(req.body.budget, 80);
      if (typeof req.body.image === 'string') record.image = media.slice(0, 4 * 1024 * 1024);
      if (isClubOwner(req.clubAccount) && req.body.assignedHeadEmail !== undefined && type !== 'entry_permit') {
        const assignedHeadEmail = await resolveContentHeadAssignment(req, type, req.body.assignedHeadEmail);
        if (assignedHeadEmail === null) return res.status(400).json({ message: 'Choose a committee head assigned to this club.' });
        record.assignedHeadEmail = assignedHeadEmail;
      }
      if (type === 'sponsor') {
        if (req.body.sponsorAttachment !== record.sponsorAttachment && !validSponsorAttachment(req.body.sponsorAttachment))
          return res.status(422).json({ message: 'Choose a valid PDF, DOC, DOCX, PPT or PPTX attachment up to 3 MB.' });
        Object.assign(record, extractSponsorFields(req.body));
      }
      if (
        type === 'entry_permit' &&
        req.body.submit === true &&
        !validEntryPermitItems(req.body.permitItems === undefined ? record.permitItems : req.body.permitItems)
      ) {
        return res.status(400).json({ message: 'Add at least one complete permit row with a valid quantity, number, and details.' });
      }
      if (type === 'entry_permit' && req.body.permitItems !== undefined) {
        if (!validEntryPermitItems(req.body.permitItems) && req.body.permitItems.length) {
          return res.status(400).json({ message: 'Add at least one complete permit row with a valid quantity, number, and details.' });
        }
        const fields = extractContentFields(type, req.body);
        record.permitItems = fields.permitItems;
        record.description = fields.permitItems
          .map(item => item.details)
          .filter(Boolean)
          .join(' · ')
          .slice(0, 2000);
      }
      if (req.body.submit === true && missingRequiredPublicContentImage(type, record)) {
        return res
          .status(400)
          .json({
            message:
              type === 'sponsor'
                ? 'Add the company logo before submitting this sponsor request.'
                : type === 'feed'
                  ? 'Add an image or video before submitting this post.'
                  : 'Add an image before submitting this content.'
          });
      }
      if (type === 'booth') {
        Object.assign(record, extractBoothFields(req.body));
        // Booths are tracked by their opening date and preferred location.
        record.date = record.boothOpenDate || record.date;
        record.location = record.boothLocation || record.location;
      }
      const publishAt = contentPublishAt(type, req.body.publishAt);
      if (publishAt.error) return res.status(422).json({ message: publishAt.error });
      if (publishAt.value !== undefined) record.publishAt = publishAt.value;
      if (req.body.collaboratorIds !== undefined && collaboration.allowsCollaborators(type, record.format)) {
        const collaborators = await collaboration.resolveCollaborators(Club, req.body.collaboratorIds, record.clubId, record.collaborators);
        if (collaborators.error) return res.status(422).json({ message: collaborators.error });
        if (collaborators.value) record.collaborators = collaborators.value;
      }
      const problem = req.body.submit === true && reviewProblem(type, record);
      if (problem) return res.status(422).json({ message: problem });
      if (req.body.submit === true && !record.workflow && typeof dynamicWorkflowEngine !== 'undefined') {
        await dynamicWorkflowEngine.submitNew(record, { email: req.clubAccount.email, role: req.clubAccount.role });
        return res.json(shapeClubContentRecord(record.toObject()));
      }
      if (record.status === 'changes_requested' && !record.editRequestedBy && type === 'entry_permit' && record.comments?.security) {
        record.resubmitTo = 'pending_security';
      } else if (record.status === 'changes_requested' && !record.editRequestedBy && record.comments?.english) {
        record.resubmitTo = type === 'event' ? 'pending_english' : 'pending_pr';
      }
      if (req.body.submit === true) {
        const fromStatus = record.editRequestedBy ? 'changes_requested' : record.status;
        const targetStage =
          record.editRequestedBy === 'supervisor'
            ? record.supervisorNextStage || 'pending_pr'
            : type === 'entry_permit' && record.editRequestedBy === 'pr'
              ? 'pending_pr'
              : type !== 'event' && record.editRequestedBy === 'english'
                ? 'pending_pr'
                : record.editRequestedBy
                  ? committeeStage[record.editRequestedBy]
                  : record.resubmitTo || 'pending_pr';
        const isFirstSubmission = !(record.workflowHistory || []).some(event => ['submitted', 'resubmitted'].includes(event.action));
        record.supervisorNextStage = targetStage;
        record.status = 'pending_supervisor';
        record.resubmitTo = 'pending_pr';
        const nextReviewer =
          { pending_pr: 'Public Relations', pending_english: 'English Department', pending_security: 'Security Office' }[targetStage] ||
          'Dean of Student Life';
        record.clubNotice = `${isFirstSubmission ? 'Club submitted a new' : 'Club resubmitted the updated'} ${contentSingularLabel(type)}. Waiting for Faculty Advisor approval, then ${nextReviewer} review.`;
        appendWorkflowEvent(
          record,
          'club',
          isFirstSubmission ? 'submitted' : 'resubmitted',
          fromStatus,
          'pending_supervisor',
          '',
          req.clubAccount
        );
        record.editRequestedBy = '';
      } else {
        appendWorkflowEvent(record, 'club', 'edited', record.status, 'draft', '', req.clubAccount);
        record.status = 'draft';
      }
      await record.save();
      await notifyContentRequest(record);
      const { _id, __v, ...rest } = record.toObject();
      res.json(rest);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not update content right now.' });
    }
  });

  // An approved event or post whose chosen publication time passed before final approval stays unpublished until the club
  // picks a new time (or none, which publishes it now).
  app.post('/api/club/content/:id/reschedule', requireClubAuth, async (req, res) => {
    const refuse = () =>
      res.status(403).json({ message: 'Only the club president, vice president and Head of Media can reschedule content.' });
    if (!contentTypesFor(req.clubAccount).length) return refuse();
    try {
      if (!canManageClubContent(req.clubAccount)) {
        const record = await ContentRequest.findOne({ id: Number(req.params.id), clubId: req.clubAccount.clubId })
          .select('type')
          .lean();
        if (!canManageContentType(req.clubAccount, record?.type)) return refuse();
      }
      const publishAt = contentPublishAt('event', req.body?.publishAt === undefined ? null : req.body.publishAt);
      if (publishAt.error) return res.status(422).json({ message: publishAt.error });
      const saved = await dynamicWorkflowEngine.reschedule(req.params.id, req.clubAccount.clubId, publishAt.value);
      res.json(shapeClubContentRecord(saved));
    } catch (error) {
      if (!error.status) console.error('Reschedule failed:', error.name);
      res.status(error.status || 503).json({ message: error.status ? error.message : 'Could not reschedule this content right now.' });
    }
  });

  app.delete('/api/club/content/:id', requireClubAuth, async (req, res) => {
    const refuse = () => res.status(403).json({ message: 'Only the club president, vice president and Head of Media can delete content.' });
    if (!contentTypesFor(req.clubAccount).length) return refuse();
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id), clubId: req.clubAccount.clubId });
      if (!record) return res.status(404).json({ message: 'Content not found.' });
      if (!canManageContentType(req.clubAccount, record.type))
        return record.type === 'entry_permit'
          ? res.status(403).json({ message: 'Only the club president or vice president can manage Entry Permits.' })
          : refuse();
      if (record.status === 'deleted')
        return res
          .status(409)
          .json({
            message: `This ${contentSingularLabel(record.type)} was deleted by the Dean of Student Life and is retained in the review history.`
          });
      await ContentRequest.deleteOne({ _id: record._id });
      if (record.status === 'published') {
        const field = clubFieldFor(record);
        await Club.updateOne(
          { id: record.clubId },
          {
            $pull: {
              [field]: { $or: [{ requestId: record.id }, { title: record.title, date: record.date, description: record.description }] }
            }
          }
        );
      }
      res.status(204).end();
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not delete content right now.' });
    }
  });
}

module.exports = { registerClubContent };
