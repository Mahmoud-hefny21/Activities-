// Every conversation of the site: a student with the administrator ("Help & support"), and a club's president or vice
// president with their Faculty Advisor or another office of the approval team. Only the two sides can open one, and the administrator, who looks at the clubs' conversations without writing in them or marking them as read for the office.
// The administrator also writes to the offices themselves, who see "MIU Administrator" and answer.
// Deleting takes a conversation off the list of the side that deleted it: the messages stay for the other side, and a new one brings it back.
// In an office's dashboard ("open as") the administrator writes as that office; what they wrote is saved with their own address (author).
// The browser side is client/components/shared/chats.jsx.
const { createHash } = require('node:crypto');
const documents = require('../../database/document');
const db = require('../../database');
const { displayMiuId } = require('../../public/assets/js/student-fields');
const { readChatFile } = require('../security/attachment-validation');
const { staffRoleAssignments } = require('../staff/staff-google-auth');
const ROLE_NAMES = require('../staff/role-names.json');
const { refusedMessage } = require('../security/message-filter');
const { isCustomRole, customDashboardUrl } = require('../staff/staff-role-keys');

// The offices of the approval team. A role added in Admin that reviews requests is one more (customRoles), for as long as it exists and is on.
const CLUB_OFFICES = ['supervisor', 'pr', 'english', 'dean', 'sso', 'security', 'miu_events'],
  LEADERS = ['president', 'vice_president'],
  REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
// A conversation is (office, clubId, email, staff): "email" is the student or the club's leader, "staff" the Faculty
// Advisor it is with; the other offices and the administrator answer as an office, so theirs is ''.
// The administrator with an office: "email" is ADMIN and there is no club, so there the administrator is the person.
const ADMIN = 'admin',
  withOffice = thread => thread.email === ADMIN && !thread.clubId;
const schema = new documents.Schema(
  {
    office: {
      type: String,
      validate: value => value === 'admin' || CLUB_OFFICES.includes(value) || isCustomRole(value),
      required: true,
      maxlength: 40
    },
    clubId: { type: Number, default: 0 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    staff: { type: String, default: '', lowercase: true, trim: true, maxlength: 254 },
    from: { type: String, enum: ['person', 'office'], required: true, maxlength: 10 },
    author: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    text: { type: String, default: '', trim: true, maxlength: 1000 },
    fileId: { type: documents.Schema.Types.ObjectId, ref: 'ChatFile', default: null },
    fileName: { type: String, default: '', maxlength: 160 },
    fileType: { type: String, default: '', maxlength: 120 },
    fileSize: { type: Number, default: 0 },
    key: { type: String, required: true, unique: true, maxlength: 340 }, // made by the browser: sending again never saves twice
    readAt: { type: Date, default: null }, // the other side opened it
    endedAt: { type: Date, default: null }, // the chat this message is in was ended
    personDeletedAt: { type: Date, default: null }, // off the list of this side
    officeDeletedAt: { type: Date, default: null },
    adminDeletedAt: { type: Date, default: null }, // the administrator looking at a club's conversation with an office
    adminReadAt: { type: Date, default: null },
    personReaction: { type: String, default: '', maxlength: 8 },
    officeReaction: { type: String, default: '', maxlength: 8 }
  },
  { timestamps: true }
);
schema.index({ office: 1, clubId: 1, email: 1, createdAt: 1 });
// The bytes of an attachment, apart so that a list of messages never reads them. They leave only through the chat's own address.
const ChatFile = db.bindModel(
  documents.models.ChatFile ||
    documents.model('ChatFile', new documents.Schema({ data: { type: String, required: true } }, { timestamps: true }))
);
const ChatMessage = db.bindModel(documents.models.ChatMessage || documents.model('ChatMessage', schema));

const HOURLY = 30;
const isOffice = role => role.enabled && role.modules.includes('requests');
const keysOf = ({ office, clubId, email, staff }) => ({ office, clubId: Number(clubId) || 0, email, staff: staff || '' });
const idOf = thread => Buffer.from(JSON.stringify(Object.values(keysOf(thread)))).toString('base64url');
function threadOf(id) {
  try {
    const [office, clubId, email, staff] = JSON.parse(Buffer.from(String(id), 'base64url').toString('utf8'));
    return typeof email === 'string' && typeof staff === 'string' && Number.isSafeInteger(clubId) ? { office, clubId, email, staff } : null;
  } catch {
    return null;
  }
}
const shown = row => ({
  id: String(row._id),
  from: row.from,
  text: row.text,
  at: row.createdAt,
  read: row.readAt || null,
  ended: row.endedAt || null,
  file: row.fileId ? { name: row.fileName, type: row.fileType, size: row.fileSize } : null,
  reactions: { person: row.personReaction || '', office: row.officeReaction || '' }
});
const unread = (rows, me) => rows.some(row => row.from !== me && !row.readAt && (me === 'person' || !row.endedAt));
// What still needs this side: an office owes an answer (or has not opened a message), a person has something to read.
function waiting(rows, me) {
  if (me === 'person') return rows.filter(row => row.from === 'office' && !row.readAt).length;
  const answered = rows.findLast(row => row.from === 'office')?.createdAt || 0;
  return rows.filter(row => row.from === 'person' && !row.endedAt && (!row.readAt || new Date(row.createdAt) > new Date(answered))).length;
}

function registerChats(
  app,
  {
    StudentAccount,
    ClubAccount,
    Club,
    AccountPhoto,
    clubsOf,
    requireStudentAuth,
    requireAdmin,
    getStudent,
    getAccount,
    isActing = () => false,
    sameOrigin,
    databaseReady,
    push = async () => {},
    customRoles = { find: () => ({ lean: async () => [] }) },
    adminEmail = () => '',
    model = ChatMessage,
    files = ChatFile
  }
) {
  // Who may see what, decided only here. me: the side they write as. readOnly: looking on, nothing is written.
  const viewers = {
    student: async (req, res) => {
      const email = (req.studentAccount || (await getStudent(req, res)))?.email;
      return !email ? { refused: 401 } : { me: 'person', email, scope: { office: 'admin', clubId: 0, email }, may: () => true };
    },
    admin: async () => ({ me: 'office', admin: true, email: adminEmail().toLowerCase() || 'admin', scope: {}, may: () => true }),
    club: async (req, res) => {
      const account = await getAccount(req, res),
        role = account?.role,
        email = String(account?.email || '').toLowerCase(),
        acting = isActing(req);
      if (!account) return { refused: 401 };
      if (LEADERS.includes(role) && account.clubId) {
        // A club's leader is a student: nobody writes in their name, the administrator only reads.
        const leader = acting
          ? (await staffAccounts()).find(item => item.role === role && item.clubId === account.clubId)?.email || ''
          : email;
        return {
          me: 'person',
          email: leader,
          clubId: account.clubId,
          readOnly: acting,
          scope: { clubId: account.clubId, email: leader },
          may: thread => thread.office === 'admin' || CLUB_OFFICES.includes(thread.office) || isCustomRole(thread.office)
        };
      }
      if (role === 'supervisor') {
        const clubs = (account.assignedClubIds || []).map(Number);
        return {
          me: 'office',
          office: role,
          email,
          clubs,
          acting,
          scope: { office: role, ...(!acting && { staff: email }) },
          may: thread => clubs.includes(thread.clubId) || (!acting && withOffice(thread))
        };
      }
      if (CLUB_OFFICES.includes(role))
        return { me: 'office', office: role, email, scope: { office: role }, may: thread => thread.clubId > 0 || withOffice(thread) };
      const custom = account.customRoles?.find(item => item.key === role && isOffice(item));
      if (custom) {
        const clubs = custom.scope === 'clubs' ? (account.assignedClubIds || []).map(Number) : null;
        return {
          me: 'office',
          office: role,
          email,
          clubs,
          scope: { office: role },
          may: thread => withOffice(thread) || (thread.clubId > 0 && (!clubs || clubs.includes(thread.clubId)))
        };
      }
      return { refused: 403 };
    }
  };
  const allowed = (viewer, thread) => Object.entries(viewer.scope).every(([key, value]) => thread[key] === value) && viewer.may(thread);
  // The side this viewer writes as in this conversation.
  const sideOf = (viewer, thread) => (viewer.admin && withOffice(thread) ? 'person' : viewer.me);
  const watches = (viewer, thread) => Boolean(viewer.admin) && thread.office !== 'admin' && !withOffice(thread);
  const writes = (viewer, thread) => !viewer.readOnly && !watches(viewer, thread);
  // The list belongs to its owner: nobody in their place deletes from it or marks as read.
  const owns = viewer => !viewer.readOnly && !viewer.acting;
  const deletedAt = (viewer, thread) => `${watches(viewer, thread) ? 'admin' : sideOf(viewer, thread)}DeletedAt`;

  const staffAccounts = async () =>
    (await ClubAccount.find({}).select('email role clubId committee assignedClubIds roleAssignments').lean()).flatMap(account =>
      staffRoleAssignments(account).map(item => ({ ...item, email: account.email.toLowerCase() }))
    );
  const addedRoles = () => customRoles.find({}).lean();
  // Who in a role added in Admin works with this club.
  const works = (role, clubId) => item =>
    item.role === role.key && (role.scope === 'global' || !clubId || item.assignedClubIds.includes(clubId));
  // An office with the club or administrator (clubId, email) it talks to: the Faculty Advisors one by one.
  const officeThreads = async (staff, clubId, email) =>
    [
      ...CLUB_OFFICES,
      ...(await addedRoles()).filter(role => isOffice(role) && staff.some(works(role, clubId))).map(role => role.key)
    ].flatMap(office =>
      office !== 'supervisor'
        ? [{ office, clubId, email, staff: '' }]
        : [
            ...new Set(
              staff.filter(item => item.role === office && (!clubId || item.assignedClubIds.includes(clubId))).map(item => item.email)
            )
          ].map(advisor => ({ office, clubId, email, staff: advisor }))
    );
  // Everyone this viewer may write to.
  async function contacts(viewer, query = '') {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean),
      fits = (...values) => words.every(word => values.join(' ').toLowerCase().includes(word));
    if (viewer.admin) {
      // The offices and the clubs' leaders at once; students only by a search.
      const [clubs, staff, students] = await Promise.all([
        Club.find({ archivedAt: null }).select('id name').lean(),
        staffAccounts(),
        // shortcut: reads every student's name for one search, move the match into SQL if there are ever tens of thousands
        words.join('').length < 2 ? [] : StudentAccount.find({}).select('email name universityId').lean()
      ]);
      const club = new Map(clubs.map(item => [item.id, item.name])),
        name = new Map(students.map(item => [item.email, item.name]));
      const leaders = staff
        .filter(
          item => LEADERS.includes(item.role) && club.has(item.clubId) && fits(club.get(item.clubId), name.get(item.email), item.email)
        )
        .sort((a, b) => club.get(a.clubId).localeCompare(club.get(b.clubId)) || a.role.localeCompare(b.role))
        .map(item => ({ office: 'admin', clubId: item.clubId, email: item.email, staff: '' }));
      const custom = new Map((await addedRoles()).map(role => [role.key, role.name]));
      const offices = (await officeThreads(staff, 0, ADMIN))
        .sort((a, b) => Boolean(a.staff) - Boolean(b.staff))
        .filter(thread => fits(ROLE_NAMES[thread.office] || custom.get(thread.office), name.get(thread.staff), thread.staff));
      return [
        ...offices,
        ...new Map(leaders.map(thread => [idOf(thread), thread])).values(),
        ...students
          .filter(item => fits(item.name, item.email, displayMiuId(item.universityId, item.email)))
          .slice(0, 8)
          .map(item => ({ office: 'admin', clubId: 0, email: item.email, staff: '' }))
      ];
    }
    if (viewer.scope.office === 'admin') return [{ ...viewer.scope, staff: '' }];
    const staff = await staffAccounts();
    if (viewer.me === 'person')
      return [
        { office: 'admin', clubId: viewer.clubId, email: viewer.email, staff: '' },
        ...(await officeThreads(staff, viewer.clubId, viewer.email))
      ];
    const open = new Set((await Club.find({ archivedAt: null }).select('id').lean()).map(club => club.id));
    // The Faculty Advisor's name in the conversation is always the club's own advisor, also for the administrator in their place.
    const advisors = clubId =>
      viewer.acting
        ? staff.filter(item => item.role === 'supervisor' && item.assignedClubIds.includes(clubId)).map(item => item.email)
        : [viewer.email];
    const leaders = staff
      .filter(item => LEADERS.includes(item.role) && open.has(item.clubId) && (!viewer.clubs || viewer.clubs.includes(item.clubId)))
      .flatMap(item =>
        (viewer.office === 'supervisor' ? advisors(item.clubId) : ['']).map(staff => ({
          office: viewer.office,
          clubId: item.clubId,
          email: item.email,
          staff
        }))
      );
    const own = { office: viewer.office, clubId: 0, email: ADMIN, staff: viewer.office === 'supervisor' ? viewer.email : '' };
    return [...(viewer.may(own) ? [own] : []), ...new Map(leaders.map(thread => [idOf(thread), thread])).values()]; // a role given twice is one person
  }
  // The other side of each conversation, in words.
  async function described(viewer, threads) {
    const emails = [...new Set(threads.flatMap(({ thread }) => [thread.email, thread.staff]).filter(Boolean))],
      clubIds = [...new Set(threads.map(({ thread }) => thread.clubId).filter(Boolean))];
    const [accounts, photos, clubs, staff, roles] = await Promise.all([
      StudentAccount.find({ email: { $in: emails } })
        .select('email name universityId major phone')
        .lean(),
      AccountPhoto.find({ email: { $in: emails } })
        .select('email url')
        .lean(),
      clubIds.length
        ? Club.find({ id: { $in: clubIds } })
            .select('id name')
            .lean()
        : [],
      clubIds.length && viewer.me === 'office' ? staffAccounts() : [],
      threads.some(({ thread }) => isCustomRole(thread.office)) ? addedRoles() : []
    ]);
    const account = new Map(accounts.map(item => [item.email, item])),
      photo = new Map(photos.map(item => [item.email, item.url])),
      club = new Map(clubs.map(item => [item.id, item.name]));
    return threads.map(({ thread, rows = [] }) => {
      const me = sideOf(viewer, thread),
        person = withOffice(thread) ? { name: ROLE_NAMES.admin } : account.get(thread.email) || {},
        custom = roles.find(item => item.key === thread.office),
        last = rows.at(-1),
        unseen = watches(viewer, thread) ? rows.filter(row => !row.adminReadAt) : [];
      // A role that was deleted keeps its old conversations, to read.
      const office =
          ROLE_NAMES[thread.office] ||
          custom?.name ||
          thread.office
            .slice(7)
            .replaceAll('_', ' ')
            .replace(/\b./g, letter => letter.toUpperCase()),
        gone = isCustomRole(thread.office) && !(custom && isOffice(custom));
      const role = staff.find(item => item.email === thread.email && item.clubId === thread.clubId && LEADERS.includes(item.role))?.role;
      return {
        id: idOf(thread),
        office,
        club: club.get(thread.clubId) || '',
        team: withOffice(thread),
        email: withOffice(thread) ? thread.staff : thread.email,
        canWrite: writes(viewer, thread) && !gone,
        owns: owns(viewer),
        waiting: unseen.length || waiting(rows, me),
        fresh: unseen.length > 0 || (!watches(viewer, thread) && unread(rows, me)),
        title: me === 'person' ? office : person.name || thread.email,
        note:
          me === 'person'
            ? account.get(thread.staff)?.name || thread.staff
            : withOffice(thread)
              ? ''
              : thread.clubId
                ? [club.get(thread.clubId), ROLE_NAMES[role]].filter(Boolean).join(' · ')
                : thread.email,
        photo: me === 'person' ? '' : photo.get(thread.email) || '',
        ...(viewer.admin && {
          facts: withOffice(thread)
            ? [['Email', thread.staff]]
            : thread.clubId
              ? [
                  ['Club', club.get(thread.clubId)],
                  ['With', [office, account.get(thread.staff)?.name || thread.staff].filter(Boolean).join(' · ')],
                  ['Email', thread.email]
                ]
              : [
                  ['MIU ID', displayMiuId(person.universityId, thread.email)],
                  ['Major', person.major],
                  ['Phone', person.phone]
                ]
        }),
        last: last ? { mine: last.from === me, text: last.text || last.fileName, at: last.createdAt } : null
      };
    });
  }
  const rowsOf = async (viewer, thread) =>
    (await model.find(keysOf(thread)).sort({ createdAt: 1 }).lean()).filter(row => !row[deletedAt(viewer, thread)]);

  async function notify(viewer, thread, row) {
    const side = sideOf(viewer, thread),
      [me] = await described({ me: side === 'person' ? 'office' : 'person', scope: {} }, [{ thread }]),
      chat = `chat=${encodeURIComponent(idOf(thread))}`;
    let emails = [],
      externalIds = [],
      link = `/club-dashboard?${chat}`;
    if (side === 'office' && !withOffice(thread)) {
      if (!thread.clubId) {
        const student = await StudentAccount.findOne({ email: thread.email }).select('_id').lean();
        externalIds = student ? [String(student._id)] : [];
        link = '/?support=1';
      } else emails = [thread.email];
    } else if (side === 'office' || thread.office === 'admin') {
      emails = [adminEmail().toLowerCase()];
      link = `/admin/support?${chat}`;
    } else if (isCustomRole(thread.office)) {
      const role = (await addedRoles()).find(item => item.key === thread.office);
      emails = (await staffAccounts()).filter(works(role, thread.clubId)).map(item => item.email);
      link = `${customDashboardUrl(thread.office)}&${chat}`;
    } else {
      emails = thread.staff ? [thread.staff] : (await staffAccounts()).filter(item => item.role === thread.office).map(item => item.email);
      link = `/dashboards/${thread.office.replaceAll('_', '-')}-dashboard.html?${thread.staff && thread.clubId ? `club=${thread.clubId}&` : ''}${chat}`;
    }
    // The words of the message stay on the site: a notification passes through another company.
    await push({
      eventKey: `chat:${row._id}`,
      title: 'New message',
      message: `From ${me.title}${me.club && side === 'person' ? ` · ${me.club}` : ''}`,
      link,
      emails,
      externalIds
    });
  }

  const refuse = (status, message) => {
    throw Object.assign(new Error(message), { status });
  };
  const route =
    (side, work, may = writes) =>
    async (req, res) => {
      res.set('Cache-Control', 'no-store');
      try {
        if (!databaseReady()) refuse(503, 'Chat is temporarily unavailable. Try again.');
        if (req.method !== 'GET' && !sameOrigin(req)) refuse(403, 'Reload the page and try again.');
        const viewer = await viewers[side](req, res);
        if (viewer.refused) refuse(viewer.refused, 'You cannot open this chat.');
        const thread = !req.params.id
          ? null
          : side === 'student' && req.params.id === 'admin'
            ? { ...viewer.scope, staff: '' }
            : threadOf(req.params.id);
        if (req.params.id && (!thread || !allowed(viewer, thread))) refuse(403, 'You cannot open this chat.');
        if (thread && req.method !== 'GET' && !may(viewer, thread)) refuse(403, 'You can read this chat only.');
        const body = req.body || {};
        req.body = {}; // the activity log keeps the fields of a request, never what a chat says
        await work(req, res, viewer, thread, body);
      } catch (error) {
        if (!error.status) console.error('Chat failed:', error.name);
        if (!res.headersSent)
          res
            .status(error.status || 503)
            .json({
              message: error.status ? error.message : req.method === 'GET' ? 'Could not load the chat. Try again.' : 'Not saved. Try again.'
            });
      }
    };
  // Only what this side saw on the screen: a message that arrives meanwhile stays unread and open.
  const seen = body => {
    const at = new Date(body.until);
    if (Number.isNaN(at.getTime())) refuse(400, 'Reload the page and try again.');
    return { $lte: at };
  };

  async function conversations(viewer) {
    const threads = new Map();
    for (const row of await model.find(viewer.scope).sort({ createdAt: 1 }).lean()) {
      if (!allowed(viewer, keysOf(row)) || row[deletedAt(viewer, row)]) continue;
      const id = idOf(row);
      if (!threads.has(id)) threads.set(id, { thread: keysOf(row), rows: [] });
      threads.get(id).rows.push(row);
    }
    return [...threads.values()];
  }
  // fresh: conversations with a message this side has not seen. open: seen, and still without an answer.
  async function countOf(viewer) {
    const lists = viewer.refused ? [] : (await conversations(viewer)).filter(({ thread }) => writes(viewer, thread));
    const fresh = lists.filter(({ thread, rows }) => unread(rows, sideOf(viewer, thread))).length;
    return { fresh, open: lists.filter(({ thread, rows }) => waiting(rows, sideOf(viewer, thread))).length - fresh };
  }
  // The numbers on the cards and in the sidebars, for whoever is signed in.
  app.get('/api/chats/inbox', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
      res.json({ student: await countOf(await viewers.student(req, res)), club: await countOf(await viewers.club(req, res)) });
    } catch (error) {
      console.error('Inbox failed:', error.name);
      res.status(503).json({ message: 'Messages could not be checked.' });
    }
  });

  for (const [side, guard] of [
    ['student', requireStudentAuth],
    ['club', (req, res, next) => next()],
    ['admin', requireAdmin]
  ]) {
    const base = `/api/chats/${side}`;
    app.get(
      base,
      guard,
      route(side, async (req, res, viewer) => {
        if (req.query.count) return res.json(await countOf(viewer));
        res.json((await described(viewer, await conversations(viewer))).sort((a, b) => new Date(b.last.at) - new Date(a.last.at)));
      })
    );
    app.get(
      `${base}/contacts`,
      guard,
      route(side, async (req, res, viewer) =>
        res.json(
          await described(
            viewer,
            (await contacts(viewer, String(req.query.q || '').slice(0, 100))).map(thread => ({ thread }))
          )
        )
      )
    );
    app.get(
      `${base}/:id`,
      guard,
      route(side, async (req, res, viewer, thread) => {
        const rows = await rowsOf(viewer, thread),
          version = createHash('sha1')
            .update(JSON.stringify(rows.map(shown)))
            .digest('base64url');
        if (req.query.seen === version) return res.json({ same: true }); // asked again and nothing is new: one small answer
        const [about] = await described(viewer, [{ thread, rows }]);
        if (viewer.admin && !thread.clubId && !withOffice(thread))
          about.facts.push(['Clubs', (await clubsOf({ email: thread.email })).map(item => item.join(', ')).join(' · ') || 'None']);
        res.json({ ...about, me: sideOf(viewer, thread), version, messages: rows.map(shown) });
      })
    );
    // Answers only with a row that is in the database.
    app.post(
      `${base}/:id`,
      guard,
      route(side, async (req, res, viewer, thread, body) => {
        const text = String(body.text || '')
            .replace(/\r\n/g, '\n')
            .trim(),
          given = String(body.key || ''),
          file = body.file ? readChatFile(body.file.data) : null;
        if (body.file && !file) refuse(400, 'Choose a photo, PDF, Word, Excel or PowerPoint file up to 3 MB.');
        if ((!text && !file) || text.length > 1000) refuse(400, text ? 'Write up to 1,000 characters.' : 'Write a message.');
        if (!/^[\w-]{8,64}$/.test(given)) refuse(400, 'Reload the page and try again.');
        const recent = await model
          .find({ author: viewer.email, createdAt: { $gte: new Date(Date.now() - 600000) } })
          .sort({ createdAt: -1 })
          .select('text key')
          .lean();
        const key = `${viewer.email}:${given}`,
          saved = async () => {
            const row = await model.findOne({ key, ...keysOf(thread) }).lean();
            return row && res.json({ saved: true, message: shown(row) });
          };
        if (await saved()) return;
        const refused = refusedMessage(
          text,
          recent.map(row => row.text)
        );
        if (refused) refuse(400, refused);
        const known =
          viewer.admin && !withOffice(thread)
            ? thread.clubId
              ? (await staffAccounts()).some(
                  item => item.email === thread.email && item.clubId === thread.clubId && LEADERS.includes(item.role)
                )
              : await StudentAccount.exists({ email: thread.email })
            : (await contacts(viewer)).some(item => idOf(item) === idOf(thread));
        if (!known) refuse(409, 'This person cannot get messages here any more.');
        if (
          viewer.me === 'person' &&
          (await model.countDocuments({ author: viewer.email, from: 'person', createdAt: { $gte: new Date(Date.now() - 3600000) } })) >=
            HOURLY
        )
          refuse(429, 'Too many messages. Try again in an hour.');
        let row, stored;
        try {
          stored = file && (await files.create({ data: file.bytes.toString('base64') }));
          const attached = file
            ? {
                fileId: stored._id,
                fileName:
                  String(body.file.name || '')
                    .replace(/[\u0000-\u001f"\\/]/g, '')
                    .trim()
                    .slice(0, 160) || 'File',
                fileType: file.type,
                fileSize: file.bytes.length
              }
            : {};
          row = await model.create({ ...keysOf(thread), from: sideOf(viewer, thread), author: viewer.email, text, key, ...attached });
        } catch (error) {
          if (stored) await files.deleteOne({ _id: stored._id }).catch(() => {});
          if (error.code === 11000 && (await saved())) return; // pressed twice at the same moment
          throw error;
        }
        res.status(201).json({ saved: true, message: shown(row) });
        await notify(viewer, thread, row).catch(error => console.error('Chat push failed:', error.name));
      })
    );
    app.get(
      `${base}/:id/files/:message`,
      guard,
      route(side, async (req, res, viewer, thread) => {
        const row =
          /^[0-9a-f]{24}$/.test(req.params.message) && (await model.findOne({ _id: req.params.message, ...keysOf(thread) }).lean());
        const file = row?.fileId && (await files.findOne({ _id: String(row.fileId) }).lean());
        if (!file) refuse(404, 'This file no longer exists.');
        res.set({
          'Content-Type': row.fileType,
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'Content-Disposition': `${row.fileType.startsWith('image/') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.fileName)}`
        });
        res.end(Buffer.from(file.data, 'base64'));
      })
    );
    app.put(
      `${base}/:id/read`,
      guard,
      route(
        side,
        async (req, res, viewer, thread, body) => {
          if (viewer.acting) return res.json({ saved: true }); // the advisor has not seen it
          const field = watches(viewer, thread) ? 'adminReadAt' : 'readAt';
          await model.updateMany(
            {
              ...keysOf(thread),
              ...(field === 'readAt' && { from: sideOf(viewer, thread) === 'person' ? 'office' : 'person' }),
              [field]: null,
              createdAt: seen(body)
            },
            { $set: { [field]: new Date() } }
          );
          res.json({ saved: true });
        },
        viewer => !viewer.readOnly
      )
    );
    app.put(
      `${base}/:id/delete`,
      guard,
      route(
        side,
        async (req, res, viewer, thread, body) => {
          const field = deletedAt(viewer, thread);
          await model.updateMany({ ...keysOf(thread), [field]: null, createdAt: seen(body) }, { $set: { [field]: new Date() } });
          res.json({ saved: true });
        },
        owns
      )
    );
    app.put(
      `${base}/:id/end`,
      guard,
      route(side, async (req, res, viewer, thread, body) => {
        await model.updateMany({ ...keysOf(thread), endedAt: null, createdAt: seen(body) }, { $set: { endedAt: new Date() } });
        res.json({ saved: true });
      })
    );
    app.put(
      `${base}/:id/react`,
      guard,
      route(side, async (req, res, viewer, thread, body) => {
        const { message, reaction = '' } = body;
        if ((reaction && !REACTIONS.includes(reaction)) || !/^[0-9a-f]{24}$/.test(message)) refuse(400, 'Reload the page and try again.');
        const result = await model.updateOne(
          { _id: message, ...keysOf(thread) },
          { $set: { [`${sideOf(viewer, thread)}Reaction`]: reaction } }
        );
        if (!result.matchedCount) refuse(404, 'This message no longer exists.');
        res.json({ saved: true });
      })
    );
  }
}
module.exports = { ChatMessage, ChatFile, registerChats };
