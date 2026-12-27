const express = require('express');
const { assignedIds } = require('../staff/supervisor-dashboard');
const { headCan } = require('../clubs/head-permissions');
const { isItCommittee } = require('../clubs/committee-match');
const { sharedEvents, mayShow } = require('../content/collaboration');
const { graduatedAmong } = require('../graduates/graduate-check');
const { eventRoleLabel, checkInVerification, checkInScannedBy } = require('../attendance/attendance-participation');
const { PERSON, personCells } = require('./sheets');
const EVENT_COLUMNS = ['Event', 'Organizing club', 'Event date'];
const CHECK_IN_COLUMNS = [
  'Event role',
  'Checked in at',
  'Checked out at',
  'Time stayed',
  'Approval status',
  'Check-in method',
  'Scanned by',
  'Phone check'
];
const { checkedInAt, stayLabel } = require('../attendance/event-attendance-context');
const { EventReport, period, eventsFor, statistics, fields } = require('./event-reports');

// Check-out columns: when the person left and how long they stayed; "Not checked out" once the
// check-out time is over (2 h after the event end), "Check-out open" before that.
const stayRow = (record, endTime) => [record.checkedOutAt ? new Date(record.checkedOutAt).toISOString() : '', stayLabel(record, endTime)];
function csv(rows) {
  return (
    '\ufeff' +
    rows
      .map(row =>
        row
          .map(value => {
            let text = value == null ? '' : String(value);
            // Prevent spreadsheet formulas in user-supplied report/student text.
            if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
            return '"' + text.replace(/"/g, '""') + '"';
          })
          .join(',')
      )
      .join('\r\n')
  );
}
const checkInCells = (record, endTime, phoneCheck) => [
  eventRoleLabel(record),
  checkedInAt(record) ? new Date(record.attendedAt).toISOString() : '',
  ...stayRow(record, endTime),
  record.approvalStatus || '',
  checkInVerification(record),
  checkInScannedBy(record),
  phoneCheck || ''
];
// Events run by several clubs say which club took each check-in; every other sheet stays as it was.
function addScannerClub(rows, records) {
  if (!records.some(record => record.reverseAttendance?.scannedByClub)) return;
  const at = rows[0].indexOf('Scanned by') + 1;
  rows.forEach((row, index) => row.splice(at, 0, index ? records[index - 1].reverseAttendance?.scannedByClub || '' : 'Scanned by club'));
}
function boundaries(query) {
  if (query.year !== undefined) {
    if (
      typeof query.year !== 'string' ||
      !/^\d{4}$/.test(query.year) ||
      Number(query.year) < 1900 ||
      Number(query.year) > 9998 ||
      query.start !== undefined ||
      query.end !== undefined
    )
      return null;
    return { start: `${query.year}-01-01`, end: `${query.year}-12-31` };
  }
  return period(query.start, query.end) ? { start: query.start, end: query.end } : null;
}
function scope(account) {
  if (account.role === 'president') return { id: account.clubId };
  if (account.role === 'supervisor') return { id: { $in: assignedIds(account) } };
  if (account.role === 'miu_events') return { id: -1 };
  return {};
}
function reportingEvents(club) {
  return eventsFor(club).map(event => (club.id === 0 ? { ...event, index: event.attendanceId } : event));
}
function registerReportDownloads(app, deps) {
  const {
    Club,
    UniversityContent,
    ContentRequest,
    AttendanceRecord,
    AttendanceSession,
    AttendanceActivityClosure,
    EventRegistration,
    StudentAccount,
    Application,
    getAccount,
    databaseReady
  } = deps;
  const canReadMiu = async account =>
    Boolean(
      UniversityContent &&
      (['admin', 'software_development', 'miu_events', 'dean', 'pr', 'sso'].includes(account.role) ||
        (account.role === 'supervisor' &&
          AttendanceSession &&
          (await AttendanceSession.exists({ sourceType: 'miu', assignedSupervisorEmail: account.email }))))
    );
  // Attendance of events this account's clubs run with other clubs. Choosing the owner's club is allowed for those only.
  async function sharedWith(account, selection) {
    const own = account.role === 'president' ? [Number(account.clubId)] : account.role === 'supervisor' ? assignedIds(account) : [];
    const selected = Number(selection);
    if (!own.length || selection === '0') return new Map();
    if (selection === 'all' || selection === undefined) return sharedEvents(Club, own);
    if (own.includes(selected)) return sharedEvents(Club, [selected]);
    const shared = await sharedEvents(Club, own);
    return new Map(shared.has(selected) ? [[selected, shared.get(selected)]] : []);
  }
  async function authorizedSources(account, selection, shared = new Map()) {
    // University event choices must not hydrate every club's embedded images
    // and attachments. Export sources contain metadata only.
    const specific = selection !== undefined && selection !== 'all';
    const selectedId = specific ? Number(selection) : null;
    if (account.role === 'miu_events' && specific && selectedId !== 0) return [];
    if (
      specific &&
      !shared.has(selectedId) &&
      ((account.role === 'president' && account.clubId !== selectedId) ||
        (account.role === 'supervisor' && (selectedId === 0 ? !(await canReadMiu(account)) : !assignedIds(account).includes(selectedId))))
    )
      return [];
    const query =
      selection === '0' || account.role === 'miu_events'
        ? null
        : Club.find(
            specific
              ? { id: shared.size ? { $in: [selectedId, ...shared.keys()] } : selectedId }
              : shared.size
                ? { $or: [scope(account), { id: { $in: [...shared.keys()] } }] }
                : scope(account)
          ).select(
            'id name events.title events.location events.description events.date events.time events.startTime events.endTime events.requestId events.registrationEnabled events.attendanceEnabled booths.title booths.boothName booths.date booths.boothOpenDate booths.time booths.boothOpenTime booths.boothCloseTime booths.requestId'
          );
    if (query?.maxTimeMS) query.maxTimeMS(5000);
    const clubs = query ? await query.lean() : [];
    if ((await canReadMiu(account)) && (!selection || selection === 'all' || selection === '0')) {
      const supervisorScope =
        account.role === 'supervisor'
          ? {
              id: { $in: await AttendanceSession.distinct('eventRequestId', { sourceType: 'miu', assignedSupervisorEmail: account.email }) }
            }
          : {};
      const events = await UniversityContent.find({ type: 'event', ...supervisorScope })
        .select('id title description location date time registrationEnabled attendanceEnabled attendanceAudience')
        .lean();
      clubs.push({ id: 0, name: 'MIU events', events: events.map(event => ({ ...event, requestId: event.id })) });
    }
    return clubs;
  }
  const Report = deps.Report || EventReport,
    Graduate = deps.Graduate || require('../graduates/graduate-models').Graduate;
  const router = express.Router();
  router.use(async (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!databaseReady()) return res.status(503).json({ message: 'Download database is temporarily unavailable.' });
      const signed = await getAccount(req, res);
      // The vice president downloads the club's reports and sheets like the president.
      // A head does too, for the kinds they were given: Events opens the reports, Attendance the attendance sheets.
      // The IT head runs attendance, so the sheets are always theirs.
      const granted = {
        reports: headCan(signed, 'events'),
        attendance: headCan(signed, 'attendance') || (signed?.role === 'head' && isItCommittee(signed.committee))
      };
      const account =
        signed?.role === 'vice_president'
          ? { ...signed, role: 'president' }
          : granted.reports || granted.attendance
            ? { ...signed, role: 'president', granted }
            : signed;
      if (!account) return res.status(401).json({ message: 'Sign in before downloading.' });
      if (!['president', 'supervisor', 'pr', 'sso', 'dean', 'admin', 'software_development', 'miu_events'].includes(account.role))
        return res.status(403).json({ message: 'Download access denied.' });
      req.downloadAccount = account;
      next();
    } catch {
      res.status(503).json({ message: 'Could not verify download access.' });
    }
  });
  router.get('/clubs', async (req, res) => {
    try {
      const clubs = req.downloadAccount.role === 'miu_events' ? [] : await Club.find(scope(req.downloadAccount)).select('id name').lean();
      if (await canReadMiu(req.downloadAccount)) clubs.push({ id: 0, name: 'MIU events' });
      const eventManager = req.downloadAccount.role === 'miu_events';
      const allows = kind => req.downloadAccount.granted?.[kind] !== false;
      res.json({
        clubs,
        reports:
          allows('reports') &&
          (eventManager || ['president', 'supervisor', 'dean', 'admin', 'software_development'].includes(req.downloadAccount.role)),
        attendance:
          allows('attendance') &&
          (eventManager ||
            ['president', 'supervisor', 'pr', 'sso', 'dean', 'admin', 'software_development'].includes(req.downloadAccount.role))
      });
    } catch (error) {
      console.error('Authorized club list failed:', error.code || error.name, error.message);
      res.status(503).json({ message: 'Could not load authorized clubs.' });
    }
  });
  // The student's own profile phone, else the one they gave on an application or a club roster; and the clubs they are in now.
  async function contactsByEmail(emails, students) {
    const phones = new Map(),
      joined = new Map(emails.map(email => [email, new Set()])),
      keyOf = email =>
        String(email || '')
          .trim()
          .toLowerCase();
    const add = (email, phone) => {
      const key = keyOf(email);
      if (key && !phones.has(key) && String(phone || '').trim()) phones.set(key, String(phone).trim());
    };
    for (const s of students) add(s.email, s.phone);
    if (emails.length) {
      const [applications, clubs] = await Promise.all([
        Application
          ? Application.find({ email: { $in: emails } })
              .select('email phone clubId status')
              .lean()
          : [],
        Club.find({}).select('id name archivedAt memberRoster').lean()
      ]);
      const names = new Map(clubs.filter(club => !club.archivedAt).map(club => [Number(club.id), club.name]));
      const join = (email, clubId) => {
        if (names.has(Number(clubId))) joined.get(keyOf(email))?.add(names.get(Number(clubId)));
      };
      for (const a of applications) {
        add(a.email, a.phone);
        if (a.status === 'accepted') join(a.email, a.clubId);
      }
      for (const club of clubs)
        for (const m of club.memberRoster || []) {
          add(m.email, m.phone);
          join(m.email, club.id);
        }
    }
    return { phones, clubsOf: email => [...(joined.get(keyOf(email)) || [])].sort().join('; ') || 'Not a member' };
  }
  // The person of a check-in or registration. The clubs saved with a check-in are the ones of that day.
  const personOf = (record, profile, { phones, clubsOf }) => ({
    name: profile?.name || record.name,
    universityId: record.universityId || profile?.universityId,
    email: record.email,
    major: record.major || profile?.major,
    phone: phones.get(
      String(record.email || '')
        .trim()
        .toLowerCase()
    ),
    club: (record.memberClubNames || []).join('; ') || (record.membershipStatus === 'non_member' ? 'Not a member' : clubsOf(record.email))
  });
  const isCheckInOf = (event, record) =>
    record.clubId === event.clubId && (record.itemType || 'event') === event.itemType && record.eventRequestId === event.attendanceId;
  // The published events of these clubs, and every event or booth that has check-ins, with the number of check-ins.
  function activitiesOf(clubs, records, shared, within) {
    const events = clubs.flatMap(club =>
      reportingEvents(club)
        .filter(e => mayShow(shared, club.id, 'event', e.attendanceId) && within(e.date))
        .map(e => ({ ...e, clubId: club.id, clubName: club.name, itemType: 'event', verifiedCount: 0 }))
    );
    for (const record of records) {
      const club = clubs.find(c => c.id === record.clubId);
      if (
        !club ||
        !Number.isSafeInteger(record.eventRequestId) ||
        !mayShow(shared, record.clubId, record.itemType, record.eventRequestId) ||
        !within(record.eventDate)
      )
        continue;
      let event = events.find(e => isCheckInOf(e, record));
      if (!event) {
        const itemType = record.itemType || 'event';
        event = {
          key: `attendance:${itemType}:${record.eventRequestId}`,
          attendanceId: record.eventRequestId,
          index: -1,
          title: record.eventTitle,
          date: record.eventDate,
          startTime: record.eventTime || '',
          endTime: '',
          clubId: record.clubId,
          clubName: club.name,
          itemType,
          source: 'attendance',
          verifiedCount: 0
        };
        events.push(event);
      }
      event.verifiedCount++;
    }
    return events;
  }
  router.get(['/events', '/event-sheet.csv', '/event-sheet.xlsx'], async (req, res) => {
    if (
      !['president', 'supervisor', 'pr', 'sso', 'dean', 'admin', 'software_development', 'miu_events'].includes(req.downloadAccount.role) ||
      req.downloadAccount.granted?.attendance === false
    )
      return res.status(403).json({ message: 'Attendance sheet access denied.' });
    if (req.downloadAccount.role === 'miu_events' && req.query.clubId !== '0')
      return res.status(403).json({ message: 'University Events accounts can download MIU event attendance only.' });
    const audience = req.query.audience === 'all_students' ? 'all_students' : 'members';
    if (req.query.audience !== undefined && !['members', 'all_students'].includes(req.query.audience))
      return res.status(400).json({ message: 'Choose a valid attendance sheet.' });
    const allDates =
      req.query.period === 'all' && req.query.start === undefined && req.query.end === undefined && req.query.year === undefined;
    const range = boundaries(req.query),
      clubId = req.query.clubId;
    if (
      (req.query.period !== undefined && !allDates) ||
      (!allDates && !range) ||
      typeof clubId !== 'string' ||
      (clubId !== 'all' && !/^\d+$/.test(clubId))
    )
      return res.status(400).json({ message: 'Choose valid dates and a club.' });
    try {
      const shared = await sharedWith(req.downloadAccount, clubId);
      const clubs = await authorizedSources(req.downloadAccount, clubId, shared);
      if (clubId !== 'all' && !clubs.some(c => c.id === Number(clubId))) return res.status(403).json({ message: 'Club access denied.' });
      const selectedClubs = clubs.filter(c => clubId === 'all' || c.id === Number(clubId) || shared.has(c.id));
      const ids = selectedClubs.map(c => c.id);
      const audienceFilter =
        audience === 'all_students'
          ? { attendanceAudience: 'all_students' }
          : { $or: [{ attendanceAudience: 'members' }, { attendanceAudience: { $exists: false } }] };
      const records = await AttendanceRecord.find({ clubId: { $in: ids }, ...audienceFilter })
        .select('clubId itemType eventRequestId eventTitle eventDate eventTime attendanceAudience')
        .lean();
      const events = activitiesOf(
        selectedClubs,
        records,
        shared,
        date => allDates || (period(date, date) && date >= range.start && date <= range.end)
      );
      events.sort((a, b) => b.verifiedCount - a.verifiedCount || String(b.date).localeCompare(String(a.date)));
      if (req.path === '/events')
        return res.json({
          events,
          message: events.length
            ? ''
            : clubId === '0'
              ? allDates
                ? 'MIU has no published events in the connected database. Add an Event under MIU Posts; announcements are not events.'
                : 'MIU has no published events within the selected dates.'
              : 'No published events match this club and period.'
        });
      const event = events.find(e => e.clubId === Number(clubId) && e.key === req.query.eventKey);
      if (!event) return res.status(404).json({ message: 'Event not found in the selected club and period.' });
      if (event.source === 'attendance' && ContentRequest && event.attendanceId > 0 && event.clubId > 0) {
        const original = await ContentRequest.findOne({ clubId: event.clubId, id: event.attendanceId, type: event.itemType })
          .select('description location boothDescription boothLocation')
          .lean();
        event.description = original?.description || original?.boothDescription || '';
        event.location = original?.location || original?.boothLocation || '';
      }
      const sheet = req.query.sheet;
      if (!['registered', 'verified'].includes(sheet))
        return res.status(400).json({ message: 'Choose registered attendees or verified check-ins.' });
      let people;
      if (sheet === 'registered') {
        const records = await EventRegistration.find({ clubId: event.clubId, eventIndex: event.index, eventTitle: event.title })
          .select('name email eventIndex eventTitle eventRequestId')
          .lean();
        people = records.filter(
          r =>
            r.eventIndex === event.index &&
            r.eventTitle === event.title &&
            (r.eventRequestId == null || (event.key.startsWith('request:') && r.eventRequestId === event.attendanceId))
        );
      } else {
        const audienceFilter =
          audience === 'all_students' ? { attendanceAudience: 'all_students' } : { attendanceAudience: { $in: ['members', null] } };
        const records = await AttendanceRecord.find({
          clubId: event.clubId,
          eventRequestId: event.attendanceId,
          ...audienceFilter,
          ...(event.itemType === 'booth' ? { itemType: 'booth' } : { $or: [{ itemType: 'event' }, { itemType: { $exists: false } }] })
        })
          .select(
            'name email universityId major itemType eventRequestId eventTitle eventDate eventTime attendedAt checkedOutAt approvalStatus approvalHistory note attendanceAudience membershipStatus memberClubNames eventParticipation reverseAttendance +deviceHash'
          )
          .lean();
        people = records.filter(
          r =>
            r.eventRequestId === event.attendanceId &&
            (r.itemType || 'event') === event.itemType &&
            (event.attendanceId > 0 || (r.eventTitle === event.title && r.eventDate === event.date))
        );
      }
      // An event with nobody registered or checked in still downloads: the sheet has its headings
      // and the summary reports 0 records. The header tells the page to say so.
      if (!people.length) res.setHeader('X-Export-Empty', sheet);
      const emails = [
        ...new Set(
          people
            .map(p =>
              String(p.email || '')
                .trim()
                .toLowerCase()
            )
            .filter(Boolean)
        )
      ];
      const students = emails.length
        ? await StudentAccount.find({ email: { $in: emails } })
            .select('name email universityId major phone')
            .lean()
        : [];
      const profiles = new Map(students.map(s => [s.email.toLowerCase(), s]));
      const contacts = await contactsByEmail(emails, students),
        verified = sheet !== 'registered';
      const rows = [[...PERSON, ...EVENT_COLUMNS, ...(verified ? CHECK_IN_COLUMNS : [])]];
      const phoneChecks = verified
        ? await require('../attendance/attendance-device-check').deviceChecks(AttendanceRecord, people)
        : new Map();
      const activity = { clubId: event.clubId, itemType: event.itemType, eventRequestId: event.attendanceId };
      const endTime = (
        await require('../attendance/event-attendance-context').checkoutEndTimes([activity], {
          Club,
          UniversityContent,
          AttendanceActivityClosure
        })
      )(activity);
      people.sort((a, b) => String(a.name).localeCompare(String(b.name)));
      for (const person of people)
        rows.push([
          ...personCells(
            personOf(
              person,
              profiles.get(
                String(person.email || '')
                  .trim()
                  .toLowerCase()
              ),
              contacts
            )
          ),
          event.title,
          event.clubName,
          event.date,
          ...(verified
            ? checkInCells(
                { ...person, itemType: event.itemType, eventDate: person.eventDate || event.date },
                endTime,
                phoneChecks.get(person)
              )
            : [])
        ]);
      if (verified) addScannerClub(rows, people);
      if (req.path.endsWith('.xlsx')) {
        const buffer = await require('../attendance/attendance-workbook').attendanceWorkbook(rows, {
          event,
          sheet,
          people,
          period: range,
          attendanceAudience: audience
        });
        const filenamePrefix = audience === 'all_students' ? 'open-event-attendance' : `${sheet}-club-attendance`;
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${filenamePrefix}-${event.clubId}-${event.key.replace(/[^a-zA-Z0-9-]/g, '-')}.xlsx"`
        );
        return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from(buffer));
      }
      const filenamePrefix = audience === 'all_students' ? 'open-event-attendance' : `${sheet}-club-attendance`;
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filenamePrefix}-${event.clubId}-${event.key.replace(/[^a-zA-Z0-9-]/g, '-')}.csv"`
      );
      res.type('text/csv; charset=utf-8').send(csv(rows));
    } catch {
      res.status(503).json({ message: 'Could not prepare the event sheet. Please retry.' });
    }
  });
  // How many events each student actually attended (admin and PR only). Optional ?start=&end= or ?year=.
  router.get(['/student-attendance', '/student-attendance.xlsx'], async (req, res) => {
    if (!['admin', 'pr'].includes(req.downloadAccount.role))
      return res.status(403).json({ message: 'Only the admin and Public Relations can view student attendance.' });
    const filtered = req.query.year !== undefined || req.query.start !== undefined || req.query.end !== undefined;
    const range = filtered ? boundaries(req.query) : null;
    if (filtered && !range) return res.status(400).json({ message: 'Choose a valid year or start and end dates.' });
    try {
      const { buildStudentAttendance, studentAttendanceWorkbook, withScanners } = require('../attendance/student-attendance');
      const saved = await AttendanceRecord.find(range ? { eventDate: { $gte: range.start, $lte: range.end } } : {})
        .select(
          'clubId itemType eventRequestId eventTitle eventDate eventTime name email universityId major attendedAt checkedOutAt approvalStatus eventParticipation reverseAttendance'
        )
        .lean();
      const emails = [
        ...new Set(
          saved
            .flatMap(r => [r.email, r.reverseAttendance?.scannedBy])
            .map(email =>
              String(email || '')
                .trim()
                .toLowerCase()
            )
            .filter(Boolean)
        )
      ];
      const [clubs, students] = await Promise.all([
        Club.find({}).select('id name').lean(),
        StudentAccount.find({ email: { $in: emails } })
          .select('email name universityId major phone')
          .lean()
      ]);
      const { phones, clubsOf } = await contactsByEmail(emails, students);
      const profiles = new Map(students.map(s => [String(s.email).toLowerCase(), s])),
        records = withScanners(saved, email => profiles.has(email));
      for (const email of emails) profiles.set(email, { ...profiles.get(email), phone: phones.get(email) || '', club: clubsOf(email) });
      const endOf = await require('../attendance/event-attendance-context').checkoutEndTimes(records, {
        Club,
        UniversityContent,
        AttendanceActivityClosure
      });
      const report = buildStudentAttendance(records, new Map(clubs.map(c => [c.id, c.name])), profiles, endOf);
      if (req.path.endsWith('.xlsx')) {
        const buffer = await studentAttendanceWorkbook(report, range || {});
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="student-event-attendance${range ? `-${range.start}-to-${range.end}` : ''}.xlsx"`
        );
        return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from(buffer));
      }
      res.json(report);
    } catch {
      res.status(503).json({ message: 'Student attendance is temporarily unavailable. Please retry.' });
    }
  });
  // Every event of every club and MIU with who attended, one sheet for each event (Graduate Students page of the Admin, PR
  // and Dean). Optional ?start= and ?end=. Rejected check-ins are left out.
  router.get('/all-events.xlsx', async (req, res) => {
    if (!['admin', 'software_development', 'pr', 'dean'].includes(req.downloadAccount.role))
      return res.status(403).json({ message: 'Only the Admin, Public Relations and Dean of Student Life can download all events.' });
    const { start, end } = req.query;
    if ((start !== undefined && !period(start, start)) || (end !== undefined && !period(end, end)) || (start && end && start > end))
      return res.status(400).json({ message: 'Choose a valid first and last day.' });
    try {
      const clubs = await authorizedSources(req.downloadAccount, 'all');
      const saved = (
        await AttendanceRecord.find({})
          .select(
            'clubId itemType eventRequestId eventTitle eventDate eventTime name email universityId major attendedAt checkedOutAt approvalStatus studentAccountId reverseAttendance'
          )
          .lean()
      ).filter(r => r.approvalStatus !== 'rejected');
      const events = activitiesOf(
        clubs,
        saved,
        new Map(),
        date => (!start && !end) || (period(date, date) && (!start || date >= start) && (!end || date <= end))
      ).sort((a, b) => String(b.date).localeCompare(String(a.date)) || a.title.localeCompare(b.title));
      if (!events.length) return res.status(404).json({ message: 'There are no events in these days.' });
      // A check-in made under an earlier email belongs to the student's account of today.
      const linked = [
        ...new Set(
          saved
            .map(r => r.studentAccountId)
            .filter(Boolean)
            .map(String)
        )
      ];
      const owners = new Map(
        (linked.length
          ? await StudentAccount.find({ _id: { $in: linked } })
              .select('email')
              .lean()
          : []
        ).map(s => [String(s._id), s.email])
      );
      const emailOf = r =>
        String(owners.get(String(r.studentAccountId)) || r.email || '')
          .trim()
          .toLowerCase();
      const emails = [...new Set(saved.map(emailOf).filter(Boolean))];
      const students = emails.length
        ? await StudentAccount.find({ email: { $in: emails } })
            .select('email name universityId major phone')
            .lean()
        : [];
      const profiles = new Map(students.map(s => [s.email.toLowerCase(), s])),
        { phones, clubsOf } = await contactsByEmail(emails, students),
        graduated = await graduatedAmong(Graduate, emails);
      const { checkoutEndTimes } = require('../attendance/event-attendance-context'),
        endOf = await checkoutEndTimes(saved, { Club, UniversityContent, AttendanceActivityClosure });
      const attendeeOf = record => {
        const email = emailOf(record),
          profile = profiles.get(email);
        return [
          email,
          {
            name: profile?.name || record.name || email,
            universityId: profile?.universityId || record.universityId,
            email,
            phone: phones.get(email) || '',
            major: profile?.major || record.major || '',
            club: clubsOf(email),
            graduate: graduated.has(email),
            attendedAt: checkedInAt(record),
            checkedOutAt: record.checkedOutAt,
            stayed: stayLabel(record, endOf(record))
          }
        ];
      };
      const buffer = await require('./all-events-workbook').allEventsWorkbook(
        events.map(event => ({ ...event, people: [...new Map(saved.filter(r => isCheckInOf(event, r)).map(attendeeOf)).values()] })),
        start || end ? `${start ? `From ${start}` : ''}${end ? `${start ? ' to' : 'Until'} ${end}` : ''}` : undefined
      );
      if (!events.some(event => event.verifiedCount)) res.setHeader('X-Export-Empty', 'verified');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="all-events${start ? `-from-${start}` : ''}${end ? `-to-${end}` : ''}.xlsx"`
      );
      res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from(buffer));
    } catch (error) {
      console.error('All events download failed:', error.code || error.name, error.message);
      res.status(503).json({ message: 'The Excel file could not be prepared. Please try again.' });
    }
  });
  router.get('/:kind.:format', async (req, res) => {
    const kind = req.params.kind,
      account = req.downloadAccount;
    if (!['csv', 'xlsx'].includes(req.params.format)) return res.status(400).json({ message: 'Unsupported download format.' });
    const permitted =
      kind === 'reports'
        ? ['president', 'supervisor', 'dean', 'admin', 'software_development', 'miu_events']
        : kind === 'attendance'
          ? ['president', 'supervisor', 'pr', 'sso', 'dean', 'admin', 'software_development', 'miu_events']
          : [];
    if (!permitted.includes(account.role) || account.granted?.[kind] === false)
      return res.status(403).json({ message: 'You cannot download this data.' });
    const range = boundaries(req.query);
    if (!range) return res.status(400).json({ message: 'Choose a valid calendar year or explicit start/end dates.' });
    const clubId = req.query.clubId;
    if (account.role === 'miu_events' && clubId !== '0')
      return res.status(403).json({ message: 'University Events accounts can download MIU event data only.' });
    if (
      clubId !== undefined &&
      (typeof clubId !== 'string' ||
        (clubId !== 'all' && (!/^\d+$/.test(clubId) || !Number.isSafeInteger(Number(clubId)) || Number(clubId) < 0)))
    )
      return res.status(400).json({ message: 'Invalid club selection.' });
    try {
      const shared = kind === 'attendance' ? await sharedWith(account, clubId) : new Map();
      const clubs = await authorizedSources(account, clubId, shared);
      if (clubId && clubId !== 'all' && !clubs.some(c => c.id === Number(clubId)))
        return res.status(403).json({ message: 'Club download access denied.' });
      const selected = clubs.filter(c => !clubId || clubId === 'all' || c.id === Number(clubId) || shared.has(c.id));
      const ids = selected.map(c => c.id),
        names = new Map(selected.map(c => [c.id, c.name]));
      let rows;
      if (kind === 'attendance') {
        const records = await AttendanceRecord.find({
          clubId: { $in: ids },
          eventDate: { $gte: range.start, $lte: range.end },
          $or: [{ attendanceAudience: 'members' }, { attendanceAudience: { $exists: false } }]
        })
          .select(
            'clubId itemType eventRequestId eventTitle eventDate eventTime name email universityId major attendedAt checkedOutAt approvalStatus membershipStatus memberClubNames eventParticipation reverseAttendance +deviceHash'
          )
          .lean();
        const attendance = records.filter(r => period(r.eventDate, r.eventDate) && mayShow(shared, r.clubId, r.itemType, r.eventRequestId));
        const endOf = await require('../attendance/event-attendance-context').checkoutEndTimes(attendance, {
          Club,
          UniversityContent,
          AttendanceActivityClosure
        });
        const emails = [
          ...new Set(
            attendance
              .map(r =>
                String(r.email || '')
                  .trim()
                  .toLowerCase()
              )
              .filter(Boolean)
          )
        ];
        const students = emails.length
          ? await StudentAccount.find({ email: { $in: emails } })
              .select('email name universityId major phone')
              .lean()
          : [];
        const profiles = new Map(students.map(s => [s.email.toLowerCase(), s]));
        const contacts = await contactsByEmail(emails, students);
        rows = [[...PERSON, ...EVENT_COLUMNS, ...CHECK_IN_COLUMNS]];
        const phoneChecks = await require('../attendance/attendance-device-check').deviceChecks(AttendanceRecord, attendance);
        attendance.sort(
          (a, b) =>
            String(a.eventDate).localeCompare(String(b.eventDate)) ||
            String(a.eventTitle).localeCompare(String(b.eventTitle)) ||
            String(a.name).localeCompare(String(b.name))
        );
        for (const record of attendance)
          rows.push([
            ...personCells(
              personOf(
                record,
                profiles.get(
                  String(record.email || '')
                    .trim()
                    .toLowerCase()
                ),
                contacts
              )
            ),
            record.eventTitle,
            names.get(record.clubId),
            record.eventDate,
            ...checkInCells(record, endOf(record), phoneChecks.get(record))
          ]);
        addScannerClub(rows, attendance);
      } else {
        const [reports, registrations, attendance] = await Promise.all([
          Report.find({ clubId: { $in: ids } }).lean(),
          EventRegistration.find({ clubId: { $in: ids } })
            .select('clubId eventIndex eventTitle')
            .lean(),
          AttendanceRecord.find({ clubId: { $in: ids }, itemType: 'event' })
            .select('clubId eventRequestId itemType eventTitle eventDate')
            .lean()
        ]);
        rows = [
          [
            'Period start',
            'Period end',
            'Club',
            'Event key',
            'Event',
            'Event date',
            'Report status',
            ...fields,
            'Registered attendees',
            'Verified check-ins',
            'Submitted at',
            'Updated at',
            'Revision',
            'Report history'
          ]
        ];
        for (const club of selected)
          for (const event of reportingEvents(club).filter(e => period(e.date, e.date) && e.date >= range.start && e.date <= range.end)) {
            const report = reports.find(r => r.clubId === club.id && r.eventKey === event.key);
            const stats = statistics(
              event,
              registrations.filter(r => r.clubId === club.id),
              attendance.filter(r => r.clubId === club.id)
            );
            rows.push([
              range.start,
              range.end,
              club.name,
              event.key,
              event.title,
              event.date,
              report?.status || 'No report',
              ...fields.map(f => report?.[f] || ''),
              stats.registered === null ? 'Unavailable' : stats.registered,
              stats.verified === null ? 'Unavailable' : stats.verified,
              report?.submittedAt ? new Date(report.submittedAt).toISOString() : '',
              report?.updatedAt ? new Date(report.updatedAt).toISOString() : '',
              report?.revision || '',
              report ? JSON.stringify(report.history || []) : ''
            ]);
          }
      }
      if (req.params.format === 'xlsx') {
        if (kind === 'attendance') {
          const buffer = await require('../attendance/attendance-workbook').attendanceWorkbook(rows, { period: range });
          res.setHeader('Content-Disposition', `attachment; filename="attendance-${range.start}-to-${range.end}.xlsx"`);
          return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from(buffer));
        }
        const undated = selected.reduce((n, club) => n + eventsFor(club).filter(e => !period(e.date, e.date)).length, 0);
        const buffer = await require('./event-report-workbook').eventReportWorkbook(rows, range, undated);
        res.setHeader('Content-Disposition', `attachment; filename="event-reports-${range.start}-to-${range.end}.xlsx"`);
        return res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(Buffer.from(buffer));
      }
      res.setHeader('Content-Disposition', `attachment; filename="${kind}-${range.start}-to-${range.end}.csv"`);
      res.type('text/csv; charset=utf-8').send(csv(rows));
    } catch {
      res.status(503).json({ message: 'Download failed. No complete file could be generated; please retry.' });
    }
  });
  app.use('/api/report-downloads', router);
}
module.exports = { registerReportDownloads, csv, boundaries, scope };
