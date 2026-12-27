const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { registerChats } = require('../services/platform/chats');
const { refusedMessage } = require('../services/security/message-filter');

// Just enough of a table: equality, $in, $gte, $lte and null.
function table(rows = []) {
  let count = 0;
  const fits = (row, filter) =>
    Object.entries(filter).every(([key, want]) => {
      const have = row[key] ?? null;
      if (want && typeof want === 'object' && !(want instanceof Date))
        return (!want.$in || want.$in.includes(have)) && (!want.$gte || have >= want.$gte) && (!want.$lte || have <= want.$lte);
      return have === (want ?? null);
    });
  const query = result => ({
    select: () => query(result),
    sort: order => query(Array.isArray(result) ? [...result].sort((a, b) => (a.createdAt - b.createdAt) * order.createdAt) : result),
    lean: async () => structuredClone(result)
  });
  return {
    rows,
    find: filter => query(rows.filter(row => fits(row, filter))),
    findOne: filter => query(rows.find(row => fits(row, filter)) || null),
    exists: async filter => rows.some(row => fits(row, filter)),
    countDocuments: async filter => rows.filter(row => fits(row, filter)).length,
    async create(data) {
      if (data.key && rows.some(row => row.key === data.key)) throw Object.assign(new Error('duplicate'), { code: 11000 });
      const row = { _id: (++count).toString(16).padStart(24, '0'), createdAt: new Date(), ...data };
      rows.push(row);
      return row;
    },
    async updateMany(filter, { $set }) {
      const found = rows.filter(row => fits(row, filter));
      found.forEach(row => Object.assign(row, $set));
      return { matchedCount: found.length };
    },
    async updateOne(filter, change) {
      return this.updateMany(filter, change);
    },
    async deleteOne(filter) {
      rows.splice(
        rows.findIndex(row => fits(row, filter)),
        1
      );
    }
  };
}

async function site(t, added = false) {
  const staff = (email, role, more = {}) => ({ _id: email, email, role, clubId: 0, committee: '', assignedClubIds: [], ...more });
  const accounts = Object.fromEntries(
    [
      staff('pres1@x', 'president', { clubId: 1 }),
      staff('vice1@x', 'vice_president', { clubId: 1 }),
      staff('pres2@x', 'president', { clubId: 2 }),
      staff('head1@x', 'head', { clubId: 1, committee: 'Media' }),
      staff('adv1@x', 'supervisor', { assignedClubIds: [1] }),
      staff('adv2@x', 'supervisor', { assignedClubIds: [2] }),
      staff('pr@x', 'pr'),
      staff('sso@x', 'sso'),
      staff('dean@x', 'dean'),
      staff('nobodyhead@x', 'head'),
      staff('english@x', 'english'),
      ...(added ? [staff('ev@x', 'custom_events_team')] : [])
    ].map(item => [item.email, item])
  );
  const chats = table(),
    files = table(),
    pushed = [];
  const app = express();
  app.use(express.json({ limit: '15mb' }));
  const who = req => req.headers['x-who'];
  const roles = !added
    ? []
    : [
        { key: 'custom_events_team', name: 'Events Team', enabled: true, scope: 'clubs', modules: ['requests'] },
        { key: 'custom_readers', name: 'Readers', enabled: true, scope: 'global', modules: ['notifications'] }
      ];
  if (added)
    Object.assign(accounts['ev@x'], {
      assignedClubIds: [1],
      roleAssignments: [{ role: 'custom_events_team', assignedClubIds: [1] }],
      customRoles: roles
    });
  registerChats(app, {
    customRoles: table(roles),
    model: chats,
    files,
    ClubAccount: table(Object.values(accounts)),
    Club: table([
      { id: 1, name: 'Club One' },
      { id: 2, name: 'Club Two' }
    ]),
    AccountPhoto: table(),
    StudentAccount: table([
      { _id: 's1', email: 'sara@x', name: 'Sara', universityId: '2024/1' },
      { _id: 's2', email: 'omar@x', name: 'Omar' },
      { _id: 's3', email: 'pres1@x', name: 'Mona' }
    ]),
    clubsOf: async () => [],
    requireStudentAuth: (req, res, next) =>
      /^(sara|omar)@x$/.test(who(req)) ? ((req.studentAccount = { email: who(req) }), next()) : res.status(401).json({}),
    getStudent: async req => (/^(sara|omar)@x$/.test(who(req)) ? { email: who(req) } : null),
    requireAdmin: (req, res, next) => (who(req) === 'admin' ? next() : res.status(401).json({})),
    getAccount: async req => accounts[who(req)] || null,
    isActing: req => req.headers['x-acting'] === '1',
    sameOrigin: req => !req.headers['x-evil'],
    databaseReady: () => true,
    push: async notice => {
      pushed.push(notice);
    },
    adminEmail: () => 'admin@x'
  });
  const server = await new Promise(resolve => {
    const started = app.listen(0, '127.0.0.1', () => resolve(started));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  let key = 0;
  const call = async (user, side, method, path = '', body, headers = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/chats/${side}${path}`, {
      method,
      headers: { 'x-who': user, 'Content-Type': 'application/json', ...headers },
      ...(body && { body: JSON.stringify(body) })
    });
    const raw = Buffer.from(await response.arrayBuffer());
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch {
      /* a file */
    }
    return { status: response.status, data, raw, headers: response.headers };
  };
  const contact = async (user, side, title, q = '') =>
    (await call(user, side, 'GET', `/contacts?q=${q}`)).data.find(item => item.title === title || item.email === title);
  const say = (user, side, id, text, more = {}) => call(user, side, 'POST', `/${id}`, { text, key: `message-${++key}`, ...more });
  return { call, contact, say, chats, files, pushed, roles };
}

test('chat: only the two sides and the administrator open a conversation', async t => {
  const { call, contact, say, chats, pushed } = await site(t);
  assert.deepEqual(
    (await call('pres1@x', 'club', 'GET', '/contacts')).data.map(item => item.title),
    [
      'MIU Administrator',
      'Faculty Advisor',
      'Public Relations',
      'English Department',
      'Dean of Student Life',
      'Student Support Office',
      'Security Office',
      'University Events'
    ]
  );
  const advisor = (await contact('pres1@x', 'club', 'Faculty Advisor')).id,
    pr = (await contact('pres1@x', 'club', 'Public Relations')).id;
  assert.equal((await say('pres1@x', 'club', advisor, 'A question')).status, 201);
  assert.equal((await say('pres1@x', 'club', pr, 'For PR only')).status, 201);
  assert.deepEqual(
    pushed.map(item => item.emails),
    [['adv1@x'], ['pr@x']]
  );
  assert.ok(!JSON.stringify(pushed).includes('A question'), 'a notification never carries the words');
  assert.equal((await call('adv1@x', 'club', 'GET', `/${advisor}`)).data.messages[0].text, 'A question');
  for (const [user, id] of [
    ['vice1@x', advisor],
    ['pres2@x', advisor],
    ['head1@x', advisor],
    ['adv2@x', advisor],
    ['pr@x', advisor],
    ['english@x', advisor],
    ['nobody', advisor],
    ['adv1@x', pr],
    ['dean@x', pr],
    ['sso@x', pr]
  ]) {
    for (const [method, path, body] of [
      ['GET', ''],
      ['POST', '', { text: 'x', key: 'intruder-1' }],
      ['PUT', '/read', { until: new Date() }],
      ['PUT', '/end', { until: new Date() }],
      ['PUT', '/react', { message: chats.rows[0]._id, reaction: '👍' }],
      ['GET', `/files/${chats.rows[0]._id}`]
    ]) {
      assert.ok([401, 403].includes((await call(user, 'club', method, `/${id}${path}`, body)).status), `${user} ${method} ${path}`);
    }
  }
  assert.equal((await call('sara@x', 'student', 'GET', `/${advisor}`)).status, 403);
  assert.deepEqual((await call('adv2@x', 'club', 'GET')).data, []);
  assert.deepEqual(
    (await call('pr@x', 'club', 'GET')).data.map(item => item.last.text),
    ['For PR only']
  );
  assert.equal(chats.rows.length, 2);
  // The administrator reads it, leaves no "read" and cannot write in it.
  assert.equal((await call('admin', 'admin', 'GET', `/${pr}`)).data.canWrite, false);
  for (const [path, body, method = 'PUT'] of [
    ['', { text: 'x', key: 'from-admin' }, 'POST'],
    ['/end', { until: new Date() }]
  ])
    assert.equal((await call('admin', 'admin', method, `/${pr}${path}`, body)).status, 403);
  assert.ok(chats.rows.every(row => !row.readAt));
  const inbox = async user => await (await call(user, 'inbox', 'GET')).data;
  assert.deepEqual(await inbox('pr@x'), { student: { fresh: 0, open: 0 }, club: { fresh: 1, open: 0 } });
  assert.deepEqual(await inbox('nobody'), { student: { fresh: 0, open: 0 }, club: { fresh: 0, open: 0 } });
  assert.equal((await call('admin', 'admin', 'GET', '?count=1')).data.fresh, 0, 'nothing in the clubs waits for the administrator');
});

test("chat: in an office's dashboard the administrator writes to any club as that office; in a club's, only reads", async t => {
  const { call, contact, say, chats, pushed } = await site(t),
    as = { 'x-acting': '1' };
  for (const office of ['pr@x', 'english@x', 'dean@x', 'sso@x']) {
    const clubs = (await call(office, 'club', 'GET', '/contacts', undefined, as)).data.filter(item => !item.team);
    assert.deepEqual(clubs.map(item => item.email).sort(), ['pres1@x', 'pres2@x', 'vice1@x'], office);
    assert.equal(
      (await call(office, 'club', 'POST', `/${clubs[0].id}`, { text: `From ${office}`, key: 'acting-1' }, as)).status,
      201,
      office
    );
  }
  // adv1 stands for the administrator opened as Faculty Advisor of club 1: the conversation stays with that club's own advisor.
  const [about] = (await call('adv1@x', 'club', 'GET', '/contacts', undefined, as)).data,
    own = await contact('adv1@x', 'club', about.title);
  assert.equal(about.id, own.id);
  await say('pres1@x', 'club', own.id, 'For my advisor');
  assert.equal((await call('adv1@x', 'club', 'PUT', `/${own.id}/read`, { until: new Date(Date.now() + 1000) }, as)).status, 200);
  assert.ok(!chats.rows.at(-1).readAt, 'the advisor has not seen it');
  assert.equal(pushed.at(-1).emails[0], 'adv1@x');
  const offices = (await call('pres1@x', 'club', 'GET', '/contacts', undefined, as)).data;
  assert.equal(offices.length, 8);
  assert.ok(offices.every(item => !item.canWrite));
  assert.equal((await call('pres1@x', 'club', 'POST', `/${offices[1].id}`, { text: 'x', key: 'acting-2' }, as)).status, 403);
});

test('chat: a club writes to the administrator, who answers it', async t => {
  const { call, contact, say, pushed } = await site(t),
    id = (await contact('pres1@x', 'club', 'MIU Administrator')).id;
  assert.equal((await say('pres1@x', 'club', id, 'From the club')).status, 201);
  assert.deepEqual((await call('admin', 'admin', 'GET', '?count=1')).data, { fresh: 1, open: 0 });
  assert.equal((await say('admin', 'admin', id, 'Answer')).status, 201);
  assert.deepEqual(
    pushed.map(item => [item.emails[0], item.link.split('?')[0]]),
    [
      ['admin@x', '/admin/support'],
      ['pres1@x', '/club-dashboard']
    ]
  );
  const found = async q => (await call('admin', 'admin', 'GET', `/contacts?q=${q}`)).data.filter(item => !item.team).map(item => item.note);
  assert.deepEqual(
    await found(''),
    ['Club One · President', 'Club One · Vice President', 'Club Two · President'],
    'every club can be chosen at once'
  );
  assert.deepEqual([await found('two'), await found('omar')], [['Club Two · President'], ['omar@x']]);
  for (const user of ['vice1@x', 'pr@x', 'adv1@x']) assert.equal((await call(user, 'club', 'GET', `/${id}`)).status, 403, user);
  const former = Buffer.from(JSON.stringify(['admin', 2, 'pres1@x', ''])).toString('base64url');
  assert.equal((await say('admin', 'admin', former, 'x')).status, 409, 'not a leader of that club');
});

test('chat: the administrator writes to an office, which sees "MIU Administrator" and answers', async t => {
  const { call, contact, say, pushed } = await site(t),
    list = async (user, side) => (await call(user, side, 'GET')).data;
  const offices = (await call('admin', 'admin', 'GET', '/contacts')).data.filter(item => item.team);
  assert.deepEqual(
    offices.map(item => [item.title, item.email]),
    [
      ['Public Relations', ''],
      ['English Department', ''],
      ['Dean of Student Life', ''],
      ['Student Support Office', ''],
      ['Security Office', ''],
      ['University Events', ''],
      ['Faculty Advisor', 'adv1@x'],
      ['Faculty Advisor', 'adv2@x']
    ]
  );
  const id = offices[0].id;
  assert.equal((await contact('pr@x', 'club', 'MIU Administrator')).id, id, 'the office can start it too');
  assert.equal((await say('admin', 'admin', id, 'Hello PR')).status, 201);
  assert.deepEqual(
    [pushed.at(-1).emails, pushed.at(-1).message, pushed.at(-1).link.split('?')[0]],
    [['pr@x'], 'From MIU Administrator', '/dashboards/pr-dashboard.html']
  );
  assert.deepEqual(
    (await list('pr@x', 'club')).map(item => [item.title, item.fresh, item.canWrite]),
    [['MIU Administrator', true, true]]
  );
  assert.deepEqual((await call('admin', 'admin', 'GET', '?count=1')).data, { fresh: 0, open: 0 }, 'their own message is not unread');
  assert.equal((await call('pr@x', 'club', 'PUT', `/${id}/read`, { until: new Date(Date.now() + 1000) })).status, 200);
  assert.ok((await call('admin', 'admin', 'GET', `/${id}`)).data.messages[0].read);
  assert.equal((await say('pr@x', 'club', id, 'Hello')).status, 201);
  assert.deepEqual([pushed.at(-1).emails, pushed.at(-1).link.split('?')[0]], [['admin@x'], '/admin/support']);
  assert.deepEqual(
    (await list('admin', 'admin')).map(item => [item.title, item.team, item.fresh, item.last.mine]),
    [['Public Relations', true, true, false]]
  );
  assert.deepEqual((await call('admin', 'admin', 'GET', '?count=1')).data, { fresh: 1, open: 0 });
  assert.equal((await call('admin', 'admin', 'PUT', `/${id}/delete`, { until: new Date(Date.now() + 1000) })).status, 200);
  assert.equal((await list('admin', 'admin')).length, 0);
  assert.equal((await list('pr@x', 'club')).length, 1, 'the office keeps it');
  for (const user of ['dean@x', 'adv1@x', 'pres1@x', 'nobody'])
    assert.ok([401, 403].includes((await call(user, 'club', 'GET', `/${id}`)).status), user);
  // Each Faculty Advisor has their own.
  assert.equal((await say('admin', 'admin', offices[6].id, 'For advisor one')).status, 201);
  assert.deepEqual(pushed.at(-1).emails, ['adv1@x']);
  assert.equal((await say('adv1@x', 'club', offices[6].id, 'Thanks')).status, 201);
  assert.equal((await call('adv2@x', 'club', 'GET', `/${offices[6].id}`)).status, 403);
});

test('chat: read, answered, ended, started again; every side keeps the old messages', async t => {
  const { call, contact, say, chats } = await site(t),
    id = (await call('sara@x', 'student', 'GET', '/contacts')).data[0].id;
  assert.equal((await say('sara@x', 'student', id, 'My club is missing', { file: undefined })).status, 201);
  assert.deepEqual((await call('admin', 'admin', 'GET', '?count=1')).data, { fresh: 1, open: 0 });
  const first = (await call('admin', 'admin', 'GET', `/${id}`)).data.messages[0];
  chats.rows.push({
    ...chats.rows[0],
    _id: 'f'.repeat(24),
    key: 'later',
    text: 'Arrived meanwhile',
    createdAt: new Date(Date.now() + 5000)
  });
  await call('admin', 'admin', 'PUT', `/${id}/read`, { until: first.at });
  assert.deepEqual(
    chats.rows.map(row => Boolean(row.readAt)),
    [true, false],
    'only what was on the screen is read'
  );
  const later = chats.rows.pop();
  assert.deepEqual((await call('admin', 'admin', 'GET', '?count=1')).data, { fresh: 0, open: 1 }, 'seen, without an answer');
  chats.rows.push(later);
  await say('admin', 'admin', id, 'Fixed');
  assert.equal((await call('admin', 'admin', 'GET', '?count=1')).data.fresh, 1, 'the message nobody opened still waits');
  assert.equal((await call('sara@x', 'student', 'GET', '?count=1')).data.fresh, 1);
  await call('sara@x', 'student', 'PUT', `/${id}/react`, { message: chats.rows[2]._id, reaction: '🙏' });
  assert.equal((await call('sara@x', 'student', 'PUT', `/${id}/react`, { message: chats.rows[2]._id, reaction: '<b>' })).status, 400);
  assert.deepEqual((await call('admin', 'admin', 'GET', `/${id}`)).data.messages.find(item => item.text === 'Fixed').reactions, {
    person: '🙏',
    office: ''
  });
  const { version } = (await call('sara@x', 'student', 'GET', '/admin')).data;
  assert.deepEqual((await call('sara@x', 'student', 'GET', `/admin?seen=${version}`)).data, { same: true }, 'nothing new: a small answer');
  await call('sara@x', 'student', 'PUT', `/${id}/end`, { until: new Date(Date.now() + 9000) });
  assert.deepEqual((await call('admin', 'admin', 'GET', '?count=1')).data, { fresh: 0, open: 0 });
  await say('sara@x', 'student', id, 'A new question');
  const both = (await call('admin', 'admin', 'GET', `/${id}`)).data.messages;
  assert.deepEqual(both.map(item => Boolean(item.ended)).sort(), [false, true, true, true]);
  assert.equal((await call('sara@x', 'student', 'GET', `/${id}`)).data.messages.length, 4);
  // The administrator writes first to a student who never wrote; to somebody unknown never.
  assert.equal((await say('admin', 'admin', (await contact('admin', 'admin', 'Omar', 'omar')).id, 'Hello')).status, 201);
  const unknown = Buffer.from(JSON.stringify(['admin', 0, 'ghost@x', ''])).toString('base64url');
  assert.equal((await say('admin', 'admin', unknown, 'Hello')).status, 409);
});

test('chat: pressed twice is saved once; insults, spam, strange files and other sites are refused', async t => {
  const { call, say, chats, files } = await site(t),
    id = (await call('sara@x', 'student', 'GET', '/contacts')).data[0].id;
  const same = await Promise.all(
    Array.from({ length: 5 }, () => call('sara@x', 'student', 'POST', `/${id}`, { text: 'Once', key: 'same-key-1' }))
  );
  assert.ok(same.every(result => result.data.saved === true));
  assert.equal(chats.rows.length, 1);
  assert.equal((await call('sara@x', 'student', 'POST', `/${id}`, { text: 'x', key: 'evil-key-1' }, { 'x-evil': '1' })).status, 403);
  for (const text of ['', 'x'.repeat(1001), 'يا ابن الكلب', 'f u c k', 'a'.repeat(30)])
    assert.equal((await say('sara@x', 'student', id, text)).status, 400, text.slice(0, 20));
  const pdf = `data:application/pdf;base64,${Buffer.from('%PDF-1.4 test').toString('base64')}`;
  assert.equal(
    (await say('sara@x', 'student', id, '', { file: { name: 'a.pdf', data: pdf.replace('JVBER', 'AAAAA') } })).status,
    400,
    'a name proves nothing'
  );
  assert.equal(
    (
      await say('sara@x', 'student', id, '', {
        file: { name: 'x.html', data: `data:text/html;base64,${Buffer.from('<script>').toString('base64')}` }
      })
    ).status,
    400
  );
  const sent = await say('sara@x', 'student', id, '', { file: { name: 'تقرير "1".pdf', data: pdf } });
  assert.equal(sent.data.message.file.name, 'تقرير 1.pdf');
  const file = await call('admin', 'admin', 'GET', `/${id}/files/${sent.data.message.id}`);
  assert.equal(file.raw.toString(), '%PDF-1.4 test');
  assert.match(file.headers.get('content-disposition'), /^attachment/);
  assert.equal(file.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await call('omar@x', 'student', 'GET', `/${id}/files/${sent.data.message.id}`)).status, 403);
  assert.equal(files.rows.length, 1);
  assert.equal(chats.rows.length, 2);
});

test('message filter: ordinary Arabic, English and Franco pass', () => {
  for (const text of [
    'مش عارف احجز في الايفنت',
    'ana msh 3aref a7gez el event',
    'Class assignment, please assist',
    'الكسوة جميلة',
    'thanks!!!!',
    '👍',
    'هههههههه',
    'https://miu.edu.eg'
  ])
    assert.equal(refusedMessage(text), '', text);
  for (const text of ['كـسـم', 'shiiiit', 'ya 7omar', 'أحا']) assert.notEqual(refusedMessage(text), '', text);
  assert.equal(refusedMessage('Ok', ['ok', 'ok']), '');
  assert.match(refusedMessage('hello!', ['Hello', 'hello', 'HELLO']), /spam/);
});

test('chat lists: deleting and marking as read change only the list of whoever pressed', async t => {
  const { call, contact, say, chats } = await site(t),
    list = async (who, side) => (await call(who, side, 'GET')).data;
  const id = (await contact('pres1@x', 'club', 'Public Relations')).id,
    put = (who, side, what, until, headers) => call(who, side, 'PUT', `/${id}/${what}`, { until }, headers);
  await say('pres1@x', 'club', id, 'For PR');
  let [row] = await list('admin', 'admin');
  assert.deepEqual([row.fresh, row.waiting, row.canWrite, row.owns], [true, 1, false, true]);
  assert.equal((await put('admin', 'admin', 'read', row.last.at)).status, 200);
  assert.equal(chats.rows[0].readAt, undefined); // PR has not seen it
  [row] = await list('admin', 'admin');
  assert.deepEqual([row.fresh, row.waiting], [false, 1]);
  assert.equal((await list('pr@x', 'club'))[0].fresh, true);
  assert.equal((await put('admin', 'admin', 'delete', row.last.at)).status, 200);
  assert.deepEqual(
    [(await list('admin', 'admin')).length, (await list('pr@x', 'club')).length, (await list('pres1@x', 'club')).length],
    [0, 1, 1]
  );
  assert.equal((await put('pr@x', 'club', 'delete', row.last.at)).status, 200);
  assert.deepEqual([(await list('pr@x', 'club')).length, (await list('pres1@x', 'club')).length, chats.rows.length], [0, 1, 1]);
  for (const [who, headers] of [['vice1@x'], ['sso@x'], ['pres2@x'], ['pres1@x', { 'x-acting': '1' }]])
    assert.equal((await put(who, 'club', 'delete', row.last.at, headers)).status, 403, who);
  await new Promise(resolve => setTimeout(resolve, 5));
  await say('pres1@x', 'club', id, 'A second one'); // brings it back, without what was deleted
  assert.deepEqual(
    (await call('pr@x', 'club', 'GET', `/${id}`)).data.messages.map(item => item.text),
    ['A second one']
  );
  assert.equal((await list('admin', 'admin'))[0].last.text, 'A second one');
  assert.equal((await call('pres1@x', 'club', 'GET', `/${id}`)).data.messages.length, 2);
});

test('chat: a role added in Admin that reviews requests is an office by itself, until it is deleted', async t => {
  const { call, contact, say, pushed, roles } = await site(t, true),
    titles = async (...who) => (await call(...who, 'GET', '/contacts')).data.map(item => item.title);
  assert.ok((await titles('pres1@x', 'club')).includes('Events Team'));
  assert.ok(!(await titles('pres1@x', 'club')).includes('Readers'), 'a role without requests has no chats');
  assert.ok(!(await titles('pres2@x', 'club')).includes('Events Team'), 'nobody in the role works with this club');
  assert.ok((await titles('admin', 'admin')).includes('Events Team'));
  const { id } = await contact('pres1@x', 'club', 'Events Team');
  assert.equal((await say('pres1@x', 'club', id, 'Hello team')).status, 201);
  assert.deepEqual(
    [pushed.at(-1).emails, pushed.at(-1).link.split('&')[0]],
    [['ev@x'], '/dashboards/custom-role.html?role=custom_events_team']
  );
  assert.equal((await say('ev@x', 'club', id, 'Hello club')).status, 201);
  assert.equal((await call('pr@x', 'club', 'GET', `/${id}`)).status, 403);
  const other = Buffer.from(JSON.stringify(['custom_events_team', 2, 'pres2@x', ''])).toString('base64url');
  assert.equal((await call('ev@x', 'club', 'GET', `/${other}`)).status, 403, 'only the clubs of the person');
  roles.shift();
  assert.ok(!(await titles('pres1@x', 'club')).includes('Events Team'));
  const { data } = await call('pres1@x', 'club', 'GET', `/${id}`);
  assert.deepEqual([data.title, data.canWrite, data.messages.length], ['Events Team', false, 2], 'still there to read');
  assert.equal((await say('pres1@x', 'club', id, 'Anyone?')).status, 409);
});
