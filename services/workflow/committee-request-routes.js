// The approval team's requests: the list, one request, and the decision.
const persistence = require('../../database');
const { cleanText } = require('../platform/helpers');
const { Club, ContentRequest } = require('../../database/app-models');
const { canCommitteeAccess: committeeCanAccessRequest, shapeCommitteeWorkflowRequest } = require('./committee-workflow');
const { contentSingularLabel, missingRequiredPublicContentImage } = require('../content/request-fields');
const { SCHEDULABLE_CONTENT } = require('../content/content-schedule');
const { requireClubAuth } = require('../accounts/club-session');
const { requireCommitteeRole } = require('../clubs/club-access');
const {
  committeeStage,
  addCommitteeClubImage,
  committeeRoleLabels,
  appendCommitteeComment,
  contentNotice,
  appendWorkflowEvent,
  takeOffClub,
  removePublishedItem,
  contentClubField,
  clubFieldFor,
  buildPublishedItem,
  publishYearPlan
} = require('../content/published-items');
const { notifyContentRequest, dispatchPublishedContentNotifications } = require('../platform/notifications');
const { site } = require('../platform/site-state');
const { postEventReports } = require('./site-workflow');

function shouldSendPrApprovalToDean(record) {
  const history = Array.isArray(record.workflowHistory) ? record.workflowHistory : [];
  let returnedToPrIndex = -1;
  history.forEach((event, index) => {
    if (event.role === 'dean' && event.action === 'returned_to_pr') returnedToPrIndex = index;
  });
  if (returnedToPrIndex < 0) return Boolean(record.skipEnglishOnNextPrApproval);
  const invalidated = history
    .slice(returnedToPrIndex + 1)
    .some(event => event.role === 'pr' && ['request_edit', 'restarted_review'].includes(event.action));
  return !invalidated;
}

function committeeNextStage(role, action, record) {
  if (role === 'pr' && action === 'approve' && record?.type === 'entry_permit') {
    const history = Array.isArray(record.workflowHistory) ? record.workflowHistory : [];
    const latestSecurityReview = [...history]
      .reverse()
      .find(event => event.role === 'security' && ['approve', 'request_edit', 'reject', 'restarted_review'].includes(event.action));
    const securityApproved = latestSecurityReview?.action === 'approve';
    return securityApproved ? 'approved' : 'pending_security';
  }
  if (role === 'security' && action === 'approve' && record?.type === 'entry_permit') return 'pending_pr';
  if (role === 'pr' && action === 'approve') return shouldSendPrApprovalToDean(record) ? 'pending_dean' : 'pending_english';
  if (role === 'english' && action === 'approve') return 'pending_dean';
  if (role === 'dean' && action === 'approve') return record?.type === 'entry_permit' ? null : 'published';
  if ((role === 'dean' || role === 'pr') && action === 'delete') return 'deleted';
  if (action === 'reject') return 'rejected';
  if (action === 'request_edit') return 'changes_requested';
  return null;
}

function nextCommitteeStageForRequest(role, action, record) {
  return committeeNextStage(role, action, record);
}

function registerCommitteeRequests(app) {
  app.get('/api/committee/requests', requireClubAuth, requireCommitteeRole, async (req, res) => {
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const stage = committeeStage[req.clubAccount.role];
      const filter =
        req.clubAccount.role === 'security'
          ? { status: stage, type: 'entry_permit' }
          : req.clubAccount.role === 'english'
            ? { status: stage, type: { $ne: 'entry_permit' } }
            : { status: stage };
      filter.workflow = { $exists: false };
      const records = await ContentRequest.find(filter).sort({ id: -1 }).lean();
      const managed = await ContentRequest.find({
        workflow: { $exists: true },
        $or: [{ 'workflow.state': 'review' }, { 'workflow.returnRequest': { $exists: true } }]
      })
        .sort({ updatedAt: -1 })
        .lean();
      const shapeManaged = shapeCommitteeWorkflowRequest;
      res.json([
        ...records.map(addCommitteeClubImage),
        ...managed
          .map(record =>
            shapeManaged(record, req.clubAccount, req.clubAccount.role, {
              activeOnly: true,
              clubImage: site.clubs.find(club => Number(club.id) === Number(record.clubId))?.image || ''
            })
          )
          .filter(Boolean)
      ]);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not load requests right now.' });
    }
  });

  app.get('/api/committee/status', requireClubAuth, requireCommitteeRole, async (req, res) => {
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const filter =
        req.clubAccount.role === 'security'
          ? { type: 'entry_permit' }
          : req.clubAccount.role === 'english'
            ? { type: { $ne: 'entry_permit' } }
            : {};
      filter.workflow = { $exists: false };
      const records = await ContentRequest.find(filter)
        .select(
          'id clubId clubName type title date time status image submittedAt publishedAt clubNotice editRequestedBy comments commentHistory hiddenCommentRoles createdAt sponsorName sponsorCompany sponsorContact sponsorEmail sponsorPhone sponsorType sponsorAmount sponsorBenefits sponsorDescription sponsorLogo sponsorAttachment sponsorNotes boothName boothPurpose boothDescription boothLocation boothSize boothEquipment boothSetupDate boothOpenDate boothCloseDate boothContact boothNotes workflowHistory'
        )
        .sort({ id: -1 })
        .lean();
      const shapeOlder = ({ workflowHistory, ...record }) => ({
        ...addCommitteeClubImage(record),
        departmentApproved: (workflowHistory || []).some(event => event.action === 'approve' && event.role === req.clubAccount.role)
      });
      const managed = await ContentRequest.find({ workflow: { $exists: true }, ...(filter.type ? { type: filter.type } : {}) })
        .sort({ updatedAt: -1 })
        .lean();
      const shapeManaged = shapeCommitteeWorkflowRequest;
      res.json([
        ...records.map(shapeOlder),
        ...managed
          .map(record =>
            shapeManaged(record, req.clubAccount, req.clubAccount.role, {
              clubImage: site.clubs.find(club => Number(club.id) === Number(record.clubId))?.image || ''
            })
          )
          .filter(Boolean)
      ]);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not load request statuses right now.' });
    }
  });

  app.get('/api/committee/status/:id', requireClubAuth, requireCommitteeRole, async (req, res) => {
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id), workflow: { $exists: false } }).lean();
      if (!record) return res.status(404).json({ message: 'Request not found.' });
      if (!committeeCanAccessRequest(req.clubAccount.role, record.type)) {
        return res.status(404).json({ message: 'Request not found.' });
      }
      const { _id, __v, ...rest } = record;
      res.json(addCommitteeClubImage(rest));
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not load request details right now.' });
    }
  });

  app.post('/api/committee/requests/:id/reopen', requireClubAuth, requireCommitteeRole, async (req, res) => {
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const role = req.clubAccount.role;
      if (!['pr', 'english', 'security'].includes(role))
        return res.status(403).json({ message: 'This account cannot restart the review process.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id) });
      if (!record) return res.status(404).json({ message: 'Request not found.' });
      if (!committeeCanAccessRequest(role, record.type) || (record.type === 'entry_permit' && !['pr', 'security'].includes(role)))
        return res.status(404).json({ message: 'Request not found.' });
      if (
        record.status === 'pending_supervisor' ||
        record.status === 'draft' ||
        record.status === 'changes_requested' ||
        record.status === committeeStage[role]
      ) {
        return res.status(409).json({ message: `This request is already in the ${committeeRoleLabels[role]} review process.` });
      }
      const comment = cleanText(req.body.comment, 2000);
      if (!comment) return res.status(400).json({ message: 'Add a comment before restarting review.' });

      const wasPublished = record.status === 'published';
      const fromStatus = record.status;
      appendCommitteeComment(record, role, comment);
      record.status = committeeStage[role];
      record.resubmitTo = committeeStage[role];
      record.editRequestedBy = '';
      record.skipEnglishOnNextPrApproval = false;
      record.clubNotice = contentNotice(committeeRoleLabels[role], 'restarted_review', record.type, comment);
      appendWorkflowEvent(record, role, 'restarted_review', fromStatus, record.status, comment, req.clubAccount);
      record.publishedAt = undefined;

      if (wasPublished) await takeOffClub(record);
      await record.save();
      await notifyContentRequest(record);
      const { _id, __v, ...rest } = record.toObject();
      res.json(rest);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not restart review right now.' });
    }
  });

  app.post('/api/committee/requests/:id/return-to-committee', requireClubAuth, requireCommitteeRole, async (req, res) => {
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      if (req.clubAccount.role !== 'dean')
        return res.status(403).json({ message: 'Only the Dean of Student Life can return a request to a committee.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id) });
      if (!record) return res.status(404).json({ message: 'Request not found.' });
      if (!committeeCanAccessRequest(req.clubAccount.role, record.type)) return res.status(404).json({ message: 'Request not found.' });
      if (record.type === 'entry_permit')
        return res.status(403).json({ message: 'The Dean of Student Life can view Entry Permits but cannot review or change them.' });
      const targetRole =
        req.body.target === 'pr' ? 'pr' : req.body.target === 'english' && record.type !== 'entry_permit' ? 'english' : null;
      if (!targetRole) return res.status(400).json({ message: 'Choose a valid review destination for this request.' });
      const comment = cleanText(req.body.comment, 2000);
      if (!comment) return res.status(400).json({ message: 'Add a comment explaining why the request is being returned.' });
      const returnableStatus = ['pending_dean', 'published'].includes(record.status);
      if (!returnableStatus) {
        return res
          .status(409)
          .json({ message: 'Only a request waiting for the Dean of Student Life or already published can be returned.' });
      }

      const fromStatus = record.status;
      const wasPublished = record.status === 'published';
      const nextStatus = committeeStage[targetRole];
      appendWorkflowEvent(record, 'dean', `returned_to_${targetRole}`, fromStatus, nextStatus, comment, req.clubAccount);
      record.status = nextStatus;
      record.resubmitTo = nextStatus;
      record.editRequestedBy = '';
      record.skipEnglishOnNextPrApproval = targetRole === 'pr' && record.type !== 'entry_permit';
      record.publishedAt = undefined;
      record.clubNotice = `Dean of Student Life returned the ${contentSingularLabel(record.type)} to ${committeeRoleLabels[targetRole]} for another review.`;

      if (wasPublished) await takeOffClub(record);
      await record.save();
      await notifyContentRequest(record);
      const { _id, __v, ...rest } = record.toObject();
      res.json(rest);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not return the request to committee review.' });
    }
  });

  app.delete('/api/committee/requests/:id', requireClubAuth, requireCommitteeRole, async (req, res) => {
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      if (req.clubAccount.role !== 'dean') return res.status(403).json({ message: 'Only the Dean of Student Life can delete a request.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id) });
      if (!record) return res.status(404).json({ message: 'Request not found.' });
      if (record.status === 'deleted') return res.status(409).json({ message: 'This content has already been deleted.' });

      const previousStatus = record.status;
      const club = await Club.findOne({ id: record.clubId });
      if (club) {
        removePublishedItem(club, record);
        await club.save();
      }
      record.status = 'deleted';
      record.deletedAt = new Date();
      record.publishedAt = undefined;
      record.editRequestedBy = '';
      record.skipEnglishOnNextPrApproval = false;
      record.clubNotice = contentNotice('Dean of Student Life', 'delete', record.type);
      appendWorkflowEvent(record, 'dean', 'deleted', previousStatus, 'deleted', '', req.clubAccount);
      await record.save();
      await notifyContentRequest(record);
      res.json({ deleted: true, status: record.status });
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not delete this content.' });
    }
  });

  app.delete('/api/committee/requests/:id/comment', requireClubAuth, requireCommitteeRole, async (req, res) => {
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id) });
      if (!record) return res.status(404).json({ message: 'Request not found.' });
      if (!committeeCanAccessRequest(req.clubAccount.role, record.type)) {
        return res.status(404).json({ message: 'Request not found.' });
      }
      const role = req.clubAccount.role;
      if (!['pr', 'english', 'security', 'dean'].includes(role)) {
        return res.status(404).json({ message: 'Your comment was not found.' });
      }
      const roleHistory = record.commentHistory.filter(entry => entry.role === role);
      if (roleHistory.length) {
        const latest = [...roleHistory].reverse().find(entry => !entry.deletedAt);
        if (!latest) return res.status(404).json({ message: 'Your comment was not found.' });
        latest.deletedAt = new Date();
        appendWorkflowEvent(record, role, 'comment_deleted', record.status, record.status, latest.text, req.clubAccount);
        if (record.clubNotice?.includes(latest.text)) {
          record.clubNotice =
            record.status === 'changes_requested'
              ? `${committeeRoleLabels[role]} requested changes. Please review the request.`
              : `${committeeRoleLabels[role]} updated the request.`;
        }
      } else if (record.comments?.[role] && !record.hiddenCommentRoles.includes(role)) {
        record.hiddenCommentRoles.push(role);
      } else {
        return res.status(404).json({ message: 'Your comment was not found.' });
      }
      await record.save();
      await notifyContentRequest(record);
      res.json({ deleted: true });
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'Could not delete the comment right now.' });
    }
  });

  app.post('/api/committee/requests/:id/action', requireClubAuth, requireCommitteeRole, async (req, res) => {
    try {
      if (!site.dbReady) return res.status(503).json({ message: 'Content storage is temporarily unavailable.' });
      const record = await ContentRequest.findOne({ id: Number(req.params.id) });
      if (!record) return res.status(404).json({ message: 'Request not found.' });
      if (!committeeCanAccessRequest(req.clubAccount.role, record.type)) {
        return res.status(404).json({ message: 'Request not found.' });
      }
      const expected = committeeStage[req.clubAccount.role];
      const action = ['approve', 'reject', 'request_edit', 'comment', 'delete'].includes(req.body.action) ? req.body.action : null;
      if (!action) return res.status(400).json({ message: 'Choose approve, reject, request edit, comment, or delete.' });
      if (action === 'approve' && req.clubAccount.role === 'dean' && missingRequiredPublicContentImage(record.type, record)) {
        return res.status(400).json({
          message:
            record.type === 'sponsor'
              ? 'This sponsor cannot be published without a company logo.'
              : 'This content cannot be published without an image.'
        });
      }
      if (record.type === 'entry_permit' && req.clubAccount.role === 'dean') {
        return res.status(403).json({
          message: 'The Dean of Student Life can view Entry Permits but cannot approve or change them. Public Relations has final approval.'
        });
      }
      if (action === 'delete' && !['pr', 'dean'].includes(req.clubAccount.role))
        return res.status(403).json({ message: 'Only Public Relations or the Dean of Student Life can delete a request.' });
      if (action !== 'comment' && action !== 'delete' && record.status !== expected)
        return res.status(409).json({ message: 'This request is not waiting for your review.' });
      if (action === 'request_edit' && !['pr', 'english', 'security'].includes(req.clubAccount.role)) {
        return res.status(403).json({ message: 'This account cannot request edits.' });
      }
      const comment = cleanText(req.body.comment, 2000);
      if (action === 'comment' && !comment) return res.status(400).json({ message: 'Enter a comment before sending.' });
      if (action === 'request_edit' && !comment) return res.status(400).json({ message: 'Add a comment explaining the requested edits.' });
      const fromStatus = record.status;
      if (comment) appendCommitteeComment(record, req.clubAccount.role, comment);
      let nextStatus = action === 'comment' ? record.status : nextCommitteeStageForRequest(req.clubAccount.role, action, record);
      const skipEnglish =
        record.type !== 'entry_permit' && req.clubAccount.role === 'pr' && action === 'approve' && shouldSendPrApprovalToDean(record);
      if (skipEnglish) nextStatus = 'pending_dean';
      // Older requests on this route also honour a later publication time: they wait as 'scheduled' (published when due).
      const waitsForSchedule =
        nextStatus === 'published' &&
        action === 'approve' &&
        SCHEDULABLE_CONTENT.includes(record.type) &&
        !record.publishedAt &&
        record.publishAt &&
        new Date(record.publishAt).getTime() > Date.now();
      // A new event stays off the website while the club still owes the report of an earlier one.
      const waitsForReport =
        nextStatus === 'published' &&
        action === 'approve' &&
        record.type === 'event' &&
        !record.publishedAt &&
        (await postEventReports.blockStatus(Number(record.clubId))).blocked;
      if (waitsForSchedule || waitsForReport) nextStatus = 'scheduled';
      record.status = nextStatus;
      if (action === 'request_edit') {
        record.resubmitTo = expected;
        record.editRequestedBy = req.clubAccount.role;
        record.skipEnglishOnNextPrApproval = false;
      }
      if (action === 'reject') {
        record.resubmitTo = 'pending_pr';
        record.editRequestedBy = '';
        record.skipEnglishOnNextPrApproval = false;
      }
      if (skipEnglish) record.skipEnglishOnNextPrApproval = false;
      const roleLabel = committeeRoleLabels[req.clubAccount.role];
      const actionLabel =
        action === 'request_edit'
          ? 'requested edits'
          : action === 'approve'
            ? 'approved the request'
            : action === 'reject'
              ? 'rejected the request'
              : 'sent a comment';
      const includeComment = action === 'request_edit' || action === 'reject' || action === 'comment';
      record.clubNotice = `${roleLabel} ${actionLabel}.${includeComment && comment ? ` Comment: ${comment}` : ''}`;
      appendWorkflowEvent(record, req.clubAccount.role, action, fromStatus, nextStatus, comment, req.clubAccount);
      if (action === 'approve' && req.clubAccount.role === 'pr' && record.type === 'entry_permit') {
        record.clubNotice =
          nextStatus === 'pending_security'
            ? 'Public Relations approved the Entry Permit and sent it to the Security Office.'
            : 'Public Relations gave final approval to the Entry Permit. It is available to the Dean of Student Life for viewing.';
      }
      if (action === 'approve' && req.clubAccount.role === 'pr' && record.type !== 'entry_permit') {
        record.clubNotice = skipEnglish
          ? `Public Relations approved the ${contentSingularLabel(record.type)} and returned it directly to the Dean of Student Life.`
          : `Public Relations approved the ${contentSingularLabel(record.type)} and sent it to the English Department.`;
      }
      if (action === 'approve' && req.clubAccount.role === 'english')
        record.clubNotice = `English Department approved the ${contentSingularLabel(record.type)} and sent it to the Dean of Student Life.`;
      if (action === 'approve' && req.clubAccount.role === 'security' && record.type === 'entry_permit')
        record.clubNotice = 'Security Office approved the Entry Permit and sent it back to Public Relations for final approval.';
      if (action === 'approve' && req.clubAccount.role === 'dean' && record.type !== 'entry_permit')
        record.clubNotice = waitsForReport
          ? 'Dean of Student Life approved the event. It goes live after the report of your previous event is approved.'
          : waitsForSchedule
            ? `Dean of Student Life approved the ${contentSingularLabel(record.type)}. It goes live at the scheduled time.`
            : `Dean of Student Life approved the ${contentSingularLabel(record.type)}. It is now published.`;
      if (action === 'delete') {
        record.clubNotice = contentNotice(roleLabel, 'delete', record.type);
        const club = await Club.findOne({ id: record.clubId });
        if (club) {
          removePublishedItem(club, record);
          await club.save();
        }
      }
      if (action === 'request_edit') record.clubNotice = `${roleLabel} requested edits: ${comment}`;
      const publishesEvent = nextStatus === 'published' && record.type === 'event' && action === 'approve';
      let eventIsPublic;
      if (publishesEvent) {
        record.publishedAt = new Date();
        const publication = await require('./workflow-content-publisher').publishLegacyEvent(record, fromStatus, {
          database: persistence,
          ContentRequest,
          Club,
          contentClubField,
          clubFieldFor,
          buildPublishedItem
        });
        eventIsPublic = publication.public;
      } else if (nextStatus === 'published' && record.type !== 'entry_permit' && record.type !== 'event') {
        record.publishedAt = new Date();
        const club = await Club.findOne({ id: record.clubId });
        if (club && record.type === 'year_plan') {
          publishYearPlan(club, record);
          await club.save();
        } else if (club) {
          const item = buildPublishedItem(record, club);
          const field = clubFieldFor(record);
          club[field] = club[field] || [];
          club[field].push(item);
          await club.save();
        }
      }
      if (!publishesEvent) await record.save();
      const notifyReview = () => notifyContentRequest(record);
      if (publishesEvent) {
        void notifyReview().catch(error => console.error('Event review notification failed:', error.name));
      } else {
        await notifyReview();
      }
      if (nextStatus === 'published' && record.type !== 'entry_permit' && (record.type !== 'event' || publishesEvent)) {
        const notifyPublication = () =>
          dispatchPublishedContentNotifications({
            source: 'club',
            contentId: record.id,
            revision: record.publishedAt?.getTime() || Date.now(),
            type: record.type,
            title: record.title
          });
        if (publishesEvent) {
          if (eventIsPublic) void notifyPublication().catch(error => console.error('Event publication notification failed:', error.name));
        } else {
          await notifyPublication();
        }
      }
      const { _id, __v, ...rest } = record.toObject();
      res.json(rest);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      if (error instanceof require('./workflow-policy').WorkflowError) return res.status(error.status).json({ message: error.message });
      res.status(503).json({ message: 'Could not update request right now.' });
    }
  });
}

module.exports = { registerCommitteeRequests };
