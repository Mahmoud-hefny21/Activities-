// Feed likes, comments and sharing (React port of pages/feed-engagement.js).
// useFeedSummaries(keys) keeps each post's like / comment totals; <FeedComments> is the
// comments dialog; <FeedShare> the share dialog (story, device, copy link, email).
import { useCallback, useEffect, useRef, useState } from 'react';
import { api as requestJson, dateTime, timeAgo } from '../../lib/helpers.js';

const endpoint = '/api/feed-interactions';

export const request = (url, options) => requestJson(url, options, 'Feed interactions are temporarily unavailable.');

const here = () => location.pathname + location.search + location.hash;
export const loginUrl = () => '/pages/applicant-login.html?redirect=' + encodeURIComponent(here());
// Signed-out visitors go straight to the login page (and come back here after).
export const goToLogin = () => {
  location.href = loginUrl();
};
const accountSession = () =>
  window.__miuAccountSessionRequest?.() || fetch('/api/site/account-session', { cache: 'no-store' }).then(r => r.json());
export async function signedIn() {
  try {
    return (await accountSession())?.authenticated === true;
  } catch {
    return true;
  } // If the check fails, let the action try and handle a 401 itself.
}

// A status line with an optional "Sign in" link.
export const Notice = ({ value }) =>
  value ? (
    <>
      {value.text}
      {value.signIn && (
        <>
          {' '}
          <a href={loginUrl()}>Sign in</a>
        </>
      )}
    </>
  ) : null;

export function useFeedSummaries(keys) {
  const [summaries, setSummaries] = useState(() => new Map());
  const refreshId = useRef(0);
  const keyList = [...new Set(keys.filter(Boolean))].join(',');
  const refresh = useCallback(async () => {
    const generation = ++refreshId.current;
    if (!keyList) return;
    try {
      const data = await request(`${endpoint}?entries=${encodeURIComponent(keyList)}`);
      if (generation === refreshId.current)
        setSummaries(map => {
          const next = new Map(map);
          Object.entries(data.entries).forEach(([key, value]) => next.set(key, value));
          return next;
        });
    } catch {
      /* Leave the post readable when interaction data is unavailable. */
    }
  }, [keyList]);
  const update = useCallback((key, summary) => {
    refreshId.current += 1;
    setSummaries(map => new Map(map).set(key, summary));
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    const reset = () => {
      setSummaries(new Map());
      void refresh();
    };
    window.addEventListener('miu:account-session-changed', reset);
    return () => window.removeEventListener('miu:account-session-changed', reset);
  }, [refresh]);
  return { summaries, refresh, update };
}

// The link a post is shared with.
export function postUrl(post) {
  if (post.universityId) return new URL(`/pages/miu-hub.html#post-${post.universityId}`, location.origin);
  const url = new URL('/pages/feed.html', location.origin);
  url.searchParams.set('entry', post.feedKey);
  return url;
}

// Shares through the device or copies the link; returns what the card's status line shows.
export async function sharePost(post, copyOnly) {
  const url = postUrl(post);
  if (!copyOnly && navigator.share) {
    try {
      await navigator.share({ title: post.title || 'MIU Activities', url: url.href });
      return null;
    } catch (error) {
      if (error.name === 'AbortError') return null;
    }
  }
  try {
    await navigator.clipboard.writeText(url.href);
    return { text: 'Post link copied.' };
  } catch {
    return { link: url.href };
  }
}

export function FeedShare({ post, onClose, onStatus, onStoryPublished }) {
  const ref = useRef(null);
  const [target, setTarget] = useState(null);
  useEffect(() => {
    ref.current.showModal();
    if (!window.MiuStoryLayoutEditor) return undefined;
    let live = true;
    const query = new URLSearchParams(post.universityId ? { universityId: post.universityId } : { entry: post.feedKey });
    request('/api/story-share-target?' + query)
      .then(result => {
        if (live && result.item) setTarget(result);
      })
      .catch(() => {
        /* Link sharing remains available when this post cannot be published to a story. */
      });
    return () => {
      live = false;
    };
  }, [post]);
  const close = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      className="feed-share-dialog"
      aria-labelledby="feedShareTitle"
      onClose={onClose}
      onClick={event => {
        if (event.target === ref.current) close();
      }}
    >
      <header>
        <div>
          <h2 id="feedShareTitle" tabIndex="-1" autoFocus>
            Share post
          </h2>
          <p data-share-title="">{post.title || 'MIU Activities'}</p>
        </div>
        <form method="dialog">
          <button type="submit" aria-label="Close share options">
            ×
          </button>
        </form>
      </header>
      <div className="feed-share-options">
        <button
          type="button"
          data-share-story=""
          hidden={!target}
          onClick={() => {
            close();
            window.MiuStoryLayoutEditor.open(target.item, target.author, async layout => {
              const payload = post.universityId ? { shareId: Number(post.universityId), layout } : { entry: post.feedKey, layout };
              await request(post.universityId ? '/api/miu-events/stories' : '/api/club/stories/share', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
              });
              onStatus({ text: 'Published to your story.' });
              void onStoryPublished?.();
            });
          }}
        >
          <strong>Share to story</strong>
          <small>Edit the layout before publishing</small>
        </button>
        <button
          type="button"
          data-share-device=""
          hidden={typeof navigator.share !== 'function'}
          onClick={async () => {
            close();
            const status = await sharePost(post, false);
            if (status) onStatus(status);
          }}
        >
          <strong>Share via device</strong>
          <small>Choose an app</small>
        </button>
        <button
          type="button"
          data-share-copy=""
          onClick={async () => {
            close();
            onStatus(await sharePost(post, true));
          }}
        >
          <strong>Copy link</strong>
        </button>
        <a
          data-share-email=""
          href={`mailto:?subject=${encodeURIComponent(post.title || 'MIU Activities')}&body=${encodeURIComponent(postUrl(post).href)}`}
          onClick={close}
        >
          <strong>Email</strong>
        </a>
      </div>
    </dialog>
  );
}

const initials = name =>
  String(name || 'MIU')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0] || '')
    .join('')
    .toUpperCase() || 'M';
const heartIcon = (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 20.5s-7.5-4.6-9.3-9.4C1.5 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.4 0 5.5 3.4 4.3 6.6-1.8 4.8-9.3 9.4-9.3 9.4Z" />
  </svg>
);
const EMOJI = ['❤️', '🙌', '🔥', '👏', '😢', '😍', '😮', '😂'];

// Instagram-style comment: avatar, name + text, a small row (time · likes · Reply · Edit · Delete)
// and a heart on the right. Replies sit indented under their top comment.
function Comment({ comment, parentId, api }) {
  const [state, setState] = useState({
    body: comment.body,
    edited: Boolean(comment.editedAt),
    liked: Boolean(comment.liked),
    likes: Number(comment.likes) || 0
  });
  const [mode, setMode] = useState(''); // '', 'edit', 'confirm'
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const name = comment.displayName || 'MIU student';
  const created = comment.createdAt ? new Date(comment.createdAt) : null;

  async function heart() {
    if (!(await signedIn())) {
      goToLogin();
      return;
    }
    setBusy(true);
    try {
      const result = await api.call(`/comments/${comment.id}/like`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ liked: !state.liked })
      });
      setState(value => ({ ...value, liked: result.liked, likes: result.likes }));
    } catch (error) {
      api.fail(error);
    } finally {
      setBusy(false);
    }
  }
  async function saveEdit(event) {
    event.preventDefault();
    const text = draft.trim();
    if (!text) {
      api.status({ text: 'A comment cannot be empty.' });
      return;
    }
    setBusy(true);
    try {
      const result = await api.call(`/comments/${comment.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: text })
      });
      if (result?.comment?.id !== comment.id || typeof result.comment.body !== 'string')
        throw new Error('Could not confirm the comment was updated.');
      setState(value => ({ ...value, body: result.comment.body, edited: true }));
      setMode('');
      api.status(null);
    } catch (error) {
      api.fail(error);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    try {
      await api.remove(comment.id, parentId);
    } catch (error) {
      api.fail(error);
      setBusy(false);
    }
  }

  return (
    <article className={'feed-comment' + (parentId ? ' is-reply' : '')} data-comment-id={comment.id}>
      {comment.photo && /^https:\/\//.test(comment.photo) ? (
        <img className="feed-comment-avatar" src={comment.photo} alt="" loading="lazy" />
      ) : (
        <span className="feed-comment-avatar" aria-hidden="true">
          {initials(name)}
        </span>
      )}
      <div className="feed-comment-main">
        <p className="feed-comment-text" hidden={mode === 'edit'}>
          <strong>{name}</strong>
          {comment.own && <span className="feed-comment-you">You</span>} <span className="feed-comment-body">{state.body}</span>
        </p>
        <div className="feed-comment-actions" hidden={mode === 'edit'}>
          {created && (
            <time dateTime={created.toISOString()} title={dateTime(created)}>
              {timeAgo(comment.createdAt)}
            </time>
          )}
          {state.edited && <span className="feed-comment-edited">edited</span>}
          <span className="feed-comment-likes" data-comment-likes="" hidden={!state.likes}>
            {state.likes} {state.likes === 1 ? 'like' : 'likes'}
          </span>
          <button
            type="button"
            data-reply-comment={parentId || comment.id}
            onClick={async () => {
              if (!(await signedIn())) {
                goToLogin();
                return;
              }
              api.reply({ id: parentId || comment.id, name: name.split(/\s+/)[0] });
            }}
          >
            Reply
          </button>
          {comment.canEdit && (
            <button
              type="button"
              data-edit-comment={comment.id}
              onClick={() => {
                setDraft(state.body);
                setMode('edit');
              }}
            >
              Edit
            </button>
          )}
          {comment.canDelete && (
            <button type="button" className="is-danger" data-delete-comment={comment.id} onClick={() => setMode('confirm')}>
              {comment.own ? 'Delete' : 'Remove'}
            </button>
          )}
        </div>
        {mode === 'edit' && (
          <form className="feed-comment-editor" data-no-unsaved="" onSubmit={saveEdit}>
            <label className="visually-hidden" htmlFor={`feedEdit-${comment.id}`}>
              Edit comment
            </label>
            <textarea
              id={`feedEdit-${comment.id}`}
              rows="2"
              maxLength="1000"
              required
              autoFocus
              value={draft}
              onChange={event => setDraft(event.target.value)}
            />
            <div className="feed-comment-actions">
              <button type="submit" className="is-primary" disabled={busy}>
                Save
              </button>
              <button type="button" data-cancel-edit="" onClick={() => setMode('')}>
                Cancel
              </button>
            </div>
          </form>
        )}
        {mode === 'confirm' && (
          <div className="feed-comment-confirm" role="alertdialog" aria-label="Confirm deletion">
            <span>Delete this comment? This cannot be undone.</span>
            <button type="button" className="is-danger" data-confirm-delete="" disabled={busy} onClick={remove}>
              Delete
            </button>
            <button type="button" data-cancel-delete="" autoFocus onClick={() => setMode('')}>
              Cancel
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        className="feed-comment-heart"
        data-heart-comment={comment.id}
        aria-pressed={String(state.liked)}
        aria-label="Like comment"
        disabled={busy && mode === ''}
        onClick={heart}
      >
        {heartIcon}
      </button>
    </article>
  );
}

function Thread({ comment, open, onToggle, api }) {
  const replies = comment.replies || [];
  return (
    <div className="feed-comment-thread" data-thread-id={comment.id}>
      <Comment comment={comment} api={api} />
      {replies.length > 0 && (
        <button type="button" className="feed-replies-toggle" data-toggle-replies="" aria-expanded={String(open)} onClick={onToggle}>
          <span aria-hidden="true"></span>
          {open ? 'Hide replies' : `View replies (${replies.length})`}
        </button>
      )}
      <div className="feed-comment-replies" hidden={!open}>
        {replies.map(reply => (
          <Comment key={reply.id} comment={reply} parentId={comment.id} api={api} />
        ))}
      </div>
    </div>
  );
}

export function FeedComments({ feedKey, onClose, onSummary }) {
  const ref = useRef(null);
  const inputRef = useRef(null);
  const [comments, setComments] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [status, setStatus] = useState({ text: 'Loading comments…' });
  const [formHidden, setFormHidden] = useState(true);
  const [sort, setSort] = useState('newest');
  const [open, setOpen] = useState(() => new Set());
  const [replyTarget, setReplyTarget] = useState(null);
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [me, setMe] = useState(null);
  const draft = useRef(null);
  const alive = useRef(true);

  const load = useCallback(
    async (target = 1) => {
      setLoadingMore(true);
      try {
        const data = await request(`${endpoint}/${feedKey}/comments?page=${target}`);
        if (!alive.current) return;
        setComments(list => {
          const next = target === 1 ? data.comments : [...list, ...data.comments];
          setStatus(next.length ? null : { text: 'Be the first to comment.' });
          return next;
        });
        setPage(target);
        setHasMore(Boolean(data.hasMore));
        setFormHidden(false);
      } catch (error) {
        if (!alive.current) return;
        if (error.status === 401) {
          ref.current?.close();
          goToLogin();
          return;
        }
        setStatus({ text: error.message });
      } finally {
        setLoadingMore(false);
      }
    },
    [feedKey]
  );

  useEffect(() => {
    alive.current = true;
    ref.current.showModal();
    void load(1);
    // The signed-in person's photo (or initials) beside the comment box.
    (async () => {
      try {
        const person = (await accountSession()) || {};
        const photo = (await window.loadAccountPhoto?.().catch(() => null))?.url || '';
        setMe(/^https:\/\//.test(photo) ? { photo } : { text: initials(person.name || person.displayName || 'You') });
      } catch {
        setMe({ text: 'Y' });
      }
    })();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const fail = error => {
    if (alive.current) setStatus({ text: error.message, signIn: error.status === 401 });
  };
  const api = {
    call: (path, options) => request(`${endpoint}/${feedKey}${path}`, options),
    fail,
    status: setStatus,
    reply(target) {
      setReplyTarget(target);
      setText(value => (value.trim() ? value : `@${target.name} `));
      requestAnimationFrame(() => {
        const input = inputRef.current;
        if (input) {
          input.focus();
          input.setSelectionRange(input.value.length, input.value.length);
        }
      });
    },
    async remove(id, parentId) {
      const summary = await request(`${endpoint}/${feedKey}/comments/${id}`, { method: 'DELETE' });
      if (summary?.deleted !== true) throw new Error('Could not confirm the comment was deleted.');
      onSummary(feedKey, summary);
      if (!alive.current) return;
      setComments(list => {
        const next = parentId
          ? list.map(item => (item.id === parentId ? { ...item, replies: (item.replies || []).filter(reply => reply.id !== id) } : item))
          : list.filter(item => item.id !== id);
        setStatus(next.length ? null : { text: 'Be the first to comment.' });
        return next;
      });
    }
  };

  async function submit(event) {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    const parentId = replyTarget?.id;
    if (!draft.current || draft.current.body !== body || draft.current.parentId !== parentId) {
      const requestId =
        crypto.randomUUID?.() ||
        Array.from(crypto.getRandomValues(new Uint8Array(18)), byte => byte.toString(16).padStart(2, '0')).join('');
      draft.current = { body, requestId, ...(parentId ? { parentId } : {}) };
    }
    setPosting(true);
    setStatus(null);
    try {
      const summary = await request(`${endpoint}/${feedKey}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft.current)
      });
      if (!/^[a-f0-9]{24}$/.test(summary?.comment?.id || '')) throw new Error('Could not confirm the comment was posted.');
      onSummary(feedKey, summary);
      if (!alive.current) return;
      setText('');
      draft.current = null;
      if (parentId) setOpen(set => new Set(set).add(parentId));
      setReplyTarget(null);
      await load(1);
    } catch (error) {
      fail(error);
    } finally {
      setPosting(false);
    }
  }

  // Sort, like Instagram's "For you": newest first or most liked first (the loaded comments).
  const shown =
    sort === 'top'
      ? [...comments].sort(
          (a, b) => (Number(b.likes) || 0) - (Number(a.likes) || 0) || (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)
        )
      : comments;

  return (
    <dialog ref={ref} className="feed-discussion" id="feedComments" aria-labelledby="feedCommentsTitle" onClose={onClose}>
      <header className="feed-dialog-heading">
        <h2 id="feedCommentsTitle" tabIndex="-1" autoFocus>
          Comments
        </h2>
        <select className="feed-comment-sort" aria-label="Sort comments" value={sort} onChange={event => setSort(event.target.value)}>
          <option value="newest">Newest</option>
          <option value="top">Most liked</option>
        </select>{' '}
        <form method="dialog">
          <button className="feed-dialog-close" type="submit" aria-label="Close comments">
            ×
          </button>
        </form>
      </header>{' '}
      <div id="feedCommentList" className="feed-comment-list" aria-live="polite">
        {shown.map(comment => (
          <Thread
            key={comment.id}
            comment={comment}
            open={open.has(comment.id)}
            api={api}
            onToggle={() =>
              setOpen(set => {
                const next = new Set(set);
                if (next.has(comment.id)) next.delete(comment.id);
                else next.add(comment.id);
                return next;
              })
            }
          />
        ))}
      </div>{' '}
      <button
        id="feedMoreComments"
        className="secondary-btn"
        type="button"
        hidden={!hasMore}
        disabled={loadingMore}
        onClick={() => void load(page + 1)}
      >
        Older comments
      </button>{' '}
      <p id="feedCommentStatus" className="feed-interaction-status" role="status">
        <Notice value={status} />
      </p>{' '}
      {/* Replying: a small "Replying to Name ×" bar above the box; the reply joins that comment's thread. */}
      <div className="feed-reply-bar" hidden={formHidden || !replyTarget}>
        <span>{replyTarget ? `Replying to ${replyTarget.name}` : ''}</span>
        <button
          type="button"
          aria-label="Cancel reply"
          onClick={() => {
            if (replyTarget && text.trim() === `@${replyTarget.name}`) setText('');
            setReplyTarget(null);
            inputRef.current?.focus();
          }}
        >
          ×
        </button>
      </div>
      {/* Quick emoji row, like Instagram, inserted where the cursor is. */}
      <div className="feed-emoji-row" aria-label="Add an emoji" hidden={formHidden}>
        {EMOJI.map(emoji => (
          <button
            key={emoji}
            type="button"
            aria-label={`Add ${emoji}`}
            onClick={() => {
              const input = inputRef.current;
              const start = input.selectionStart ?? input.value.length,
                finish = input.selectionEnd ?? start;
              input.setRangeText(emoji, start, finish, 'end');
              setText(input.value);
              input.focus();
            }}
          >
            {emoji}
          </button>
        ))}
      </div>
      <form id="feedCommentForm" className="feed-comment-form" data-no-unsaved="" hidden={formHidden} onSubmit={submit}>
        <span className="feed-comment-avatar feed-comment-me" aria-hidden="true">
          {me?.photo ? <img src={me.photo} alt="" /> : me?.text}
        </span>
        <label htmlFor="feedCommentText" className="visually-hidden">
          Write a comment
        </label>{' '}
        <textarea
          ref={inputRef}
          id="feedCommentText"
          name="body"
          rows="1"
          maxLength="1000"
          placeholder={replyTarget ? `Reply to ${replyTarget.name}…` : 'Add a comment…'}
          required
          value={text}
          onChange={event => setText(event.target.value)}
          onKeyDown={event => {
            // Enter posts (Shift+Enter for a new line), like Instagram.
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form.requestSubmit();
            }
          }}
        />{' '}
        <button className="primary-btn" type="submit" disabled={posting}>
          Post
        </button>
      </form>
    </dialog>
  );
}
