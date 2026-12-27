// The administrator's numbers: visitors, what the database holds, club views and events. Behind requireAdmin, like everything under /api/admin.
const { createVisitorDeviceCode } = require('../security/visitor-device');

function registerAdminAnalytics(app, deps) {
  const {
    databaseReady,
    requireLiveDatabase,
    getClubs,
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
  } = deps;

  app.get('/api/admin/visitor-analytics', async (req, res) => {
    if (!databaseReady()) {
      return res.status(503).json({ message: 'Visitor analytics are unavailable while the database is disconnected.' });
    }
    try {
      const activeSince = new Date(Date.now() - 5 * 60 * 1000);
      const [uniqueVisitors, uniqueIpAddresses, activeRecords] = await Promise.all([
        SiteVisitor.countDocuments(),
        SiteNetwork.countDocuments(),
        SiteVisitor.find({ lastSeenAt: { $gte: activeSince } })
          .select('visitorId deviceType deviceName browserName accountType accountEmail accountName accountLabel lastSeenAt')
          .sort({ lastSeenAt: -1 })
          .lean()
      ]);
      const presenceRecords = activeRecords.length
        ? await SiteVisitorPresence.find({
            visitorId: { $in: activeRecords.map(record => record.visitorId) },
            expiresAt: { $gt: new Date() }
          })
            .select('visitorId ipAddress')
            .lean()
        : [];
      const ipByVisitor = new Map(presenceRecords.map(record => [record.visitorId, record.ipAddress]));
      const peopleByIdentity = new Map();
      for (const record of activeRecords) {
        const accountType = record.accountType || 'guest';
        const accountEmail = String(record.accountEmail || '').toLowerCase();
        const identityKey = accountType !== 'guest' && accountEmail ? `account:${accountEmail}` : `guest:${record.visitorId}`;
        let person = peopleByIdentity.get(identityKey);
        if (!person) {
          const deviceCode = createVisitorDeviceCode(record.visitorId);
          person = {
            accountType,
            name: record.accountName || (accountType === 'guest' ? `Device ${deviceCode}` : 'Signed-in account'),
            email: accountEmail,
            label: record.accountLabel || (accountType === 'guest' ? 'Not signed in' : 'Signed in'),
            deviceType: record.deviceType || 'unknown',
            deviceName: record.deviceName || 'Unknown device',
            browserName: record.browserName || 'Unknown browser',
            deviceCode,
            ipAddress: ipByVisitor.get(record.visitorId) || '',
            lastSeenAt: record.lastSeenAt
          };
          peopleByIdentity.set(identityKey, person);
        }
      }
      const activePeople = [...peopleByIdentity.values()];
      const activeSignedInAccounts = activePeople.filter(person => person.accountType !== 'guest').length;
      const activeGuestVisitors = activePeople.length - activeSignedInAccounts;
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        uniqueVisitors,
        uniqueIpAddresses,
        activeVisitors: activePeople.length,
        activeSignedInAccounts,
        activeGuestVisitors,
        activePeople,
        activeWindowMinutes: 5
      });
    } catch (error) {
      console.error('Admin visitor analytics failed:', error.name);
      res.status(503).json({ message: 'Could not load visitor analytics right now.' });
    }
  });

  app.get('/api/admin/system/data-status', async (req, res) => {
    if (!databaseReady()) {
      return res.status(503).json({ message: 'The database is not connected. Live database totals are unavailable.' });
    }

    try {
      const [
        totalClubs,
        activeClubs,
        archivedClubs,
        clubContent,
        applicationsByStatus,
        contentByType,
        contentByStatus,
        attendanceByStatus,
        eventRegistrations,
        attendanceSessions,
        clubAccounts,
        studentAccounts,
        loginAttempts,
        auditLogs,
        siteSettings,
        adminAccounts,
        namedMemberProfiles,
        memberTotals,
        acceptedMemberProfiles
      ] = await Promise.all([
        Club.countDocuments(),
        Club.countDocuments({ $or: [{ archivedAt: null }, { archivedAt: { $exists: false } }] }),
        Club.countDocuments({ archivedAt: { $ne: null } }),
        Club.aggregate([
          {
            $group: {
              _id: null,
              events: { $sum: { $size: { $ifNull: ['$events', []] } } },
              booths: { $sum: { $size: { $ifNull: ['$booths', []] } } },
              posts: { $sum: { $size: { $ifNull: ['$posts', []] } } },
              sponsors: { $sum: { $size: { $ifNull: ['$sponsors', []] } } }
            }
          }
        ]),
        Application.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
        ContentRequest.aggregate([{ $group: { _id: '$type', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
        ContentRequest.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
        AttendanceRecord.aggregate([{ $group: { _id: '$approvalStatus', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
        EventRegistration.countDocuments(),
        AttendanceSession.countDocuments(),
        ClubAccount.countDocuments(),
        StudentAccount.countDocuments(),
        LoginAttempt.countDocuments(),
        AuditLog.countDocuments(),
        SiteSetting.countDocuments(),
        AdminAuthState.countDocuments(),
        Club.aggregate([{ $unwind: '$memberRoster' }, { $count: 'count' }]),
        Club.aggregate([{ $group: { _id: null, total: { $sum: { $ifNull: ['$members', 0] } } } }]),
        Application.countDocuments({ status: 'accepted' })
      ]);

      const countMap = rows => Object.fromEntries(rows.map(row => [row._id || 'unknown', row.count]));
      const embeddedContent = clubContent[0] || { events: 0, booths: 0, posts: 0, sponsors: 0 };
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        checkedAt: new Date().toISOString(),
        database: { connected: true, state: 'connected' },
        sections: [
          {
            title: 'Clubs and homepage',
            count: totalClubs,
            detail: `${activeClubs} active · ${archivedClubs} archived`,
            methods:
              'GET /api/clubs · GET/PUT /api/admin/homepage · POST /api/admin/clubs · PATCH /api/admin/clubs/:id · archive/restore/order routes'
          },
          {
            title: 'Club members',
            count: (namedMemberProfiles[0]?.count || 0) + acceptedMemberProfiles,
            detail: `${(memberTotals[0]?.total || 0) + acceptedMemberProfiles} total members across club rosters, including accepted applicants`,
            methods: 'GET /api/admin/club-members · GET/POST /api/club/members (club login required)'
          },
          {
            title: 'Applications',
            count: Object.values(countMap(applicationsByStatus)).reduce((sum, value) => sum + value, 0),
            detail:
              Object.entries(countMap(applicationsByStatus))
                .map(([key, value]) => `${key}: ${value}`)
                .join(' · ') || 'No applications',
            methods: 'GET /api/admin/applications · POST /api/applications · PATCH status · DELETE application'
          },
          {
            title: 'Events, booths, posts, and sponsors',
            count: Object.values(embeddedContent).reduce((sum, value) => sum + value, 0),
            detail: `Events ${embeddedContent.events} · booths ${embeddedContent.booths} · posts ${embeddedContent.posts} · sponsors ${embeddedContent.sponsors}; ${Object.values(countMap(contentByType)).reduce((sum, value) => sum + value, 0)} workflow requests`,
            methods: 'GET /api/clubs · GET/POST /api/club/content · POST event/feed/sponsor/booth · PUT/DELETE content item'
          },
          {
            title: 'Content approval workflow',
            count: Object.values(countMap(contentByStatus)).reduce((sum, value) => sum + value, 0),
            detail:
              Object.entries(countMap(contentByStatus))
                .map(([key, value]) => `${key}: ${value}`)
                .join(' · ') || 'No requests',
            methods:
              'GET /api/committee/requests · POST /api/committee/requests/:id/action · Entry Permits: Public Relations → Security Office → Dean of Student Life; other content: Public Relations → English → Dean of Student Life'
          },
          {
            title: 'Event attendance',
            count: await AttendanceRecord.countDocuments(),
            detail: `${attendanceSessions} QR sessions · ${eventRegistrations} event registrations · ${
              Object.entries(countMap(attendanceByStatus))
                .map(([key, value]) => `${key}: ${value}`)
                .join(' · ') || 'no review records'
            }`,
            methods:
              'GET /api/club/attendance-events · POST /api/club/attendance-sessions · POST /api/attendance/:token · GET attendance records/reviews · POST approval'
          },
          {
            title: 'Accounts and sign-in',
            count: clubAccounts + studentAccounts + adminAccounts,
            detail: `${clubAccounts} club/committee · ${studentAccounts} student · ${adminAccounts} admin accounts`,
            methods: 'POST /api/admin/login · POST /api/auth/login · POST /api/student-auth/google · session checks'
          },
          { title: 'Security', count: loginAttempts, detail: `${loginAttempts} login protection records`, methods: 'login rate limits' },
          {
            title: 'Site settings and audit log',
            count: siteSettings + auditLogs,
            detail: `${siteSettings} settings records · ${auditLogs} audit records`,
            methods: 'GET /api/admin/homepage · administrative changes'
          }
        ]
      });
    } catch (error) {
      console.error('Admin data status check failed:', error.name);
      res.status(503).json({ message: 'Could not read all database sections. Refresh to try again.' });
    }
  });

  app.get('/api/admin/club-views', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!requireLiveDatabase(res)) return;
    try {
      const viewsOf = await viewCounts.read();
      res.json(getClubs().map(club => ({ clubId: Number(club.id), name: club.name, views: viewsOf('clubs', club.id) })));
    } catch (error) {
      console.error('Club views could not be read:', error.name);
      res.status(503).json({ message: 'Could not load club views right now.' });
    }
  });

  app.get('/api/admin/event-analytics', async (req, res) => {
    if (!databaseReady()) {
      return res.status(503).json({ message: 'Live database analytics are unavailable while the database is disconnected.' });
    }
    try {
      const [clubRecords, registrations, attendance, studentInterests, viewsOf] = await Promise.all([
        Club.find({ archivedAt: null }).select('id name events').sort({ name: 1 }).lean(),
        EventRegistration.find({}).select('clubId eventIndex eventTitle').lean(),
        AttendanceRecord.find({ itemType: 'event' }).select('clubId eventRequestId eventTitle').lean(),
        StudentInterest.find({}).select('clubId eventIndex registered').lean(),
        viewCounts.read()
      ]);
      const registrationCounts = new Map();
      for (const registration of registrations) {
        const key = `${Number(registration.clubId)}:${Number(registration.eventIndex)}`;
        registrationCounts.set(key, (registrationCounts.get(key) || 0) + 1);
      }
      const attendanceCounts = new Map();
      for (const record of attendance) {
        const clubId = Number(record.clubId);
        const titleKey = `${clubId}:${String(record.eventTitle || '')
          .trim()
          .toLocaleLowerCase()}`;
        attendanceCounts.set(titleKey, (attendanceCounts.get(titleKey) || 0) + 1);
        const requestId = Number(record.eventRequestId);
        if (requestId > 0) {
          const requestKey = `${clubId}:request:${requestId}`;
          attendanceCounts.set(requestKey, (attendanceCounts.get(requestKey) || 0) + 1);
        }
      }
      const studentInterestCounts = new Map();
      const studentRegistrationCounts = new Map();
      for (const interest of studentInterests) {
        const key = `${Number(interest.clubId)}:${Number(interest.eventIndex)}`;
        studentInterestCounts.set(key, (studentInterestCounts.get(key) || 0) + 1);
        if (interest.registered) studentRegistrationCounts.set(key, (studentRegistrationCounts.get(key) || 0) + 1);
      }
      const events = clubRecords.flatMap(club =>
        (Array.isArray(club.events) ? club.events : []).map((event, eventIndex) => {
          const title = String(event.title || 'Untitled event');
          const eventKey = `${Number(club.id)}:${eventIndex}`;
          const requestId = Number(event.requestId);
          const checkIns =
            requestId > 0
              ? attendanceCounts.get(`${Number(club.id)}:request:${requestId}`) || 0
              : attendanceCounts.get(`${Number(club.id)}:${title.trim().toLocaleLowerCase()}`) || 0;
          return {
            clubId: Number(club.id),
            clubName: club.name || 'Club',
            eventIndex,
            title,
            date: String(event.date || ''),
            views: viewsOf('events', requestId > 0 ? `${Number(club.id)}:request:${requestId}` : `${Number(club.id)}:${eventIndex}`),
            registrations: registrationCounts.get(eventKey) || 0,
            studentInterest: studentInterestCounts.get(eventKey) || 0,
            studentRegistrations: studentRegistrationCounts.get(eventKey) || 0,
            checkIns
          };
        })
      );
      res.setHeader('Cache-Control', 'no-store');
      const totals = events.reduce(
        (total, event) => ({
          views: total.views + event.views,
          registrations: total.registrations + event.registrations,
          checkIns: total.checkIns + event.checkIns
        }),
        { views: 0, registrations: 0, checkIns: 0 }
      );
      totals.studentsInterested = new Set(studentInterests.map(interest => interest.studentEmail)).size;
      res.json({
        totals,
        events: events.sort((a, b) => b.views - a.views || b.registrations - a.registrations || a.title.localeCompare(b.title))
      });
    } catch (error) {
      console.error('Admin event analytics failed:', error.name);
      res.status(503).json({ message: 'Could not load event analytics right now.' });
    }
  });
}

module.exports = { registerAdminAnalytics };
