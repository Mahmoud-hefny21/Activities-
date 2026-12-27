const { createHash } = require('node:crypto');
const { refusedMessage } = require('../security/message-filter');
const documents = require('../../database/document');
const { feedEntryKey, parseFeedEntryKey } = require('./feed-entry');

const schema = new documents.Schema(
  {
    entryKey: { type: String, required: true, maxlength: 64 },
    accountKey: { type: String, required: true, maxlength: 24 },
    kind: { type: String, required: true, enum: ['like', 'comment'] },
    displayName: { type: String, maxlength: 80 },
    body: { type: String, maxlength: 1000 }
  },
  { timestamps: true }
);
schema.index({ entryKey: 1, kind: 1, createdAt: -1, _id: -1 });
schema.index({ accountKey: 1, kind: 1, entryKey: 1 });

const FeedInteraction = require('../../database').bindModel(documents.models.FeedInteraction || documents.model('FeedInteraction', schema));
const commentPageSize = 20;
const actorKey = account => (/^[0-9a-f]{24}$/.test(String(account?._id)) ? String(account._id) : '');
const interactionId = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24);

function registerFeedInteractions(
  app,
  {
    Club,
    ensureReady,
    requireLiveDatabase,
    getStudentAccount,
    sameOrigin,
    model = FeedInteraction,
    isAdminSessionValid = async () => false,
    getStaffAccount = async () => null,
    StudentAccount = null,
    AccountPhoto = null
  }
) {
  // Moderators (admin and software development) may remove any comment. Checked on the server for every request.
  async function isModerator(req, res) {
    try {
      if (await isAdminSessionValid(req, res)) return true;
      return ['admin', 'software_development'].includes((await getStaffAccount(req, res))?.role);
    } catch {
      return false;
    }
  }
  // Commenter profile: full name and account photo when available; never the address itself.
  async function profiles(accountKeys) {
    const result = new Map();
    if (!StudentAccount || !accountKeys.length) return result;
    try {
      const accounts = await StudentAccount.find({ _id: { $in: accountKeys } })
        .select('_id name email')
        .lean();
      const addresses = accounts.map(account => String(account.email || '').toLowerCase());
      const photos =
        AccountPhoto && accounts.length
          ? await AccountPhoto.find({ email: { $in: addresses } })
              .select('email url')
              .lean()
          : [];
      const photoBy = new Map(photos.map(photo => [String(photo.email).toLowerCase(), photo.url || '']));
      accounts.forEach((account, index) =>
        result.set(String(account._id), {
          name: String(account.name || '')
            .trim()
            .slice(0, 80),
          photo: photoBy.get(addresses[index]) || ''
        })
      );
    } catch {
      /* Comments stay readable with their stored display name. */
    }
    return result;
  }
  const validBody = value => {
    const body = typeof value === 'string' ? value.trim() : '';
    return body && body.length <= 1000 ? body : '';
  };
  const safe = handler => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      await ensureReady();
      if (requireLiveDatabase(res)) await handler(req, res);
    } catch (error) {
      // Message and code location only (never request data), so a failure can be traced to its line.
      const where =
        String(error?.stack || '')
          .split('\n')
          .find(line => /services|database/.test(line))
          ?.trim() || '';
      console.error(
        'Feed interaction failed:',
        error?.code || error?.name,
        `${req.method} ${req.route?.path || ''}`,
        String(error?.message || '').slice(0, 200),
        where.replace(/\(.*[\\/]/, '(').slice(0, 160)
      );
      res.status(503).json({ message: 'Feed interactions are temporarily unavailable. Please try again.' });
    }
  };
  const write = handler =>
    safe(async (req, res) => {
      if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload the Feed and try again.' });
      const account = await getStudentAccount(req, res);
      const accountKey = actorKey(account);
      if (!accountKey) return res.status(401).json({ message: 'Sign in with your MIU account to interact with posts.' });
      await handler(req, res, account, accountKey);
    });
  async function findEntry(key) {
    const target = parseFeedEntryKey(key);
    if (!target) return null;
    const { clubId, collection } = target;
    const club = await Club.findOne({ id: clubId, archivedAt: null }).select(`id name image updatedAt ${collection}`).lean();
    const items = Array.isArray(club?.[collection]) ? club[collection] : [];
    const index = items.findIndex(item => feedEntryKey(clubId, collection, item) === key);
    if (index < 0) return null;
    const item = items[index];
    if (
      collection === 'events'
        ? !String(item.title || '').trim() || !item.date
        : ![item.title, item.text, item.description].some(value => String(value || '').trim())
    )
      return null;
    return { clubId, clubName: club.name, clubImage: club.image, updatedAt: club.updatedAt, collection, index, item };
  }
  async function requireEntry(key, res) {
    const entry = await findEntry(key);
    if (!entry) res.status(404).json({ message: 'This post is no longer available.' });
    return entry;
  }
  // Replies are stored as comments keyed 'r:<parent comment id>' and hearts on a comment as likes keyed
  // 'c:<comment id>', so the existing table (kinds 'like' and 'comment') needs no change.
  const replyKey = id => `r:${id}`;
  const commentLikeKey = id => `c:${id}`;
  async function findComment(postKey, id) {
    if (!/^[a-f0-9]{24}$/.test(String(id))) return null;
    const comment = await model.findOne({ _id: id, kind: 'comment' }).select('_id entryKey accountKey').lean();
    if (!comment) return null;
    if (comment.entryKey === postKey) return comment;
    const parentId = /^r:([a-f0-9]{24})$/.exec(comment.entryKey)?.[1];
    const parent = parentId && (await model.findOne({ _id: parentId, entryKey: postKey, kind: 'comment' }).select('_id').lean());
    return parent ? { ...comment, parentId } : null;
  }
  async function readSummary(entryKeys, accountKey) {
    const group = model.aggregate([
      { $match: { entryKey: { $in: entryKeys } } },
      { $group: { _id: { entryKey: '$entryKey', kind: '$kind' }, count: { $sum: 1 } } }
    ]);
    const own = accountKey
      ? model
          .find({ entryKey: { $in: entryKeys }, accountKey, kind: 'like' })
          .select('entryKey')
          .lean()
      : [];
    const [groups, likes] = await Promise.all([group, own]);
    const byKey = Object.fromEntries(entryKeys.map(key => [key, { likes: 0, comments: 0, liked: false }]));
    // Ignore any row for a post that was not asked for instead of failing the whole request.
    for (const row of groups) {
      const summary = byKey[row?._id?.entryKey];
      if (summary) summary[row._id.kind === 'like' ? 'likes' : 'comments'] = row.count;
    }
    for (const like of likes) {
      const summary = byKey[like?.entryKey];
      if (summary) summary.liked = true;
    }
    return byKey;
  }
  async function saveOnce(record) {
    try {
      await model.updateOne({ _id: record._id }, { $setOnInsert: record }, { upsert: true, runValidators: true });
    } catch (error) {
      // Concurrent retries can both attempt the same insert.
      if (error.code !== 11000 || !(await model.exists({ _id: record._id }))) throw error;
    }
  }

  app.get(
    '/api/feed-interactions',
    safe(async (req, res) => {
      const keys = [
        ...new Set(
          String(req.query.entries || '')
            .split(',')
            .filter(Boolean)
        )
      ];
      if (!keys.length || keys.length > 11 || keys.some(key => !parseFeedEntryKey(key)))
        return res.status(400).json({ message: 'Choose valid posts.' });
      const account = await getStudentAccount(req, res);
      res.json({ entries: await readSummary(keys, actorKey(account)) });
    })
  );

  app.get(
    '/api/feed-interactions/:key/post',
    safe(async (req, res) => {
      const entry = await requireEntry(req.params.key, res);
      if (!entry) return;
      const result = require('./public-content-pagination').serialize(entry, 'feed');
      await require('../../database/public-content-query').addCollaborators([result]);
      res.json(result);
    })
  );

  app.put(
    '/api/feed-interactions/:key/like',
    write(async (req, res, _, accountKey) => {
      if (typeof req.body?.liked !== 'boolean') return res.status(400).json({ message: 'Choose whether to like this post.' });
      const entryKey = req.params.key;
      if (!(await requireEntry(entryKey, res))) return;
      const record = { _id: interactionId(entryKey, accountKey, 'like'), entryKey, accountKey, kind: 'like' };
      if (req.body.liked) await saveOnce(record);
      else await model.deleteOne(record);
      res.json((await readSummary([entryKey], accountKey))[entryKey]);
    })
  );

  app.get(
    '/api/feed-interactions/:key/comments',
    safe(async (req, res) => {
      const accountKey = actorKey(await getStudentAccount(req, res));
      const moderator = await isModerator(req, res);
      if (!accountKey && !moderator) return res.status(401).json({ message: 'Sign in with your MIU account to read comments.' });
      const entryKey = req.params.key;
      if (!(await requireEntry(entryKey, res))) return;
      const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
      const rows = await model
        .find({ entryKey, kind: 'comment' })
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * commentPageSize)
        .limit(commentPageSize + 1)
        .lean();
      const visible = rows.slice(0, commentPageSize);
      const replies = visible.length
        ? await model
            .find({ entryKey: { $in: visible.map(comment => replyKey(comment._id)) }, kind: 'comment' })
            .sort({ createdAt: 1, _id: 1 })
            .limit(500)
            .lean()
        : [];
      const all = [...visible, ...replies];
      const heartKeys = all.map(comment => commentLikeKey(comment._id));
      const [heartGroups, ownHearts, people] = await Promise.all([
        all.length
          ? model.aggregate([
              { $match: { entryKey: { $in: heartKeys }, kind: 'like' } },
              { $group: { _id: { entryKey: '$entryKey' }, count: { $sum: 1 } } }
            ])
          : [],
        all.length && accountKey
          ? model
              .find({ entryKey: { $in: heartKeys }, accountKey, kind: 'like' })
              .select('entryKey')
              .lean()
          : [],
        profiles([...new Set(all.map(comment => comment.accountKey))])
      ]);
      const hearts = new Map(heartGroups.map(row => [row?._id?.entryKey, row.count]));
      const hearted = new Set(ownHearts.map(row => row.entryKey));
      const shape = comment => {
        const own = Boolean(accountKey) && comment.accountKey === accountKey,
          person = people.get(comment.accountKey);
        const edited = comment.updatedAt && comment.createdAt && new Date(comment.updatedAt) - new Date(comment.createdAt) > 1000;
        const likeKey = commentLikeKey(comment._id);
        return {
          id: String(comment._id),
          displayName: person?.name || comment.displayName,
          photo: person?.photo || '',
          body: comment.body,
          createdAt: comment.createdAt,
          ...(edited ? { editedAt: comment.updatedAt } : {}),
          own,
          canEdit: own,
          canDelete: own || moderator,
          likes: hearts.get(likeKey) || 0,
          liked: hearted.has(likeKey)
        };
      };
      res.json({
        comments: visible.map(comment => ({
          ...shape(comment),
          replies: replies.filter(reply => reply.entryKey === replyKey(comment._id)).map(shape)
        })),
        hasMore: rows.length > commentPageSize,
        moderator
      });
    })
  );

  app.post(
    '/api/feed-interactions/:key/comments',
    write(async (req, res, account, accountKey) => {
      const body = validBody(req.body?.body);
      const requestId = req.body?.requestId;
      if (!body || body.length > 1000 || typeof requestId !== 'string' || !/^[0-9a-f-]{36}$/.test(requestId)) {
        return res.status(400).json({ message: 'Enter a comment of 1–1,000 characters.' });
      }
      const entryKey = req.params.key;
      if (!(await requireEntry(entryKey, res))) return;
      // A reply always hangs off the top-level comment (replies to a reply join the same thread).
      let target = entryKey;
      if (req.body?.parentId !== undefined) {
        const parent = await findComment(entryKey, req.body.parentId);
        if (!parent) return res.status(404).json({ message: 'That comment is no longer available.' });
        target = replyKey(parent.parentId || String(parent._id));
      }
      const recent = await model
        .find({ accountKey, kind: 'comment', createdAt: { $gte: new Date(Date.now() - 600000) } })
        .select('body')
        .lean();
      const refused = refusedMessage(
        body,
        recent.map(row => row.body)
      );
      if (refused) return res.status(400).json({ message: refused });
      const displayName =
        String(account.name || '')
          .trim()
          .split(/\s+/)[0]
          .replace(/@.*/, '')
          .slice(0, 80) || 'MIU student';
      const id = interactionId(entryKey, accountKey, 'comment', requestId);
      await saveOnce({ _id: id, entryKey: target, accountKey, kind: 'comment', body, displayName });
      res.json({ ...(await readSummary([entryKey], accountKey))[entryKey], comment: { id }, message: 'Comment posted.' });
    })
  );

  app.patch(
    '/api/feed-interactions/:key/comments/:id',
    write(async (req, res, _, accountKey) => {
      const { key: entryKey, id } = req.params;
      const body = validBody(req.body?.body);
      if (!body) return res.status(400).json({ message: 'Enter a comment of 1–1,000 characters.' });
      const refused = refusedMessage(body);
      if (refused) return res.status(400).json({ message: refused });
      if (!/^[a-f0-9]{24}$/.test(id) || !(await requireEntry(entryKey, res))) {
        if (!res.headersSent) res.status(404).json({ message: 'Comment not found.' });
        return;
      }
      const comment = await findComment(entryKey, id);
      if (!comment) return res.status(404).json({ message: 'Comment not found.' });
      if (comment.accountKey !== accountKey) return res.status(403).json({ message: 'You can only edit your own comments.' });
      const result = await model.updateOne(
        { _id: id, entryKey: comment.entryKey, accountKey, kind: 'comment' },
        { $set: { body } },
        { runValidators: true }
      );
      if (result.matchedCount !== 1) return res.status(409).json({ message: 'The comment is no longer available to edit.' });
      res.json({ message: 'Comment updated.', comment: { id, body } });
    })
  );

  // Heart on a comment or reply (one per account), like Instagram.
  app.put(
    '/api/feed-interactions/:key/comments/:id/like',
    write(async (req, res, _, accountKey) => {
      if (typeof req.body?.liked !== 'boolean') return res.status(400).json({ message: 'Choose whether to like this comment.' });
      const { key: entryKey, id } = req.params;
      if (!(await requireEntry(entryKey, res))) return;
      if (!(await findComment(entryKey, id))) return res.status(404).json({ message: 'Comment not found.' });
      const likeKey = commentLikeKey(id);
      const record = { _id: interactionId(likeKey, accountKey, 'like'), entryKey: likeKey, accountKey, kind: 'like' };
      if (req.body.liked) await saveOnce(record);
      else await model.deleteOne(record);
      const [group] = await model.aggregate([
        { $match: { entryKey: likeKey, kind: 'like' } },
        { $group: { _id: { entryKey: '$entryKey' }, count: { $sum: 1 } } }
      ]);
      res.json({ likes: group?.count || 0, liked: req.body.liked });
    })
  );

  // Authors delete their own comments; moderators may delete any. Ownership is checked here, not in the browser.
  app.delete(
    '/api/feed-interactions/:key/comments/:id',
    safe(async (req, res) => {
      if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload the Feed and try again.' });
      const moderator = await isModerator(req, res);
      const accountKey = actorKey(await getStudentAccount(req, res));
      if (!accountKey && !moderator) return res.status(401).json({ message: 'Sign in with your MIU account to interact with posts.' });
      const { key: entryKey, id } = req.params;
      if (!/^[a-f0-9]{24}$/.test(id) || !(await requireEntry(entryKey, res))) {
        if (!res.headersSent) res.status(404).json({ message: 'Comment not found.' });
        return;
      }
      const comment = await findComment(entryKey, id);
      if (!comment) return res.status(404).json({ message: 'Comment not found.' });
      if (comment.accountKey !== accountKey && !moderator)
        return res.status(403).json({ message: 'You can only delete your own comments.' });
      const result = await model.deleteOne({ _id: id, entryKey: comment.entryKey, kind: 'comment', ...(moderator ? {} : { accountKey }) });
      if (result.deletedCount !== 1) return res.status(409).json({ message: 'The comment is no longer available to delete.' });
      // The comment's hearts go with it; a top-level comment also takes its replies and their hearts.
      const replies = comment.parentId
        ? []
        : await model
            .find({ entryKey: replyKey(id), kind: 'comment' })
            .select('_id')
            .lean();
      await model.deleteMany({ entryKey: { $in: [id, ...replies.map(reply => String(reply._id))].map(commentLikeKey) }, kind: 'like' });
      if (replies.length) await model.deleteMany({ entryKey: replyKey(id), kind: 'comment' });
      res.json({ ...(await readSummary([entryKey], accountKey))[entryKey], deleted: true, message: 'Comment deleted.' });
    })
  );
}

module.exports = { FeedInteraction, registerFeedInteractions };
