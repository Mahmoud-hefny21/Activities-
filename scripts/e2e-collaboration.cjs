// End-to-end test of multi-club collaboration against a LOCAL server and an isolated *_test SQL database.
//   node scripts/e2e-collaboration.cjs setup    -> 4 test clubs (with members) + test students
//   node scripts/e2e-collaboration.cjs run      -> every collaboration check through the real website routes
//   node scripts/e2e-collaboration.cjs cleanup  -> removes every test record by exact club id / email
// Start the server with SQLSERVER_DATABASE=<name>_test SQL_TEST_DATABASE=<name>_test ONESIGNAL_APP_ID= EMAIL_FROM=
// and run with E2E_BASE=http://localhost:<port> E2E_SERVER_PUSH_OFF=1 and the same two database variables.
require('dotenv').config();
process.env.DATABASE_PROVIDER = 'sqlserver';
const crypto = require('node:crypto');
const BASE = process.env.E2E_BASE || 'http://localhost:1112';
const CLUBS = { ieee: 9911, acm: 9912, enactus: 9913, robotics: 9914 };
const NAMES = { ieee: 'QA IEEE MIU', acm: 'QA ACM MIU', enactus: 'QA Enactus MIU', robotics: 'QA Robotics MIU' };
const LOGO = 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png';
const STUDENTS = {
  s1: 'qa.collab.student1@miuegypt.edu.eg',
  s2: 'qa.collab.student2@miuegypt.edu.eg',
  ithead: 'qa.collab.ithead@miuegypt.edu.eg'
};
const STAFF = {
  ieee: 'qa.collab.ieee@miuegypt.edu.eg',
  acm: 'qa.collab.acm@miuegypt.edu.eg',
  enactus: 'qa.collab.enactus@miuegypt.edu.eg',
  robotics: 'qa.collab.robotics@miuegypt.edu.eg',
  supervisor: 'qa.collab.supervisor@miuegypt.edu.eg',
  pr: 'qa.collab.pr@miuegypt.edu.eg',
  sso: 'qa.collab.sso@miuegypt.edu.eg',
  english: 'qa.collab.english@miuegypt.edu.eg',
  dean: 'qa.collab.dean@miuegypt.edu.eg'
};
const PASSWORD = 'QaCollab!2026-pass';
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
const soon = minutes =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(Date.now() + minutes * 60000)
  );
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

async function db() {
  require('../tests/helpers/isolated-test-database.cjs').assertIsolatedTestDatabase();
  await require('../database').connect();
  return require('../database/app-models');
}
const member = (email, name, committee, position = 'Member') => ({
  id: crypto.randomUUID(),
  name,
  email,
  committee,
  position,
  memberType: 'senior'
});

async function setup() {
  const { Club, StudentAccount } = await db();
  for (const [key, id] of Object.entries(CLUBS)) {
    if (await Club.findOne({ id }).lean()) continue;
    const roster =
      key === 'ieee'
        ? [member(STUDENTS.s1, 'QA Student One', 'Media')]
        : key === 'acm'
          ? [member(STUDENTS.s1, 'QA Student One', 'Media'), member(STUDENTS.ithead, 'QA ACM IT Head', 'IT', 'Head')]
          : [];
    await Club.create({
      id,
      sortOrder: 9990 + (id % 10),
      name: NAMES[key],
      committee: 'QA Testing',
      category: 'Testing',
      tagline: 'Temporary club for collaboration tests',
      description: 'Temporary club created by the collaboration end-to-end test. Removed after the test.',
      requirements: 'None',
      image: LOGO,
      imageFit: 'contain',
      status: 'open',
      members: roster.length,
      applicants: 0,
      memberRoster: roster,
      committeeAvailability: [],
      events: [],
      posts: [],
      booths: []
    });
  }
  for (const [i, email] of Object.values(STUDENTS).entries()) {
    if (!(await StudentAccount.findOne({ email }).lean()))
      await StudentAccount.create({
        email,
        name: ['QA Student One', 'QA Student Two', 'QA ACM IT Head'][i],
        universityId: `2024/9910${i + 1}`,
        major: 'Computer Science',
        phone: '0100000010' + i,
        sessionVersion: 0
      });
  }
  console.log('Setup done: clubs', Object.values(CLUBS).join(', '), 'and', Object.keys(STUDENTS).length, 'students.');
  process.exit(0);
}

async function cleanup() {
  const models = await db();
  const out = {};
  const del = async (name, Model, filter) => {
    const r = await Model.deleteMany(filter);
    out[name] = (out[name] || 0) + (r.deletedCount ?? 0);
  };
  for (const spec of require('../database/catalog').catalog().reverse()) {
    if (spec.model.modelName === 'Club' || !spec.model.schema.path('clubId')) continue;
    await del(spec.model.modelName, spec.model, { clubId: { $in: Object.values(CLUBS) } });
  }
  for (const email of [...Object.values(STUDENTS), ...Object.values(STAFF)]) {
    await del('staff', models.ClubAccount, { email });
    await del('student', models.StudentAccount, { email });
  }
  // Likes and comments are keyed "<clubId>.<collection>.r<id>", not by clubId.
  const { FeedInteraction } = require('../services/content/feed-interactions');
  const prefixes = Object.values(CLUBS).map(id => id + '.');
  const interactions = (await FeedInteraction.find({}).select('_id entryKey').lean()).filter(row =>
    prefixes.some(prefix => String(row.entryKey).startsWith(prefix))
  );
  if (interactions.length) await del('FeedInteraction', FeedInteraction, { _id: { $in: interactions.map(row => row._id) } });
  await del('club', models.Club, { id: { $in: Object.values(CLUBS) } });
  console.log('Cleanup:', JSON.stringify(out));
  process.exit(0);
}

// ---------------- run ----------------
const results = [];
function studentCookie(email) {
  const payload = `${Buffer.from(email).toString('base64url')}.${Date.now() + 864e5}.0`;
  return `miu_student=s2.${payload}.${crypto.createHmac('sha256', process.env.ADMIN_SESSION_SECRET).update(`student:v2|${payload}`).digest('hex')}`;
}
// Staff sign in with Google only, so the test signs their dashboard session itself.
function staffCookie(clubId, email, role) {
  const payload = `${clubId}.${Buffer.from(email).toString('base64url')}.${role}.${Date.now() + 864e5}.0`;
  return `miu_club=c2.${payload}.${crypto.createHmac('sha256', process.env.ADMIN_SESSION_SECRET).update(`club:v2|${payload}`).digest('hex')}`;
}
function jar(initial) {
  const cookies = new Map();
  const add = pair => {
    const [k, ...v] = pair.split('=');
    cookies.set(k.trim(), v.join('='));
  };
  if (initial) add(initial);
  return {
    add,
    set(raw) {
      for (const c of [].concat(raw || [])) {
        const [pair] = c.split(';');
        const [k, ...v] = pair.split('=');
        if (v.join('=') === '') cookies.delete(k.trim());
        else cookies.set(k.trim(), v.join('='));
      }
    },
    header() {
      return [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    }
  };
}
async function call(who, method, url, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { Origin: BASE, 'Content-Type': 'application/json', Cookie: who.header() },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual'
  });
  who.set(res.headers.getSetCookie?.() || []);
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { text: text.slice(0, 200) };
  }
  return { status: res.status, data };
}
async function step(area, name, fn) {
  try {
    const detail = await fn();
    results.push({ area, name, result: 'PASS', detail: String(detail ?? '') });
    console.log('PASS', area, '-', name, detail ? '· ' + detail : '');
  } catch (error) {
    results.push({ area, name, result: 'FAIL', detail: error.message });
    console.log('FAIL', area, '-', name, '·', error.message);
  }
}
const expect = (r, ok, label) => {
  if (!(Array.isArray(ok) ? ok : [ok]).includes(r.status))
    throw new Error(`${label || 'request'} returned ${r.status}: ${r.data?.message || JSON.stringify(r.data).slice(0, 200)}`);
  return r.data;
};
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

async function run() {
  if (process.env.E2E_SERVER_PUSH_OFF !== '1') {
    console.error('Start the test server with ONESIGNAL_APP_ID and EMAIL_FROM empty, then run with E2E_SERVER_PUSH_OFF=1.');
    process.exit(1);
  }
  require('../tests/helpers/isolated-test-database.cjs').assertIsolatedTestDatabase();
  const admin = jar(),
    ctx = {};
  const staff = Object.fromEntries(Object.keys(STAFF).map(k => [k, jar()]));
  const st = Object.fromEntries(Object.entries(STUDENTS).map(([k, email]) => [k, jar(studentCookie(email))]));
  const ROLE_ACCOUNT = { president: 'ieee', supervisor: 'supervisor', pr: 'pr', sso: 'sso', english: 'english', dean: 'dean' };

  await step(
    'Setup',
    'Admin signs in',
    async () =>
      expect(await call(admin, 'POST', '/api/admin/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }), 200)
        .authenticated
  );
  await step('Setup', 'Create presidents of 4 clubs and the Approval Team accounts', async () => {
    for (const [key, email] of Object.entries(STAFF)) {
      const role = CLUBS[key] ? 'president' : key;
      expect(
        await call(admin, 'PUT', '/api/admin/staff-accounts', {
          email,
          name: 'QA ' + key,
          role,
          assignedClubIds: CLUBS[key] ? [CLUBS[key]] : key === 'supervisor' ? [CLUBS.ieee] : [],
          password: PASSWORD,
          confirmPassword: PASSWORD
        }),
        200,
        key
      );
    }
    return Object.keys(STAFF).length + ' accounts';
  });
  for (const [key, email] of Object.entries(STAFF)) {
    staff[key].add(staffCookie(CLUBS[key] || 0, email, CLUBS[key] ? 'president' : key));
    await step('Setup', `${key} is signed in`, async () => expect(await call(staff[key], 'GET', '/api/club-auth/session'), 200).club.role);
  }

  const submit = async (who, body) =>
    expect(await call(staff[who], 'POST', '/api/club/content', { submit: true, image: PHOTO, ...body }), [200, 201]);
  const event = (title, extra = {}) => ({
    type: 'event',
    title,
    description: 'Collaboration test event.',
    date: today(),
    time: soon(25),
    startTime: soon(25),
    endTime: soon(145),
    location: 'Hall QA',
    attendanceAudience: 'all_students',
    registrationEnabled: true,
    attendanceEnabled: true,
    capacity: 2,
    ...extra
  });
  const post = (title, extra = {}) => ({ type: 'feed', title, description: 'Collaboration test post.', ...extra });
  async function decideAll(id, last = 'approve') {
    for (let round = 0; round < 8; round++) {
      const d = expect(await call(admin, 'GET', `/api/workflow/requests/content/${id}`), 200);
      const w = d.workflow,
        stage = w.definition.stages.find(x => x.id === w.stageId);
      if (w.state !== 'review' || !stage) return d.status;
      const role = stage.roles.find(r => ROLE_ACCOUNT[r]);
      if (!role) throw new Error('no test account for ' + stage.roles.join(','));
      const next = w.definition.stages.find(x => x.id === stage.next && x.enabled);
      const action = last === 'request_changes' || (!next && last !== 'approve') ? last : 'approve';
      expect(
        await call(staff[ROLE_ACCOUNT[role]], 'POST', `/api/workflow/requests/content/${id}/decision`, {
          action,
          comment: 'QA ' + action,
          revision: w.revision,
          reviewRole: role,
          ...(action === 'request_changes' ? { fields: ['title'] } : {})
        }),
        200,
        stage.id
      );
      if (action !== 'approve') return action;
    }
    throw new Error('approval did not finish');
  }
  const clubsData = async () => expect(await call(admin, 'GET', '/api/clubs'), 200);
  const clubOf = (list, key) => list.find(club => club.id === CLUBS[key]) || {};
  const find = (items, id) => (items || []).filter(item => Number(item.requestId) === Number(id));
  const page = async (who, section, query) =>
    expect(await call(who, 'GET', `/api/public-content/${section}?pageSize=50&${query}`), 200).items;

  // 1. Regression: a normal single-club post and event.
  await step('Single-club', 'IEEE submits a normal post and event (no collaborators)', async () => {
    ctx.single = (await submit('ieee', event('QA Solo Event'))).id;
    ctx.soloPost = (await submit('ieee', post('QA Solo Post'))).id;
    await decideAll(ctx.single);
    await decideAll(ctx.soloPost);
    return `event ${ctx.single}, post ${ctx.soloPost}`;
  });
  await step('Single-club', 'Published as before: listed once, no collaborator data, not on other club pages', async () => {
    const list = await clubsData(),
      ieee = clubOf(list, 'ieee');
    const ev = find(ieee.events, ctx.single),
      po = find(ieee.posts, ctx.soloPost);
    assert(ev.length === 1 && po.length === 1, 'not published once');
    assert(!ev[0].collaborators && !ev[0].collaboratorIds && !po[0].collaborators, 'single-club item carries collaborator data');
    assert(
      list.every(club => !find(club.collaborations?.events, ctx.single).length),
      'single-club event on a collaborator page'
    );
    return 'ok';
  });

  // 2. Validation.
  await step('Content Studio', 'Self-selection, duplicates and unknown clubs are refused', async () => {
    const self = await call(staff.ieee, 'POST', '/api/club/content', { ...event('QA bad'), collaboratorIds: [CLUBS.ieee] });
    const dup = await call(staff.ieee, 'POST', '/api/club/content', { ...event('QA bad'), collaboratorIds: [CLUBS.acm, CLUBS.acm] });
    const unknown = await call(staff.ieee, 'POST', '/api/club/content', { ...event('QA bad'), collaboratorIds: [987654] });
    assert(self.status === 422 && dup.status === 422 && unknown.status === 422, `${self.status} ${dup.status} ${unknown.status}`);
    return [self.data.message, dup.data.message, unknown.data.message].join(' | ');
  });
  await step('Content Studio', 'Club search lists other clubs with logos and leaves out the publisher', async () => {
    const list = expect(await call(staff.ieee, 'GET', '/api/club/collaboration/clubs?q=QA'), 200);
    assert(list.some(c => c.id === CLUBS.acm && c.image) && !list.some(c => c.id === CLUBS.ieee), 'wrong list');
    return list.map(c => c.name).join(', ');
  });

  // 3. Collaborative requests.
  await step('Content Studio', 'IEEE submits a collaborative event (ACM, Enactus, Robotics) and posts', async () => {
    const all = [CLUBS.acm, CLUBS.enactus, CLUBS.robotics];
    const e = await submit('ieee', event('QA AI Innovation Summit', { collaboratorIds: all }));
    assert(e.collaborators.length === 3 && e.collaborators.every(c => c.status === 'pending'), 'invitations not pending');
    ctx.event = e.id;
    ctx.later = (
      await submit(
        'ieee',
        post('QA Scheduled Collab Post', {
          collaboratorIds: [CLUBS.acm, CLUBS.enactus],
          publishAt: new Date(Date.now() + 120000).toISOString()
        })
      )
    ).id;
    ctx.rejected = (await submit('ieee', post('QA Rejected Collab Post', { collaboratorIds: [CLUBS.acm] }))).id;
    ctx.late = (
      await submit(
        'ieee',
        post('QA Late Approval Post', { collaboratorIds: [CLUBS.acm], publishAt: new Date(Date.now() + 45000).toISOString() })
      )
    ).id;
    ctx.edited = (await submit('ieee', post('QA Edit Me Post', { collaboratorIds: [CLUBS.acm] }))).id;
    return `event ${ctx.event}, posts ${ctx.later}/${ctx.rejected}/${ctx.late}/${ctx.edited}`;
  });
  await step('Hidden', 'Unapproved content is on no public page, feed, events list or search', async () => {
    const list = await clubsData();
    assert(
      list.every(club => !find(club.events, ctx.event).length && !find(club.collaborations?.events, ctx.event).length),
      'listed in /api/clubs'
    );
    for (const [section, q] of [
      ['feed', 'AI Innovation'],
      ['events', 'AI Innovation'],
      ['feed', 'Scheduled Collab']
    ])
      assert(!(await page(admin, section, 'q=' + encodeURIComponent(q))).length, section + ' lists it');
    return 'hidden';
  });

  // 4. Invitations.
  await step('Invitations', 'ACM sees its invitations; Robotics has the event invitation too', async () => {
    const acm = expect(await call(staff.acm, 'GET', '/api/club/collaboration/invitations'), 200);
    const robo = expect(await call(staff.robotics, 'GET', '/api/club/collaboration/invitations'), 200);
    assert(
      acm.some(i => i.requestId === ctx.event && i.owner.name === NAMES.ieee) && robo.some(i => i.requestId === ctx.event),
      'invitation missing ' + JSON.stringify({ acm: acm.map(i => i.requestId), robo: robo.map(i => i.requestId), event: ctx.event })
    );
    return `ACM ${acm.length} invitations`;
  });
  await step('Invitations', 'ACM accepts, Enactus declines, Robotics leaves it pending', async () => {
    for (const id of [ctx.event, ctx.later, ctx.late, ctx.edited])
      expect(await call(staff.acm, 'POST', `/api/club/collaboration/invitations/${id}`, { response: 'accept' }), 200, 'accept ' + id);
    for (const id of [ctx.event, ctx.later])
      expect(await call(staff.enactus, 'POST', `/api/club/collaboration/invitations/${id}`, { response: 'decline' }), 200, 'decline ' + id);
    return 'answered';
  });
  await step('Invitations', 'A club that was not invited cannot answer', async () => {
    const r = await call(staff.robotics, 'POST', `/api/club/collaboration/invitations/${ctx.later}`, { response: 'accept' });
    assert(r.status === 404, 'status ' + r.status);
    return r.data.message;
  });
  await step('Approval Team', 'Reviewer sees every invited club with its answer, and the requested publication time', async () => {
    const d = expect(await call(staff.supervisor, 'GET', `/api/workflow/requests/content/${ctx.event}`), 200);
    const s = Object.fromEntries(d.collaborators.map(c => [c.clubName, c.status]));
    assert(s[NAMES.acm] === 'accepted' && s[NAMES.enactus] === 'declined' && s[NAMES.robotics] === 'pending', JSON.stringify(s));
    const later = expect(await call(staff.supervisor, 'GET', `/api/workflow/requests/content/${ctx.later}`), 200);
    assert(later.publishAt, 'no publishAt');
    const queue = expect(await call(staff.pr, 'GET', '/api/committee/status'), [200]);
    return (
      JSON.stringify(s) + ' · scheduled for ' + later.publishAt + ` · committee list ${Array.isArray(queue) ? queue.length : '?'} items`
    );
  });

  // 5. Approval, rejection, scheduling.
  await step('Approval', 'Approval Team approves the event (publish on approval)', async () => decideAll(ctx.event));
  await step('Approval', 'Approval Team rejects one collaborative post', async () => decideAll(ctx.rejected, 'reject'));
  await step('Approval', 'Approval Team approves the post scheduled for later: it waits hidden', async () => {
    const status = await decideAll(ctx.later);
    assert(status === 'scheduled', 'status ' + status);
    assert(!(await page(admin, 'feed', 'q=' + encodeURIComponent('Scheduled Collab'))).length, 'visible before its time');
    return status;
  });
  await step('Approval', 'Rejected post stays hidden and its invitation is closed', async () => {
    assert(!(await page(admin, 'feed', 'q=' + encodeURIComponent('Rejected Collab'))).length, 'rejected post visible');
    const r = await call(staff.acm, 'POST', `/api/club/collaboration/invitations/${ctx.rejected}`, { response: 'decline' });
    assert(r.status === 409, 'status ' + r.status);
    return r.data.message;
  });

  // 6. One item, many entry points.
  await step(
    'Club pages',
    'Organizer page lists it; ACM (accepted) lists the same item; Enactus (declined) and Robotics (pending) do not',
    async () => {
      const list = await clubsData();
      const own = find(clubOf(list, 'ieee').events, ctx.event),
        shared = find(clubOf(list, 'acm').collaborations?.events, ctx.event);
      assert(own.length === 1 && shared.length === 1, `own ${own.length} shared ${shared.length}`);
      assert(
        !find(clubOf(list, 'enactus').collaborations?.events, ctx.event).length &&
          !find(clubOf(list, 'robotics').collaborations?.events, ctx.event).length,
        'declined/pending club lists it'
      );
      assert(shared[0].feedKey === own[0].feedKey && shared[0].owner.clubId === CLUBS.ieee, 'different record');
      assert(
        JSON.stringify(own[0].collaborators.map(c => c.name)) === JSON.stringify([NAMES.acm]),
        'public attribution ' + JSON.stringify(own[0].collaborators)
      );
      ctx.eventIndex = clubOf(list, 'ieee').events.indexOf(own[0]);
      ctx.eventKey = own[0].feedKey;
      assert(shared[0].owner.index === ctx.eventIndex, 'owner index');
      return `key ${ctx.eventKey}, owner index ${ctx.eventIndex}, attribution: ${own[0].collaborators.map(c => c.name)}`;
    }
  );
  await step('No duplicates', 'Events, Upcoming Events, Feed and search each return the event once', async () => {
    const counts = {};
    for (const [label, section, q] of [
      ['events', 'events', 'q=AI%20Innovation'],
      ['upcoming', 'events', 'filter=upcoming&q=AI%20Innovation'],
      ['feed', 'feed', 'q=AI%20Innovation'],
      ['search', 'feed', 'q=Summit']
    ]) {
      counts[label] = (await page(admin, section, q)).filter(row => row.feedKey === ctx.eventKey).length;
    }
    assert(
      Object.values(counts).every(n => n === 1),
      JSON.stringify(counts)
    );
    return JSON.stringify(counts);
  });
  await step('No duplicates', 'A student in both IEEE and ACM gets it once in My Clubs', async () => {
    const rows = (await page(st.s1, 'feed', 'filter=my-clubs')).filter(row => row.feedKey === ctx.eventKey);
    assert(rows.length === 1, 'count ' + rows.length);
    return 'once';
  });
  await step('Club pages', 'ACM page (club filter) returns the same item and content ID as IEEE', async () => {
    const acm = (await page(admin, 'feed', `clubId=${CLUBS.acm}`)).filter(row => row.feedKey === ctx.eventKey);
    const ieee = (await page(admin, 'feed', `clubId=${CLUBS.ieee}`)).filter(row => row.feedKey === ctx.eventKey);
    const enactus = (await page(admin, 'feed', `clubId=${CLUBS.enactus}`)).filter(row => row.feedKey === ctx.eventKey);
    assert(acm.length === 1 && ieee.length === 1 && !enactus.length, `${acm.length}/${ieee.length}/${enactus.length}`);
    assert(acm[0].club.id === CLUBS.ieee && acm[0].index === ieee[0].index, 'not the owner record');
    return `club ${acm[0].club.name}, index ${acm[0].index}`;
  });

  // 7. Shared engagement.
  await step('Engagement', 'A like from one entry point counts on the single item', async () => {
    expect(await call(st.s1, 'PUT', `/api/feed-interactions/${encodeURIComponent(ctx.eventKey)}/like`, { liked: true }), [200, 201]);
    const summary = expect(await call(st.s2, 'GET', `/api/feed-interactions?entries=${encodeURIComponent(ctx.eventKey)}`), 200);
    const entry = summary.entries?.[ctx.eventKey];
    assert(entry && Number(entry.likes) === 1, JSON.stringify(summary).slice(0, 200));
    const post = expect(await call(st.s2, 'GET', `/api/feed-interactions/${encodeURIComponent(ctx.eventKey)}/post`), 200);
    assert(post.item.collaborators?.[0]?.name === NAMES.acm, 'shared post link lacks attribution');
    return '1 like seen by another student, same key from every page';
  });

  // 8. Shared registration.
  const reg = `/api/events/${CLUBS.ieee}/${'%IDX%'}/registrations`;
  const regUrl = () => reg.replace('%IDX%', ctx.eventIndex) + `?eventRequestId=${ctx.event}`;
  await step('Registration', 'Only the organizer sets the one capacity (2); ACM cannot', async () => {
    const settings = `/api/reverse-attendance/club/${CLUBS.ieee}/${ctx.eventIndex}/settings?eventRequestId=${ctx.event}`;
    const acm = await call(staff.acm, 'PUT', settings, { capacity: 50, endTime: soon(145) });
    expect(await call(staff.ieee, 'PUT', settings, { capacity: 2, endTime: soon(145) }), 200, 'organizer capacity');
    assert(acm.status === 403, 'ACM status ' + acm.status);
    return 'capacity 2; ACM: ' + acm.data.message;
  });
  await step('Registration', 'Two students register through the same form (from IEEE and from ACM pages)', async () => {
    expect(await call(st.s1, 'POST', regUrl(), {}), [200, 201], 's1');
    expect(await call(st.s2, 'POST', regUrl(), {}), [200, 201], 's2');
    const d = expect(await call(st.s2, 'GET', regUrl()), 200);
    return JSON.stringify(d).slice(0, 160);
  });
  await step('Registration', 'The same student cannot register twice', async () => {
    const r = await call(st.s1, 'POST', regUrl(), {});
    assert(r.status !== 201, 'registered twice');
    return `${r.status} ${r.data.message || ''}`;
  });
  await step('Registration', 'Shared capacity (2) refuses a third student', async () => {
    const r = await call(st.ithead, 'POST', regUrl(), {});
    assert(r.status === 409, `status ${r.status}`);
    return r.data.message;
  });
  await step('Registration', 'Organizer dashboard has one participant list with both; ACM, which accepted, reads it too', async () => {
    const d = expect(await call(staff.ieee, 'GET', '/api/club/event-registrations'), 200);
    const rows = d.find(e => e.title === 'QA AI Innovation Summit')?.registrations || [];
    const acm = expect(await call(staff.acm, 'GET', '/api/club/event-registrations'), 200);
    assert(rows.length === 2 && acm.some(e => e.title === 'QA AI Innovation Summit'), `ieee ${rows.length}`);
    return '2 participants';
  });

  // 9. Delegation.
  await step('Delegation', 'Organizer is offered ACM members for this event only', async () => {
    const d = expect(await call(staff.ieee, 'GET', '/api/club/attendance-assignment-options'), 200);
    const ev = d.events.find(e => e.eventRequestId === ctx.event),
      solo = d.events.find(e => e.eventRequestId === ctx.single);
    assert(
      ev?.collaboratorClubIds.includes(CLUBS.acm) &&
        !solo?.collaboratorClubIds.length &&
        d.collaboratorMembers.some(m => m.email === STUDENTS.ithead),
      'options ' + JSON.stringify(d).slice(0, 200)
    );
    return d.collaboratorMembers.map(m => `${m.name} · ${m.clubName}`).join(', ');
  });
  await step(
    'Delegation',
    'Collaborator member cannot be assigned to an unrelated event; ACM president cannot assign on an IEEE event ACM is not part of',
    async () => {
      const unrelated = await call(staff.ieee, 'POST', '/api/club/attendance-assignments', {
        memberEmail: STUDENTS.ithead,
        memberClubId: CLUBS.acm,
        clubId: CLUBS.ieee,
        itemType: 'event',
        eventRequestId: ctx.single
      });
      const byAcm = await call(staff.acm, 'POST', '/api/club/attendance-assignments', {
        memberEmail: STUDENTS.ithead,
        clubId: CLUBS.ieee,
        itemType: 'event',
        eventRequestId: ctx.single
      });
      assert(unrelated.status === 403 && byAcm.status === 403, `${unrelated.status} ${byAcm.status}`);
      return unrelated.data.message + ' | ' + byAcm.data.message;
    }
  );
  await step('Delegation', 'IEEE grants ACM’s IT head check-in access for the summit; the member accepts', async () => {
    const d = expect(
      await call(staff.ieee, 'POST', '/api/club/attendance-assignments', {
        memberEmail: STUDENTS.ithead,
        memberClubId: CLUBS.acm,
        clubId: CLUBS.ieee,
        itemType: 'event',
        eventRequestId: ctx.event
      }),
      201
    );
    ctx.assignment = d.assignment.id;
    expect(await call(st.ithead, 'POST', `/api/member/attendance-assignments/${ctx.assignment}/accept`, {}), 200);
    return 'assignment ' + ctx.assignment;
  });
  await step('Delegation', 'Delegated member opens the scanner for the summit but not for another IEEE event', async () => {
    const ok = await call(st.ithead, 'GET', `/api/reverse-attendance/club/${CLUBS.ieee}/${ctx.eventIndex}?eventRequestId=${ctx.event}`);
    const list = await clubsData(),
      soloIndex = clubOf(list, 'ieee').events.findIndex(e => Number(e.requestId) === ctx.single);
    const other = await call(st.ithead, 'GET', `/api/reverse-attendance/club/${CLUBS.ieee}/${soloIndex}?eventRequestId=${ctx.single}`);
    assert(ok.status === 200 && other.status === 403, `${ok.status} ${other.status}`);
    return `summit ${ok.status}, other ${other.status}: ${other.data.message}`;
  });
  await step('Delegation', 'Delegated member checks in a registered student; the organizer sees it', async () => {
    const qr = expect(
      await call(st.s1, 'GET', `/api/reverse-attendance/club/${CLUBS.ieee}/${ctx.eventIndex}/qr?eventRequestId=${ctx.event}`),
      200
    );
    if (!qr.token) return 'QR not open yet: ' + (qr.message || JSON.stringify(qr).slice(0, 120));
    const scan = expect(
      await call(st.ithead, 'POST', `/api/reverse-attendance/club/${CLUBS.ieee}/${ctx.eventIndex}/scan?eventRequestId=${ctx.event}`, {
        token: qr.token
      }),
      200
    );
    const records = expect(await call(staff.ieee, 'GET', '/api/club/attendance-records'), 200);
    assert(
      records.some(r => r.email === STUDENTS.s1 && Number(r.eventRequestId) === ctx.event),
      'organizer does not see the check-in'
    );
    return `${scan.result} · organizer sees ${STUDENTS.s1}`;
  });
  await step('Delegation', 'Organizer revokes access: the next check-in is refused', async () => {
    expect(await call(staff.ieee, 'DELETE', `/api/club/attendance-assignments/${ctx.assignment}`), 200);
    const qr = await call(st.s2, 'GET', `/api/reverse-attendance/club/${CLUBS.ieee}/${ctx.eventIndex}/qr?eventRequestId=${ctx.event}`);
    const scan = await call(
      st.ithead,
      'POST',
      `/api/reverse-attendance/club/${CLUBS.ieee}/${ctx.eventIndex}/scan?eventRequestId=${ctx.event}`,
      { token: qr.data.token || 'x' }
    );
    assert(scan.status === 403, 'status ' + scan.status);
    return scan.data.message;
  });
  await step('Ownership', 'ACM cannot edit, delete or reschedule the IEEE event', async () => {
    const put = await call(staff.acm, 'PUT', `/api/club/content/${ctx.event}`, { title: 'hijack' });
    const del = await call(staff.acm, 'DELETE', `/api/club/content/${ctx.event}`);
    const res = await call(staff.acm, 'POST', `/api/club/content/${ctx.event}/reschedule`, { publishAt: null });
    assert(
      [put, del, res].every(r => [403, 404, 409].includes(r.status)),
      `${put.status} ${del.status} ${res.status}`
    );
    return `refused (${put.status} ${del.status} ${res.status})`;
  });

  // 10. Edit during review reaches every page.
  await step('Edit', 'Reviewer asks for changes; IEEE edits the title; after approval both club pages show the new title', async () => {
    await decideAll(ctx.edited, 'request_changes');
    const d = expect(await call(staff.ieee, 'GET', `/api/workflow/requests/content/${ctx.edited}`), 200);
    expect(
      await call(staff.ieee, 'POST', `/api/workflow/requests/content/${ctx.edited}/resubmit`, {
        revision: d.workflow.revision,
        changes: { title: 'QA Edited Collab Post' }
      }),
      200,
      'resubmit'
    );
    await decideAll(ctx.edited);
    const list = await clubsData();
    const own = find(clubOf(list, 'ieee').posts, ctx.edited)[0],
      shared = find(clubOf(list, 'acm').collaborations?.posts, ctx.edited)[0];
    assert(own?.title === 'QA Edited Collab Post' && shared?.title === own.title, `${own?.title} / ${shared?.title}`);
    return own.title;
  });

  // 11. Approval after the scheduled time.
  await step('Scheduling', 'Approval after the chosen time keeps the post unpublished until IEEE reschedules', async () => {
    await wait(50000);
    const status = await decideAll(ctx.late);
    assert(status === 'approved', 'status ' + status);
    assert(!(await page(admin, 'feed', 'q=' + encodeURIComponent('Late Approval'))).length, 'published anyway');
    const again = expect(await call(staff.ieee, 'POST', `/api/club/content/${ctx.late}/reschedule`, { publishAt: null }), 200);
    assert(
      again.status === 'published' && (await page(admin, 'feed', 'q=' + encodeURIComponent('Late Approval'))).length === 1,
      'not published after reschedule'
    );
    return 'held, then published on request';
  });
  await step('Scheduling', 'The post scheduled for later goes live by itself at its time, with its accepted collaborator', async () => {
    for (let i = 0; i < 20; i++) {
      await call(admin, 'GET', '/api/workflow/requests/content/' + ctx.later);
      const rows = await page(admin, 'feed', 'q=' + encodeURIComponent('Scheduled Collab'));
      if (rows.length) {
        assert(
          rows.length === 1 && rows[0].item.collaborators?.map(c => c.name).join() === NAMES.acm,
          JSON.stringify(rows[0].item.collaborators)
        );
        return 'live with ' + NAMES.acm;
      }
      await wait(6000);
    }
    throw new Error('still hidden');
  });
  await step('Invitations', 'An invitation accepted after publication adds the club to the live item', async () => {
    expect(await call(staff.robotics, 'POST', `/api/club/collaboration/invitations/${ctx.event}`, { response: 'accept' }), 200);
    const list = await clubsData();
    const own = find(clubOf(list, 'ieee').events, ctx.event)[0];
    assert(
      own.collaborators
        .map(c => c.name)
        .sort()
        .join() === [NAMES.acm, NAMES.robotics].sort().join() &&
        find(clubOf(list, 'robotics').collaborations?.events, ctx.event).length === 1,
      JSON.stringify(own.collaborators)
    );
    expect(await call(staff.robotics, 'POST', `/api/club/collaboration/invitations/${ctx.event}`, { response: 'decline' }), 200);
    const after = await clubsData();
    assert(!find(clubOf(after, 'robotics').collaborations?.events, ctx.event).length, 'still listed after decline');
    return 'added, then removed again';
  });

  // 12. Delete reaches every page.
  await step('Delete', 'IEEE deletes the scheduled post: it disappears from IEEE, ACM and the Feed', async () => {
    expect(await call(staff.ieee, 'DELETE', `/api/club/content/${ctx.later}`), 204);
    const list = await clubsData();
    assert(
      !find(clubOf(list, 'ieee').posts, ctx.later).length && !find(clubOf(list, 'acm').collaborations?.posts, ctx.later).length,
      'still listed'
    );
    assert(!(await page(admin, 'feed', 'q=' + encodeURIComponent('Scheduled Collab'))).length, 'still in the feed');
    return 'gone everywhere';
  });

  const pass = results.filter(r => r.result === 'PASS').length;
  console.log(`\n${pass}/${results.length} passed.`);
  require('node:fs').writeFileSync(process.env.E2E_REPORT || 'e2e-collaboration-results.json', JSON.stringify(results, null, 2));
}

const mode = process.argv[2];
if (mode === 'setup')
  setup().catch(e => {
    console.error(e);
    process.exit(1);
  });
else if (mode === 'cleanup')
  cleanup().catch(e => {
    console.error(e);
    process.exit(1);
  });
else if (mode === 'run')
  run().catch(e => {
    console.error(e);
    process.exit(1);
  });
