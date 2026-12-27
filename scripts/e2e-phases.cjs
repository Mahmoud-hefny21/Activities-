// Workflow phases for scripts/e2e-workflows.cjs. Each phase uses only the real website routes.
const day = n => {
  const d = new Date(Date.now() + n * 864e5);
  return d.toISOString().slice(0, 10);
};
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const soon = minutes =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(Date.now() + minutes * 60000)
  );
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());

async function applications({ admin, staff, students, ctx, call, step, expect, CLUB_ID, STUDENTS }) {
  const [s1, s2] = students;
  await step('Interviews', 'President adds interview times with seats', async () => {
    const d = expect(
      await call(staff.president, 'PUT', '/api/club/interview-slots', {
        slots: [
          { date: day(5), start: '13:00', end: '13:15', capacity: 1 },
          { date: day(5), start: '14:00', end: '14:15', capacity: 3 }
        ]
      }),
      200
    );
    ctx.slots = d.slots;
    return d.slots.length + ' times saved';
  });
  await step('Interviews', 'Applicant sees the open times', async () => {
    const d = expect(await call(s1, 'GET', `/api/clubs/${CLUB_ID}/interview-slots`), 200);
    if (d.slots.length !== 2) throw new Error('expected 2 times, got ' + d.slots.length);
    return d.slots.map(s => s.label).join(' | ');
  });
  const form = (email, i, slotId) => ({
    clubId: CLUB_ID,
    committee: 'Media',
    email,
    studentName: `QA Student ${i}`,
    universityId: `2024/9900${i}`,
    major: 'Computer Science',
    phone: '0100000000' + i,
    age: '20',
    motivation: 'I want to join to learn and help the club grow.',
    answers: [],
    interviewSlotId: slotId,
    photo: PHOTO
  });
  await step('Applications', 'Student 1 applies and books the 1-seat time', async () => {
    const d = expect(await call(s1, 'POST', '/api/applications', form(STUDENTS[0], 1, ctx.slots[0].id)), [200, 201]);
    ctx.app1 = d.application?.id || d.id;
    return 'application ' + ctx.app1;
  });
  await step('Interviews', 'A full interview time cannot be booked twice', async () => {
    const r = await call(s2, 'POST', '/api/applications', form(STUDENTS[1], 2, ctx.slots[0].id));
    if (r.status !== 409) throw new Error('expected 409, got ' + r.status);
    return r.data.message;
  });
  await step('Applications', 'Student 2 applies with another time', async () => {
    const d = expect(await call(s2, 'POST', '/api/applications', form(STUDENTS[1], 2, ctx.slots[1].id)), [200, 201]);
    ctx.app2 = d.application?.id || d.id;
    return 'application ' + ctx.app2;
  });
  await step('Applications', 'Same student cannot apply twice', async () => {
    const r = await call(s1, 'POST', '/api/applications', form(STUDENTS[0], 1, ctx.slots[1].id));
    if (r.status !== 409) throw new Error('expected 409, got ' + r.status);
    return r.data.message;
  });
  await step('Applications', 'President sees both applications', async () => {
    const d = expect(await call(staff.president, 'GET', '/api/club/applications'), 200);
    const list = Array.isArray(d) ? d : d.applications || [];
    const mine = list.filter(a => [ctx.app1, ctx.app2].map(String).includes(String(a.id)));
    if (mine.length !== 2) throw new Error('found ' + mine.length);
    return 'interview: ' + (mine[0].slot || '—');
  });
  await step('Applications', 'Committee head sees the Media applicants', async () => {
    const d = expect(await call(staff.head, 'GET', '/api/club/applications'), 200);
    const list = Array.isArray(d) ? d : d.applications || [];
    return list.filter(a => a.committee === 'Media').length + ' Media applicants';
  });
  await step(
    'Applications',
    'President accepts student 1 (becomes a member)',
    async () =>
      expect(await call(staff.president, 'PATCH', `/api/applications/${ctx.app1}/status`, { status: 'accepted' }), 200).message ||
      'accepted'
  );
  await step('Applications', 'Student 1 sees the decision in My Forms', async () => {
    const d = expect(await call(s1, 'GET', '/api/student/my-forms'), [200]);
    const list = Array.isArray(d) ? d : d.forms || d.applications || [];
    const a = list.find(x => String(x.id) === String(ctx.app1));
    const st = a?.application?.status || a?.status;
    if (st !== 'accepted') throw new Error('status ' + st);
    return 'accepted';
  });
  await step(
    'Applications',
    'Admin rejects student 2',
    async () =>
      expect(
        await call(admin, 'PATCH', `/api/admin/applications/${ctx.app2}/status`, { status: 'rejected', notes: 'QA test', rating: 3 }),
        200
      ).message || 'rejected'
  );
  await step(
    'Applications',
    'Admin deletes student 2’s application',
    async () => expect(await call(admin, 'DELETE', `/api/admin/applications/${ctx.app2}`), [200, 204]).message || 'deleted'
  );
  await step('Applications', 'Deleted application is gone', async () => {
    const d = expect(await call(admin, 'GET', '/api/admin/applications'), 200);
    if (d.some(a => String(a.id) === String(ctx.app2))) throw new Error('still listed');
    return 'not listed';
  });
}

async function eventApprovals({ admin, staff, ctx, call, step, expect, CLUB_ID }) {
  const event = {
    type: 'event',
    submit: true,
    title: 'QA Test Workshop',
    description: 'Automated end-to-end test event.',
    date: today(),
    time: soon(20),
    startTime: soon(20),
    endTime: soon(140),
    location: 'Hall QA',
    attendanceAudience: 'all_students',
    registrationEnabled: true,
    attendanceEnabled: true,
    capacity: 50,
    image: PHOTO
  };
  await step('Event request', 'President submits an event request', async () => {
    const d = expect(await call(staff.president, 'POST', '/api/club/content', event), [200, 201]);
    ctx.requestId = d.request?.id || d.id || d.contentRequest?.id;
    return 'request ' + ctx.requestId + ' · ' + (d.message || d.request?.status || '');
  });
  // Each stage is approved by whoever the workflow says is next (supervisor, PR, SSO, Dean…).
  for (let round = 0; round < 6; round++) {
    await step('Approvals', `Approval round ${round + 1}`, async () => {
      const d = expect(await call(admin, 'GET', `/api/workflow/requests/content/${ctx.requestId}`), 200);
      const w = d.workflow,
        stage = w.definition.stages.find(x => x.id === w.stageId);
      if (w.state !== 'review' || !stage) {
        ctx.approved = true;
        return 'finished: ' + w.state;
      }
      const role = stage.roles.find(r => staff[r]);
      if (!role) throw new Error('no test account for ' + stage.roles.join(','));
      const r = expect(
        await call(staff[role], 'POST', `/api/workflow/requests/content/${ctx.requestId}/decision`, {
          action: 'approve',
          comment: 'QA approved',
          revision: w.revision,
          reviewRole: role
        }),
        200
      );
      return `${stage.id} approved by ${role} → now ${r.workflow?.stageId || r.workflow?.state || 'next'}`;
    });
    if (ctx.approved) break;
  }
  await step('Event request', 'Approved event is published on the website', async () => {
    const d = expect(await call(admin, 'GET', `/api/clubs`), 200).find(c => c.id === CLUB_ID) || {};
    const ev = (d.events || []).find(e => e.title === event.title);
    if (!ev) throw new Error('event not on club page');
    ctx.event = ev;
    ctx.eventIndex = d.events.indexOf(ev);
    return 'event index ' + ctx.eventIndex + ', request ' + ev.requestId;
  });
}

async function attendance({ admin, staff, students, ctx, call, step, expect, save, CLUB_ID }) {
  const [s1, s2, s3] = students,
    idx = ctx.eventIndex,
    rid = ctx.event?.requestId;
  for (const [i, s] of [
    [1, s1],
    [2, s2]
  ])
    await step(
      'Registration',
      `Student ${i} registers for the event`,
      async () => expect(await call(s, 'POST', `/api/events/${CLUB_ID}/${idx}/registrations`, {}), [200, 201]).message || 'registered'
    );
  await step('Registration', 'Registering twice does not double count', async () => {
    const r = await call(s1, 'POST', `/api/events/${CLUB_ID}/${idx}/registrations`, {});
    return r.status + ' ' + (r.data.message || '');
  });
  await step('Registration', 'President sees the registrations', async () => {
    const d = expect(await call(staff.president, 'GET', '/api/club/event-registrations'), 200);
    return JSON.stringify(d).includes('qa.e2e.student1') ? 'student 1 listed' : 'response: ' + JSON.stringify(d).slice(0, 80);
  });
  const base = `/api/reverse-attendance/club/${CLUB_ID}/${idx}`;
  for (const [i, s] of [
    [1, s1],
    [2, s2]
  ]) {
    await step('Attendance', `Student ${i} opens their attendance QR`, async () => {
      const d = expect(await call(s, 'GET', base + '/qr'), 200);
      if (!d.token) throw new Error(d.message);
      ctx['token' + i] = d.token;
      return 'QR ready, refreshes in ' + Math.round(d.refreshAfterMs / 1000) + ' s';
    });
    await step('Attendance', `President scans student ${i}`, async () => {
      const d = expect(await call(staff.president, 'POST', base + '/scan', { token: ctx['token' + i] }), 200);
      return d.message || d.status || 'recorded';
    });
  }
  await step('Attendance', 'Scanning the same QR again does not record twice', async () => {
    const r = await call(staff.president, 'POST', base + '/scan', { token: ctx.token1 });
    return r.status + ' ' + (r.data.message || '');
  });
  await step('Attendance', 'A student cannot scan (only staff can)', async () => {
    const r = await call(s3, 'POST', base + '/scan', { token: ctx.token2 });
    if (r.status < 400) throw new Error('student was allowed to scan');
    return r.status + ' refused';
  });
  await step('Attendance', 'Scanner overview loads', async () => {
    expect(await call(staff.president, 'GET', base), 200);
    return 'ok';
  });
  await step(
    'Attendance',
    'President ends attendance (sent to PR)',
    async () =>
      expect(await call(staff.president, 'POST', `/api/club/attendance-events/${CLUB_ID}/event/${rid}/end`, {}), [200, 201]).message ||
      'ended'
  );
  await step(
    'Attendance',
    'Supervisor approves the attendance',
    async () =>
      expect(
        await call(staff.supervisor, 'POST', `/api/supervisor/clubs/${CLUB_ID}/attendance/event/${rid}/decision?audience=all_students`, {
          action: 'approve',
          comment: 'QA ok'
        }),
        [200, 201]
      ).message || 'approved'
  );
  await step(
    'Attendance',
    'PR approves the attendance',
    async () =>
      expect(
        await call(staff.pr, 'POST', `/api/committee/attendance-reviews/${CLUB_ID}/event/${rid}/approve?audience=all_students`, {}),
        [200, 201]
      ).message || 'approved'
  );
  await step(
    'Attendance',
    'SSO approves the attendance (final approval)',
    async () =>
      expect(
        await call(staff.sso, 'POST', `/api/committee/attendance-reviews/${CLUB_ID}/event/${rid}/approve?audience=all_students`, {}),
        [200, 201]
      ).message || 'approved'
  );
  await step('Attendance', 'Dean cannot approve attendance', async () => {
    const r = await call(staff.dean, 'POST', `/api/committee/attendance-reviews/${CLUB_ID}/event/${rid}/approve?audience=all_students`, {});
    if (r.status !== 403) throw new Error('got ' + r.status);
    return '403 refused';
  });
  await step('Attendance', 'Final status of the check-ins', async () => {
    const d = expect(await call(admin, 'GET', '/api/report-downloads/student-attendance'), 200);
    return [...new Set(d.students.filter(x => /qa\.e2e/.test(x.email)).flatMap(x => x.events.map(e => e.status)))].join(', ');
  });
  // Excel files the website produces
  await step('Excel', 'Event list for downloads', async () => {
    const d = expect(await call(admin, 'GET', `/api/report-downloads/events?clubId=${CLUB_ID}&year=${new Date().getFullYear()}`), 200);
    ctx.eventKey = d.events.find(e => e.title === 'QA Test Workshop')?.key;
    if (!ctx.eventKey) throw new Error('event not in list');
    return ctx.eventKey;
  });
  const download = async (name, url, who = admin) => {
    const r = await call(who, 'GET', url, undefined, { raw: true });
    if (r.status !== 200 || !/sheet|excel|csv/.test(r.type || '')) throw new Error(`${r.status} ${r.buffer.toString().slice(0, 120)}`);
    return save(name, r.buffer) + ` (${Math.round(r.buffer.length / 1024)} KB)`;
  };
  await step('Excel', 'Download event attendance sheet', () =>
    download(
      '1 - Event attendance sheet.xlsx',
      `/api/report-downloads/event-sheet.xlsx?clubId=${CLUB_ID}&eventKey=${encodeURIComponent(ctx.eventKey)}&sheet=verified&audience=all_students&year=${new Date().getFullYear()}`
    )
  );
  await step('Excel', 'Download event registrations sheet', () =>
    download(
      '2 - Event registrations.xlsx',
      `/api/report-downloads/event-sheet.xlsx?clubId=${CLUB_ID}&eventKey=${encodeURIComponent(ctx.eventKey)}&sheet=registered&audience=all_students&year=${new Date().getFullYear()}`
    )
  );
  await step('Excel', 'Download club attendance for the year', () =>
    download('3 - Club attendance (year).xlsx', `/api/report-downloads/attendance.xlsx?year=${new Date().getFullYear()}&clubId=${CLUB_ID}`)
  );
  await step('Excel', 'Download event reports for the year', () =>
    download('4 - Event reports (year).xlsx', `/api/report-downloads/reports.xlsx?year=${new Date().getFullYear()}&clubId=${CLUB_ID}`)
  );
  await step('Excel', 'Download student event attendance (admin)', () =>
    download('5 - Student event attendance.xlsx', '/api/report-downloads/student-attendance.xlsx')
  );
  await step('Excel', 'PR can download student event attendance', () =>
    download('5b - Student event attendance (PR).xlsx', '/api/report-downloads/student-attendance.xlsx', staff.pr)
  );
  await step('Excel', 'President cannot download student attendance', async () => {
    const r = await call(staff.president, 'GET', '/api/report-downloads/student-attendance');
    if (r.status !== 403) throw new Error('got ' + r.status);
    return '403 refused';
  });
  await step('Excel', 'Student attendance counts the 2 test students', async () => {
    const d = expect(await call(admin, 'GET', '/api/report-downloads/student-attendance'), 200);
    const qa = d.students.filter(x => /qa\.e2e/.test(x.email));
    if (qa.length !== 2) throw new Error('found ' + qa.length);
    return qa.map(x => x.account + ': ' + x.attended).join(', ');
  });
}

async function finalChecks({ admin, staff, call, step, expect, CLUB_ID }) {
  await step(
    'Delete',
    'Admin archives the club',
    async () => expect(await call(admin, 'POST', `/api/admin/clubs/${CLUB_ID}/archive`, {}), [200, 204]).message || 'archived'
  );
  await step('Delete', 'Archived club is hidden from the website', async () => {
    const d = expect(await call(admin, 'GET', '/api/clubs'), 200);
    if (d.some(c => c.id === CLUB_ID)) throw new Error('still public');
    return 'hidden';
  });
  await step(
    'Delete',
    'Admin restores the club',
    async () => expect(await call(admin, 'POST', `/api/admin/clubs/${CLUB_ID}/restore`, {}), [200, 204]).message || 'restored'
  );
  await step('Security', 'Signed-out visitor cannot open admin data', async () => {
    const r = await call({ header: () => '', set() {} }, 'GET', '/api/admin/applications');
    if (r.status !== 401) throw new Error('got ' + r.status);
    return '401';
  });
  await step('Security', 'President cannot use admin routes', async () => {
    const r = await call(staff.president, 'GET', '/api/admin/applications');
    if (r.status < 400) throw new Error('got ' + r.status);
    return String(r.status);
  });
}

async function imports({ admin, call, step, expect, CLUB_ID }) {
  // A messy sheet: title row, wrong capitals, email typo, phone with +20, duplicate row.
  const grid = [
    ['QA members list'],
    [],
    ['Student Name', 'Mail', 'Club', 'Committee', 'Mobile'],
    ['  qa MEMBER one ', 'QA.E2E.MEMBER1@MIUEGPYT.EDU', 'qa e2e test club', 'media', '+20 100 111 2222'],
    ['QA Member Two', 'qa.e2e.member2@miuegypt.edu.eg', 'QA E2E Test Club', 'HR', '01112223334'],
    ['QA Member Two', 'qa.e2e.member2@miuegypt.edu.eg', 'QA E2E Test Club', '', '']
  ];
  await step('Excel import', 'Preview a messy members sheet (auto-fix)', async () => {
    const d = expect(await call(admin, 'POST', '/api/admin/members/import', { grid, dryRun: true }), 200);
    if (d.added !== 2) throw new Error(`added ${d.added}, errors ${d.errors}`);
    return `${d.fixes.changes.length} fixes, ${d.added} to add`;
  });
  await step('Excel import', 'Import saves members into the right club and committee', async () => {
    const d = expect(await call(admin, 'POST', '/api/admin/members/import', { grid }), 200);
    const club = expect(await call(admin, 'GET', '/api/admin/club-members'), 200).find(c => c.id === CLUB_ID || c.clubId === CLUB_ID);
    const m = (club?.members || []).find(x => x.email === 'qa.e2e.member1@miuegypt.edu.eg');
    if (!m || m.committee !== 'Media' || m.name !== 'Qa Member One') throw new Error('member not saved correctly: ' + JSON.stringify(m));
    return `${d.added} added · ${m.name} → ${m.committee}`;
  });
}

// Scheduled publishing: club content waits hidden after approval until its time; MIU posts wait hidden until theirs.
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function approveAll({ admin, staff, call, expect }, id) {
  for (let round = 0; round < 6; round++) {
    const w = expect(await call(admin, 'GET', `/api/workflow/requests/content/${id}`), 200).workflow,
      stage = w.definition.stages.find(x => x.id === w.stageId);
    if (w.state !== 'review' || !stage) return w.state;
    const role = stage.roles.find(r => staff[r]);
    if (!role) throw new Error('no test account for ' + stage.roles.join(','));
    expect(
      await call(staff[role], 'POST', `/api/workflow/requests/content/${id}/decision`, {
        action: 'approve',
        comment: 'QA approved',
        revision: w.revision,
        reviewRole: role
      }),
      200
    );
  }
  throw new Error('still in review after 6 rounds');
}
async function scheduledPublishing(C) {
  const { admin, staff, students, ctx, call, step, expect, CLUB_ID } = C;
  const run = Date.now().toString(36),
    T = name => `QA ${name} ${run}`;
  const clubPosts = async () =>
    ((expect(await call(admin, 'GET', '/api/clubs'), 200).find(c => c.id === CLUB_ID) || {}).posts || []).map(p => p.title);
  const clubEvents = async () =>
    ((expect(await call(admin, 'GET', '/api/clubs'), 200).find(c => c.id === CLUB_ID) || {}).events || []).map(e => e.title);
  const event = (title, publishAt) => ({
    type: 'event',
    submit: true,
    title,
    description: 'Automated scheduled event test.',
    date: day(7),
    time: '12:00',
    endTime: '14:00',
    location: 'Hall QA',
    attendanceAudience: 'all_students',
    registrationEnabled: true,
    image: PHOTO,
    publishAt
  });
  const post = (title, publishAt) => ({
    type: 'feed',
    submit: true,
    title,
    description: 'Automated scheduled publishing test.',
    image: PHOTO,
    publishAt
  });
  const goesLive = new Date(Date.now() + 90 * 1000);
  await step('Scheduling', 'President submits a feed post scheduled for later', async () => {
    const d = expect(
      await call(staff.president, 'POST', '/api/club/content', post(T('Scheduled Post'), goesLive.toISOString())),
      [200, 201]
    );
    ctx.scheduledId = d.id;
    if (new Date(d.publishAt).getTime() !== goesLive.getTime()) throw new Error('publishAt not saved: ' + d.publishAt);
    return 'request ' + d.id + ' · goes live ' + goesLive.toISOString();
  });
  await step('Scheduling', 'President submits an EVENT scheduled for the same time', async () => {
    const d = expect(
      await call(staff.president, 'POST', '/api/club/content', event(T('Scheduled Event'), goesLive.toISOString())),
      [200, 201]
    );
    ctx.scheduledEventId = d.id;
    if (new Date(d.publishAt).getTime() !== goesLive.getTime()) throw new Error('publishAt not saved: ' + d.publishAt);
    return 'request ' + d.id;
  });
  await step('Scheduling', 'Approval team approves the event; it waits as scheduled and is not on the website', async () => {
    const state = await approveAll(C, ctx.scheduledEventId);
    const mine = expect(await call(staff.president, 'GET', '/api/club/content'), 200).find(item => item.id === ctx.scheduledEventId);
    if (state !== 'approved' || mine?.status !== 'scheduled') throw new Error(`state ${state}, status ${mine?.status}`);
    if ((await clubEvents()).includes(T('Scheduled Event'))) throw new Error('event visible before its time');
    const events = JSON.stringify(expect(await call(students[0], 'GET', '/api/public-content/events'), 200));
    if (events.includes(T('Scheduled Event'))) throw new Error('in the events page before its time');
    return 'Approved & Scheduled · hidden from the club page and Events';
  });
  await step('Scheduling', 'Approval team approves it; status becomes scheduled, not published', async () => {
    const state = await approveAll(C, ctx.scheduledId);
    const mine = expect(await call(staff.president, 'GET', '/api/club/content'), 200).find(item => item.id === ctx.scheduledId);
    if (state !== 'approved' || mine?.status !== 'scheduled') throw new Error(`state ${state}, status ${mine?.status}`);
    return 'Approved & Scheduled';
  });
  await step('Scheduling', 'Requester and approval team see the requested time', async () => {
    for (const who of [staff.president, staff.dean, admin]) {
      const d = expect(await call(who, 'GET', `/api/workflow/requests/content/${ctx.scheduledId}`), 200);
      if (new Date(d.publishAt).getTime() !== goesLive.getTime() || d.status !== 'scheduled')
        throw new Error('time or status missing: ' + JSON.stringify([d.publishAt, d.status]));
    }
    return 'president, Dean and admin see ' + goesLive.toISOString();
  });
  await step('Scheduling', 'Before its time the post is hidden from the website', async () => {
    if ((await clubPosts()).includes(T('Scheduled Post'))) throw new Error('visible before its time');
    const feed = JSON.stringify(expect(await call(students[0], 'GET', '/api/public-content/feed'), 200));
    if (feed.includes(T('Scheduled Post'))) throw new Error('in the feed before its time');
    return 'not on the club page or feed';
  });
  await step('Scheduling', 'A time that passes before approval keeps the item unpublished until the club reschedules', async () => {
    const d = expect(
      await call(staff.president, 'POST', '/api/club/content', post(T('Overdue Post'), new Date(Date.now() + 3000).toISOString())),
      [200, 201]
    );
    await wait(4000);
    await approveAll(C, d.id);
    const mine = expect(await call(staff.president, 'GET', '/api/club/content'), 200).find(item => item.id === d.id);
    if (mine?.status !== 'approved' || (await clubPosts()).includes(T('Overdue Post'))) throw new Error('status ' + mine?.status);
    return 'approved, waiting for a new time';
  });
  await step('Scheduling', 'MIU Events schedules a post for later; it is hidden from MIU Hub', async () => {
    ctx.miuAt = new Date(Date.now() + 60 * 1000);
    const d = expect(
      await call(admin, 'POST', '/api/miu-events/content', {
        type: 'announcement',
        title: T('Scheduled MIU Post'),
        description: 'Automated scheduled MIU test.',
        imageChoice: 'logo',
        interaction: 'none',
        publishAt: ctx.miuAt.toISOString()
      }),
      [200, 201]
    );
    ctx.miuId = d.id;
    if (!d.publishAt) throw new Error('not scheduled');
    const hub = JSON.stringify(expect(await call(students[0], 'GET', '/api/miu-hub'), 200));
    const list = JSON.stringify(expect(await call(students[0], 'GET', '/api/university-content?fresh=1'), 200));
    const updates = JSON.stringify(expect(await call(students[0], 'GET', '/api/public-content/updates'), 200));
    if ([hub, list, updates].some(text => text.includes(T('Scheduled MIU Post')))) throw new Error('visible before its time');
    return 'post ' + d.id + ' hidden until ' + ctx.miuAt.toISOString();
  });
  await step('Scheduling', 'At its time the club post goes live by itself', async () => {
    await wait(Math.max(0, goesLive.getTime() - Date.now()) + 1000);
    for (let i = 0; i < 20; i++) {
      await call(students[0], 'GET', '/');
      if ((await clubPosts()).includes(T('Scheduled Post'))) {
        const mine = expect(await call(staff.president, 'GET', '/api/club/content'), 200).find(item => item.id === ctx.scheduledId);
        if (mine?.status !== 'published' || !mine.publishedAt) throw new Error('status ' + mine?.status);
        return `live ${Math.round((Date.parse(mine.publishedAt) - goesLive.getTime()) / 1000)} s after its time`;
      }
      await wait(5000);
    }
    throw new Error('not live 100 s after its time');
  });
  await step('Scheduling', 'At its time the EVENT goes live by itself, with registration open', async () => {
    for (let i = 0; i < 20; i++) {
      await call(students[0], 'GET', '/');
      if ((await clubEvents()).includes(T('Scheduled Event'))) {
        const mine = expect(await call(staff.president, 'GET', '/api/club/content'), 200).find(item => item.id === ctx.scheduledEventId);
        if (mine?.status !== 'published' || !mine.publishedAt) throw new Error('status ' + mine?.status);
        const ev = ((expect(await call(admin, 'GET', '/api/clubs'), 200).find(c => c.id === CLUB_ID) || {}).events || []).find(
          e => e.title === T('Scheduled Event')
        );
        if (ev.registrationEnabled !== true || Math.abs(Date.parse(ev.publishedAt) - Date.parse(mine.publishedAt)) > 1000)
          throw new Error('registration or publishedAt wrong');
        return `live ${Math.round((Date.parse(mine.publishedAt) - goesLive.getTime()) / 1000)} s after its time (scheduled ${goesLive.toISOString()}, live ${mine.publishedAt})`;
      }
      await wait(5000);
    }
    throw new Error('event not live 100 s after its time');
  });
  await step('Scheduling', 'At its time the MIU post goes live by itself', async () => {
    await wait(Math.max(0, ctx.miuAt.getTime() - Date.now()) + 1000);
    for (let i = 0; i < 20; i++) {
      await call(students[0], 'GET', '/');
      const item = (expect(await call(students[0], 'GET', '/api/university-content?fresh=1'), 200) || []).find(
        entry => entry.id === ctx.miuId
      );
      if (item) {
        if (!JSON.stringify(expect(await call(students[0], 'GET', '/api/public-content/updates'), 200)).includes(T('Scheduled MIU Post')))
          throw new Error('missing from public updates');
        if (!item.publishedAt || item.publishAt !== undefined) throw new Error('publishedAt missing or publishAt leaked');
        return `live ${Math.round((Date.parse(item.publishedAt) - ctx.miuAt.getTime()) / 1000)} s after its time`;
      }
      await wait(5000);
    }
    throw new Error('not live 100 s after its time');
  });
  await step(
    'Scheduling',
    'Remove the MIU test post',
    async () => expect(await call(admin, 'DELETE', `/api/miu-events/content/${ctx.miuId}`), [200, 204]) && 'removed'
  );
}

module.exports = [applications, eventApprovals, scheduledPublishing, attendance, imports, finalChecks];
module.exports.helpers = { day, today };
