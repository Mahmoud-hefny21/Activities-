const express = require('express');
const { returnsFor } = require('../workflow/workflow-returns');
const WorkflowPolicy = require('../workflow/workflow-policy');
const { sharedEvents, mayShow } = require('../content/collaboration');
const { clubActivity } = require('../attendance/student-attendance');
const { undecided, UNDECIDED } = require('./supervisor-workflow');
const { markWaiting } = require('../clubs/club-committees');
const { facultyAdvisorName } = require('../clubs/club-import-details');

function assignedToReviewer(flow, email) {
  return (
    !flow?.assignedEmails?.length ||
    flow.assignedEmails.some(
      assigned =>
        String(assigned || '')
          .trim()
          .toLowerCase() ===
        String(email || '')
          .trim()
          .toLowerCase()
    )
  );
}

// The stage a request waits in, when it waits for this Faculty Advisor.
function stageFor(flow, email) {
  const stage = flow?.definition?.stages?.find(item => item.id === flow.stageId);
  return stage?.roles.includes('supervisor') &&
    !(stage.approvalRule === 'all_roles' && flow.approvals?.some(approval => approval.role === 'supervisor')) &&
    assignedToReviewer(flow, email)
    ? stage
    : null;
}

function assignedIds(account) {
  return account?.role === 'supervisor'
    ? [...new Set((account.assignedClubIds || []).filter(id => Number.isSafeInteger(id) && id > 0))]
    : [];
}

// Review notes belong to a real Faculty Advisor account. An admin acting as Faculty Advisor has a
// virtual account ("site-admin:<email>") with no notes of its own.
const ownsNotes = account => /^[a-f\d]{24}$/i.test(String(account?._id || ''));

// The members page: the president's list, read live from the club, with how active each member is. The advisor removes
// members and chooses the president and vice presidents; badges and committees stay with the club.
function registerClubMembers(router, { Club, AttendanceRecord, sameOrigin, clubMembers }) {
  const emailOf = member =>
    String(member.email || '')
      .trim()
      .toLowerCase();
  async function readMembers(clubId) {
    const [club, accepted, presidents, vices] = await Promise.all([
      Club.findOne({ id: clubId }).select('id name members memberRoster').lean(),
      clubMembers.Application.find({ clubId, status: 'accepted' })
        .select('id studentName email universityId major phone committee memberPosition unassignedFrom updatedAt')
        .sort({ updatedAt: -1 })
        .lean(),
      clubMembers.leaders(clubId, 'president'),
      clubMembers.leaders(clubId, 'vice_president')
    ]);
    if (!club) return null;
    const leads = new Map([...vices.map(item => [item.email, 'vice_president']), ...presidents.map(item => [item.email, 'president'])]);
    return markWaiting(clubMembers.buildClubMemberListing(club, accepted).members).map(member => ({
      ...member,
      leads: leads.get(emailOf(member)) || ''
    }));
  }
  // email -> { events, booths, organized, rank }, from the club's own events and the ones it takes part in.
  async function activityOf(clubId, members) {
    const shared = await sharedEvents(Club, [clubId]);
    const records = (
      await AttendanceRecord.find({ clubId: { $in: [clubId, ...shared.keys()] } })
        .select('clubId itemType eventRequestId eventTitle eventDate email approvalStatus eventParticipation reverseAttendance')
        .lean()
    ).filter(record => mayShow(shared, record.clubId, record.itemType, record.eventRequestId));
    return clubActivity(records, new Set(members.map(emailOf).filter(Boolean)));
  }
  const act = (req, res, next) => {
    if (req.method !== 'GET' && !sameOrigin(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    req.clubAccount = { role: 'supervisor', clubId: req.supervisorClubId, email: req.supervisor.email };
    next();
  };
  router.get('/clubs/:clubId/members', async (req, res) => {
    try {
      const clubId = req.supervisorClubId,
        members = await readMembers(clubId);
      if (!members) return res.status(404).json({ message: 'Assigned club not found.' });
      const activity = await activityOf(clubId, members);
      res.json({ members: members.map(member => ({ ...member, activity: activity.get(emailOf(member)) || null })) });
    } catch (error) {
      console.error('Advisor members list failed:', error.name);
      res.status(503).json({ message: 'Could not load club members right now.' });
    }
  });
  router.get('/clubs/:clubId/members.xlsx', act, async (req, res) => {
    try {
      req.memberActivity = await activityOf(req.supervisorClubId, (await readMembers(req.supervisorClubId)) || []);
    } catch (error) {
      console.error('Advisor members Excel failed:', error.name);
      return res.status(503).json({ message: 'Could not create the members Excel file right now.' });
    }
    return clubMembers.sendWorkbook(req, res);
  });
  router.delete('/clubs/:clubId/members/:memberId', act, (req, res) => clubMembers.remove(req, res));
  // role: 'president', 'vice_president', or '' to take the member's role away.
  router.put('/clubs/:clubId/leaders/:email', act, async (req, res) => {
    const clubId = req.supervisorClubId,
      email = String(req.params.email).trim().toLowerCase(),
      role = req.body?.role;
    if (!['president', 'vice_president', ''].includes(role))
      return res.status(400).json({ message: 'Choose President or Vice President.' });
    try {
      const member = email && (await readMembers(clubId))?.find(item => emailOf(item) === email);
      if (!member) return res.status(404).json({ message: 'Member not found in this club.' });
      if (!role && !member.leads) return res.status(409).json({ message: 'This member is not a president or vice president.' });
      await clubMembers.saveLeader({ clubId, email, role: role || member.leads, add: Boolean(role) });
      res.json({ email, role });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error('Advisor leader change failed:', error.name);
      res.status(503).json({ message: 'Could not save this change. Refresh and try again.' });
    }
  });
}

function registerSupervisorDashboard(app, deps) {
  const {
    getAccount,
    databaseReady,
    Club,
    ContentRequest,
    SpeakerRequest,
    AttendanceRecord,
    AttendanceSession,
    EventRegistration,
    Review,
    sameOrigin,
    publicSpeakerRequest,
    attendanceClosureMapFor,
    attendanceActivityKey,
    isAttendanceActivityEnded
  } = deps;
  const router = express.Router();
  router.use(async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!databaseReady()) return res.status(503).json({ message: 'Faculty Advisor data is temporarily unavailable.' });
      const account = await getAccount(req, res);
      if (!account) return res.status(401).json({ message: 'Sign in to your Faculty Advisor account.' });
      if (account.role !== 'supervisor') return res.status(403).json({ message: 'Faculty Advisor access required.' });
      req.supervisor = account;
      req.assignedIds = assignedIds(account);
      next();
    } catch {
      res.status(503).json({ message: 'Could not verify Faculty Advisor access.' });
    }
  });
  router.get('/clubs', async (req, res) => {
    try {
      const requestedClub = req.query.club;
      if (
        requestedClub !== undefined &&
        (typeof requestedClub !== 'string' || !/^\d+$/.test(requestedClub) || !req.assignedIds.includes(Number(requestedClub)))
      ) {
        return res.status(403).json({ message: 'This club dashboard is not assigned to your account.' });
      }
      const clubIds = requestedClub === undefined ? req.assignedIds : [Number(requestedClub)];
      const records = await Club.find({ id: { $in: clubIds } })
        .select('id name category status tagline officers')
        .lean();
      if (requestedClub === undefined) {
        const preferred = req.supervisor.clubId;
        records.sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred));
      }
      const email = String(req.supervisor.email || '')
        .trim()
        .toLowerCase();
      const contacts = records
        .flatMap(club => [club.officers?.supervisor, ...(club.officers?.otherSupervisors || [])])
        .filter(
          contact =>
            email &&
            String(contact?.email || '')
              .trim()
              .toLowerCase() === email
        );
      const profile = {
        name: facultyAdvisorName(contacts.find(contact => contact.name)?.name),
        email,
        phone: contacts.find(contact => contact.phone)?.phone || ''
      };
      const clubs = records.map(({ officers, ...club }) => club);
      res.json(contacts.length ? { clubs, profile } : { clubs });
    } catch {
      res.status(503).json({ message: 'Could not load assigned clubs.' });
    }
  });
  router.get('/miu-attendance', async (req, res) => {
    try {
      const records = await AttendanceRecord.find({
        clubId: 0,
        supervisorEmail: req.supervisor.email,
        approvalStatus: 'pending_supervisor'
      })
        .sort({ attendedAt: -1 })
        .lean();
      const closureMap = await attendanceClosureMapFor(records);
      const reviewable = (
        await require('../attendance/event-attendance-context').withCheckout(records, {
          Club,
          UniversityContent: deps.UniversityContent,
          AttendanceActivityClosure: deps.AttendanceActivityClosure
        })
      ).filter(record => isAttendanceActivityEnded(record.eventDate) || closureMap.has(attendanceActivityKey(record)));
      const groups = new Map();
      for (const record of reviewable) {
        const audience = record.attendanceAudience === 'all_students' ? 'all_students' : 'members';
        const key = `${record.itemType}:${record.eventRequestId}:${audience}`;
        if (!groups.has(key))
          groups.set(key, {
            clubId: 0,
            clubName: 'MIU events',
            itemType: record.itemType,
            eventRequestId: record.eventRequestId,
            eventTitle: record.eventTitle,
            eventDate: record.eventDate,
            eventTime: record.eventTime,
            attendanceAudience: audience,
            attendanceEnded: true,
            attendanceEndedAt: closureMap.get(attendanceActivityKey(record))?.endedAt || null,
            records: []
          });
        groups.get(key).records.push({
          id: String(record._id),
          addedBy: record.reverseAttendance?.addedBy,
          decision: record.reverseAttendance?.decision,
          name: record.name,
          email: record.email,
          membershipStatus: record.membershipStatus,
          memberClubNames: record.memberClubNames || [],
          eventParticipation: record.eventParticipation,
          attendedAt: record.attendedAt,
          note: record.note || '',
          checkedOutAt: record.checkedOutAt || null,
          checkoutStatus: record.checkoutStatus,
          timeStayed: record.timeStayed
        });
      }
      res.json({ reviews: [...groups.values()] });
    } catch {
      res.status(503).json({ message: 'Could not load MIU attendance assigned to your Faculty Advisor account.' });
    }
  });
  router.post('/miu-attendance/:eventRequestId/decision', async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload and try again.' });
    const attendanceAudience = req.body.attendanceAudience || 'all_students';
    if (!['members', 'all_students'].includes(attendanceAudience))
      return res.status(400).json({ message: 'Choose a valid attendance list.' });
    const eventRequestId = Number(req.params.eventRequestId),
      action = req.body.action;
    const comment = typeof req.body.comment === 'string' ? req.body.comment.trim().slice(0, 500) : '';
    if (
      !Number.isSafeInteger(eventRequestId) ||
      eventRequestId <= 0 ||
      !['approve', 'reject'].includes(action) ||
      (action === 'reject' && !comment)
    ) {
      return res.status(400).json({ message: 'Choose a decision and provide a reason for rejection.' });
    }
    try {
      const filter = {
        clubId: 0,
        itemType: 'event',
        eventRequestId,
        attendanceAudience,
        supervisorEmail: req.supervisor.email,
        approvalStatus: 'pending_supervisor'
      };
      const records = await AttendanceRecord.find(filter).select('sessionId eventDate reverseAttendance').lean();
      if (!records.length) return res.status(409).json({ message: 'This MIU attendance list is no longer assigned to you.' });
      const closureMap = await attendanceClosureMapFor(
        records.map(record => ({ ...record, clubId: 0, itemType: 'event', eventRequestId }))
      );
      if (
        records.some(
          record =>
            !isAttendanceActivityEnded(record.eventDate) &&
            !closureMap.has(attendanceActivityKey({ ...record, clubId: 0, itemType: 'event', eventRequestId }))
        )
      ) {
        return res.status(409).json({ message: 'End MIU event attendance before reviewing its check-in list.' });
      }
      const sessions = await AttendanceSession.find({ _id: { $in: records.map(record => record.sessionId) } })
        .select('createdBy assignedMemberEmail')
        .lean();
      if (sessions.some(session => session.createdBy === req.supervisor.email || session.assignedMemberEmail === req.supervisor.email))
        return res.status(403).json({ message: 'You cannot review attendance for an event you created or operated.' });
      if (action === 'approve' && undecided(records)) return res.status(409).json({ message: UNDECIDED });
      const status = action === 'approve' ? 'pending_pr' : 'rejected';
      const result = await AttendanceRecord.updateMany(
        { ...filter, _id: { $in: records.map(record => record._id) } },
        {
          $set: { approvalStatus: status },
          $push: {
            approvalHistory: {
              role: 'supervisor',
              email: req.supervisor.email,
              action: action === 'approve' ? 'approved' : 'rejected',
              note: comment,
              createdAt: new Date()
            }
          }
        }
      );
      if (!result.modifiedCount) return res.status(409).json({ message: 'This list was already reviewed. Refresh and try again.' });
      try {
        await deps.notifyAttendance?.({ clubId: 0, itemType: 'event', eventRequestId, attendanceAudience }, status, action);
      } catch {}
      res.json({ status, recordsUpdated: result.modifiedCount });
    } catch {
      res.status(503).json({ message: 'The MIU attendance decision could not be saved.' });
    }
  });
  router.use('/clubs/:clubId', (req, res, next) => {
    const id = Number(req.params.clubId);
    if (!/^\d+$/.test(req.params.clubId) || !req.assignedIds.includes(id)) {
      return res.status(404).json({ message: 'Assigned club not found.' });
    }
    req.supervisorClubId = id;
    next();
  });
  router.get('/clubs/:clubId/registrations', async (req, res) => {
    try {
      const clubId = req.supervisorClubId;
      const [club, records] = await Promise.all([
        Club.findOne({ id: clubId, archivedAt: null }).select('id name events').lean(),
        EventRegistration.find({ clubId }).sort({ createdAt: -1 }).lean()
      ]);
      if (!club) return res.status(404).json({ message: 'Assigned club not found.' });
      const { eventsFor } = require('../reports/event-reports');
      const keyedEvents = eventsFor(club);
      const events = (Array.isArray(club.events) ? club.events : []).flatMap((event, eventIndex) => {
        const title = String(event?.title || '').trim();
        if (!title) return [];
        const requestId = Number(event.requestId) > 0 ? Number(event.requestId) : null;
        const keyed = keyedEvents[eventIndex];
        const registrations = records.filter(
          record =>
            record.eventIndex === eventIndex &&
            record.eventTitle === title &&
            (requestId ? record.eventRequestId === requestId || record.eventRequestId == null : record.eventRequestId == null)
        );
        return [
          {
            clubId: club.id,
            eventKey: keyed?.key || '',
            attendanceAudience: event.attendanceAudience === 'all_students' ? 'all_students' : 'members',
            canDownloadSheets: true,
            title,
            date: String(event.date || ''),
            time: String(event.time || ''),
            location: String(event.location || ''),
            registrations: registrations.map(record => ({ name: record.name, email: record.email, registeredAt: record.createdAt }))
          }
        ];
      });
      res.json({ club: { id: club.id, name: club.name }, events });
    } catch {
      res.status(503).json({ message: 'Could not load registrations for this assigned club.' });
    }
  });
  registerClubMembers(router, deps);
  router.get('/clubs/:clubId', async (req, res) => {
    try {
      const clubId = req.supervisorClubId;
      const club = await Club.findOne({ id: clubId }).select('id name image category description status events').lean();
      if (!club) return res.status(404).json({ message: 'Assigned club not found.' });
      const [requests, speakers, attendance, reviews] = await Promise.all([
        ContentRequest.aggregate([
          { $match: { clubId, workflow: { $exists: false } } },
          { $sort: { createdAt: -1 } },
          {
            $project: {
              ...Object.fromEntries(
                'id clubId type title description date time location budget registrationEnabled attendanceEnabled attendanceAudience sponsorName sponsorCompany sponsorContact sponsorEmail sponsorPhone sponsorType sponsorAmount sponsorBenefits sponsorDescription sponsorLogo sponsorNotes boothName boothPurpose boothDescription boothLocation boothSize boothEquipment boothSetupDate boothOpenDate boothCloseDate boothContact boothNotes permitItems status clubNotice comments supervisorNextStage workflowHistory commentHistory submittedAt createdAt updatedAt'
                  .split(' ')
                  .map(key => [key, 1])
              ),
              image: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$type', 'feed'] },
                      { $regexMatch: { input: { $ifNull: ['$image', ''] }, regex: '^https://res[.]cloudinary[.]com/[^/]+/video/upload/' } }
                    ]
                  },
                  '$image',
                  ''
                ]
              }
            }
          }
        ]),
        SpeakerRequest.find({ clubId, workflow: { $exists: false } })
          .sort({ submittedAt: -1 })
          .lean(),
        AttendanceRecord.aggregate([
          { $match: { clubId } },
          {
            $group: {
              _id: {
                eventRequestId: '$eventRequestId',
                itemType: '$itemType',
                approvalStatus: '$approvalStatus',
                attendanceAudience: '$attendanceAudience'
              },
              title: { $first: '$eventTitle' },
              date: { $first: '$eventDate' },
              count: { $sum: 1 },
              people: {
                $push: {
                  id: '$_id',
                  addedBy: '$reverseAttendance.addedBy',
                  decision: '$reverseAttendance.decision',
                  name: '$name',
                  email: '$email',
                  membershipStatus: '$membershipStatus',
                  memberClubNames: '$memberClubNames',
                  eventParticipation: '$eventParticipation',
                  attendedAt: '$attendedAt',
                  note: '$note'
                }
              }
            }
          }
        ]),
        ownsNotes(req.supervisor) ? Review.find({ clubId, supervisorId: req.supervisor._id }).sort({ updatedAt: -1 }).lean() : []
      ]);
      const managedRecords = await ContentRequest.find({
        clubId,
        workflow: { $exists: true },
        $or: [{ 'workflow.state': 'review' }, { 'workflow.returnRequest': { $exists: true } }]
      })
        .sort({ updatedAt: -1 })
        .lean();
      const advisor = { email: req.supervisor.email, assignments: [{ role: 'supervisor', assignedClubIds: [clubId] }] };
      const managedRequests = managedRecords.flatMap(record => {
        const flow = record.workflow;
        const own = stageFor(flow, req.supervisor.email);
        const returns = returnsFor(advisor, record, 'supervisor');
        const mustAnswer = Boolean(returns.pending?.canAnswer);
        const stage = own || (mustAnswer && flow.definition.stages.find(item => item.roles.includes('supervisor')));
        if (!stage) return [];
        const actions = own && returns.pending?.kind !== 'restart' ? stage.permissions?.supervisor || [] : [];
        const visibleFields = stage.reviewFields || [];
        const values = Object.fromEntries(
          visibleFields.filter(key => Object.hasOwn(WorkflowPolicy.fields[record.type] || {}, key)).map(key => [key, record[key]])
        );
        return [
          {
            id: record.id,
            clubId,
            clubName: club.name,
            clubImage: club.image,
            type: record.type,
            status: 'pending_supervisor',
            title: values.title || values.sponsorName || values.boothName || record.title,
            date: values.date || values.boothOpenDate || '',
            clubNotice: record.clubNotice || '',
            ...values,
            workflowRevision: flow.revision,
            collaborators: record.collaborators || [],
            publishAt: record.publishAt || null,
            returns,
            workflowActions: actions.filter(action => ['approve', 'reject', 'request_changes'].includes(action)),
            workflowEditableFields: (stage.editableFields || [])
              .filter(key => Object.hasOwn(WorkflowPolicy.fields[record.type] || {}, key))
              .map(key => ({ id: key, label: WorkflowPolicy.fields[record.type][key][0] })),
            workflowHistory: (flow.history || []).map(event => ({
              role: event.actorRole || (event.actorEmail === flow.ownerEmail ? 'club' : 'system'),
              actorEmail: event.actorEmail,
              action: event.action,
              comment: event.comment,
              fromStatus: '',
              toStatus: '',
              createdAt: event.at
            }))
          }
        ];
      });
      // "Restart review": what this advisor approved and may ask to have back.
      const approvedRecords = await ContentRequest.find({ clubId, 'workflow.state': { $in: ['review', 'approved'] } })
        .select('id clubId type title sponsorName boothName date status workflow updatedAt')
        .sort({ updatedAt: -1 })
        .lean();
      const restarts = approvedRecords.flatMap(({ workflow, ...record }) => {
        const returns = returnsFor(advisor, { ...record, workflow }, 'supervisor');
        if (!returns.restartAs && !(returns.pending?.kind === 'restart' && returns.pending.by === 'supervisor')) return [];
        const title = record.title || record.sponsorName || record.boothName;
        return [{ ...record, title, clubName: club.name, clubImage: club.image, workflowRevision: workflow.revision, returns }];
      });
      const managedSpeakerRecords = await SpeakerRequest.find({ clubId, 'workflow.state': 'review', workflow: { $exists: true } })
        .sort({ submittedAt: -1 })
        .lean();
      const managedSpeakers = managedSpeakerRecords.flatMap(record => {
        const flow = record.workflow;
        const stage = stageFor(flow, req.supervisor.email);
        if (!stage) return [];
        const type = flow.definition.type || 'speaker';
        const visibleFields = stage.reviewFields || [];
        const shaped = publicSpeakerRequest(record);
        for (const key of Object.keys(WorkflowPolicy.fields[type] || {})) if (!visibleFields.includes(key)) delete shaped[key];
        if (!visibleFields.includes('speakerAttachments')) shaped.attachments = [];
        delete shaped.speakerEmail;
        delete shaped.contactDetails;
        delete shaped.requesterEmail;
        return [
          {
            ...shaped,
            status: 'pending_supervisor',
            workflowRevision: flow.revision,
            workflowActions: (stage.permissions?.supervisor || []).filter(action =>
              ['approve', 'reject', 'request_changes'].includes(action)
            ),
            workflowEditableFields: (stage.editableFields || [])
              .filter(key => Object.hasOwn(WorkflowPolicy.fields[type] || {}, key))
              .map(key => ({ id: key, label: WorkflowPolicy.fields[type][key][0] })),
            workflowHistory: (flow.history || []).map(event => ({
              role: event.actorRole || (event.actorEmail === flow.ownerEmail ? 'club' : 'system'),
              actorEmail: event.actorEmail,
              action: event.action,
              comment: event.comment,
              fromStatus: '',
              toStatus: '',
              createdAt: event.at
            }))
          }
        ];
      });
      // Events are projected explicitly; never expose embedded registration or attendee data.
      club.events = (club.events || []).map((event, index) => ({
        index,
        title: event.title,
        date: event.date,
        time: event.time,
        location: event.location,
        description: event.description,
        requestId: event.requestId
      }));
      res.json({
        club,
        requests: [...requests.map(request => ({ ...request, clubName: club.name, clubImage: club.image })), ...managedRequests],
        restarts,
        speakers: [...speakers.map(publicSpeakerRequest), ...managedSpeakers],
        attendance,
        reviews: reviews.map(({ targetType, targetId, note, updatedAt }) => ({ targetType, targetId, note, updatedAt }))
      });
    } catch {
      res.status(503).json({ message: 'Could not load club information. Please try again.' });
    }
  });
  router.put('/clubs/:clubId/reviews/:targetType/:targetId', async (req, res) => {
    if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    const { targetType, targetId } = req.params;
    const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
    if (!['content', 'speaker'].includes(targetType) || !note || note.length > 2000) {
      return res.status(400).json({ message: 'Enter a review note between 1 and 2000 characters.' });
    }
    if (targetType === 'content' ? !/^\d+$/.test(targetId) : !/^[a-f\d]{24}$/i.test(targetId)) {
      return res.status(404).json({ message: 'Request not found.' });
    }
    if (!ownsNotes(req.supervisor))
      return res.status(403).json({ message: 'Review notes are saved from the Faculty Advisor’s own account.' });
    try {
      const clubId = req.supervisorClubId;
      const model = targetType === 'content' ? ContentRequest : SpeakerRequest;
      const filter = targetType === 'content' ? { id: Number(targetId), clubId } : { _id: targetId, clubId };
      if (!(await model.exists(filter))) return res.status(404).json({ message: 'Request not found.' });
      const review = await Review.findOneAndUpdate(
        { clubId, supervisorId: req.supervisor._id, targetType, targetId },
        { $set: { note, supervisorEmail: req.supervisor.email } },
        { upsert: true, new: true, runValidators: true }
      );
      res.json({ targetType, targetId, note: review.note, updatedAt: review.updatedAt });
    } catch {
      res.status(503).json({ message: 'Your review note could not be saved.' });
    }
  });
  require('./supervisor-workflow').registerSupervisorDecisions(router, deps);
  app.use('/api/supervisor', router);
}

module.exports = { assignedIds, registerSupervisorDashboard };
