// Club stories on the Feed: a row of club logos with a ring (burgundy-gold when there is something
// new, grey once watched). Tapping one opens a full-screen viewer like Instagram: progress bars,
// tap right / left for next / previous, hold to pause, swipe down or × to close. Stories come from
// /api/club-stories (approved through the normal steps, shown for 24 hours).
// React port of pages/feed-stories.js; `reloadRef.current()` reloads the row (after a share).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLiveRefresh } from './public-content.jsx';
import { image, timeAgo } from '../../lib/helpers.js';

const isVideo = src => (window.FeedMedia?.isVideo ? window.FeedMedia.isVideo(src) : /\/video\/upload\//.test(src));
const SEEN_KEY = 'miu-seen-stories';
const PHOTO_MS = 5000;
const seen = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]'));
  } catch {
    return new Set();
  }
};
const markSeen = key => {
  const set = seen();
  set.add(key);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...set].slice(-400)));
  } catch {
    /* private mode: rings just stay new */
  }
};
const frameKey = (club, story, index) => `${club.id}:${story.id}:${index}`;
const framesOf = club =>
  club.stories.flatMap(story =>
    story.share
      ? [{ club, story, share: story.share, key: frameKey(club, story, 0) }]
      : story.media.map((src, index) => ({ club, story, src, key: frameKey(club, story, index) }))
  );
const storyApi = frame => `/api/club-stories/${frame.club.id}/${frame.story.id}`;
const StoryLogo = ({ club }) => (club.image ? <img src={image(club.image, 192)} alt="" /> : <b>{club.name.charAt(0) || 'M'}</b>);

// Clubs ordered by their newest unwatched story.
function ordered(clubs) {
  const watched = seen();
  return clubs
    .map(club => ({
      club,
      latestNew: Math.max(
        ...framesOf(club)
          .filter(frame => !watched.has(frame.key))
          .map(frame => Date.parse(frame.story.publishedAt))
      )
    }))
    .sort((a, b) => (a.latestNew === b.latestNew ? 0 : b.latestNew - a.latestNew));
}

// Background picked from the picture itself, like Instagram: the colours at its top and bottom
// edges, as a gradient behind it.
const palettes = new Map();
function palette(src) {
  if (!palettes.has(src))
    palettes.set(
      src,
      new Promise(resolve => {
        const probe = new Image();
        probe.crossOrigin = 'anonymous';
        probe.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = 12;
            canvas.height = 12;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(probe, 0, 0, 12, 12);
            const row = y => {
              const d = ctx.getImageData(0, y, 12, 1).data;
              const c = [0, 0, 0];
              for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) c[k] += d[i + k];
              return c.map(v => Math.round((v / 12) * 0.82));
            };
            resolve([row(0), row(11)].map(c => `rgb(${c.join(',')})`));
          } catch {
            resolve(null);
          }
        };
        probe.onerror = () => resolve(null);
        probe.src = image(src, 200);
      })
    );
  return palettes.get(src);
}

async function storyRequest(frame, path, options) {
  const response = await fetch(`${storyApi(frame)}${path}`, {
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401) {
    location.href = '/pages/applicant-login.html?redirect=' + encodeURIComponent(location.pathname + location.search);
    throw new Error('');
  }
  if (!response.ok) throw new Error(data.message || 'Please try again.');
  return data;
}

function ShareFrame({ frame, background }) {
  const share = frame.share;
  const ref = useRef(null);
  const card = window.MiuStoryShareCard.markup(share, frame.club.name);
  const content = share.layout ? `<div class="story-card-canvas"><div class="story-card-position">${card}</div></div>` : card;
  const backdrop = share.layout?.background ? '' : window.MiuStoryShareCard.backdrop(share);
  useLayoutEffect(() => {
    if (share.layout) window.MiuStoryShareCard.position(ref.current.querySelector('.story-card-position'), share.layout);
  }, [share]);
  return (
    <div
      ref={ref}
      className="feed-story-share"
      style={{ background: share.layout?.background || background || undefined }}
      dangerouslySetInnerHTML={{ __html: `<div class="story-ambient" aria-hidden="true">${backdrop}</div>${content}` }}
    />
  );
}

function Viewer({ viewing, start, onClose }) {
  const dialogRef = useRef(null);
  const barsRef = useRef(null);
  const videoRef = useRef(null);
  const inputRef = useRef(null);
  const [pos, setPos] = useState(start); // { club, frame }
  const [paused, setPausedState] = useState(false);
  const [summaries, setSummaries] = useState(() => new Map());
  const [pendingLikes, setPendingLikes] = useState(() => new Set());
  const [comments, setComments] = useState(null); // null = panel closed
  const [reply, setReply] = useState({ value: '', placeholder: 'Send a comment…', disabled: false });
  const [background, setBackground] = useState('');
  const timing = useRef({ startedAt: 0, elapsed: 0, paused: false, raf: 0 });
  const summaryRequests = useRef(new Map());
  const list = viewing[pos.club] || [];
  const frame = list[pos.frame];
  const current = useRef(frame);
  current.current = frame;

  const close = useCallback(() => {
    cancelAnimationFrame(timing.current.raf);
    videoRef.current?.pause();
    if (dialogRef.current?.open) dialogRef.current.close();
  }, []);
  const next = useCallback(
    () =>
      setPos(({ club, frame: index }) => {
        if (index < (viewing[club] || []).length - 1) return { club, frame: index + 1 };
        if (club < viewing.length - 1) return { club: club + 1, frame: 0 };
        queueMicrotask(close);
        return { club, frame: index };
      }),
    [viewing, close]
  );
  const previous = useCallback(
    () =>
      setPos(({ club, frame: index }) => {
        if (index > 0) return { club, frame: index - 1 };
        if (club > 0) return { club: club - 1, frame: 0 };
        return { club, frame: index, again: Date.now() };
      }),
    []
  );

  const setPaused = useCallback(value => {
    const t = timing.current;
    if (t.paused === value) return;
    if (value) {
      t.elapsed += performance.now() - t.startedAt;
      videoRef.current?.pause();
    } else {
      t.startedAt = performance.now();
      void videoRef.current?.play().catch(() => {});
    }
    t.paused = value;
    setPausedState(value);
  }, []);

  useEffect(() => {
    dialogRef.current.showModal();
  }, []);

  const loadSummary = useCallback(async target => {
    const key = storyApi(target);
    const request = Symbol();
    summaryRequests.current.set(key, request);
    try {
      const response = await fetch(`${key}/summary`, { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) return;
      const data = await response.json();
      if (summaryRequests.current.get(key) !== request) return;
      setSummaries(map => new Map(map).set(key, data));
    } catch {
      /* Keep the last confirmed totals. */
    } finally {
      if (summaryRequests.current.get(key) === request) summaryRequests.current.delete(key);
    }
  }, []);

  // Each frame: mark seen, restart the timer, reset the reply box, background and totals.
  useEffect(() => {
    if (!frame) {
      close();
      return undefined;
    }
    markSeen(frame.key);
    const t = timing.current;
    t.elapsed = 0;
    t.startedAt = performance.now();
    t.paused = false;
    setPausedState(false);
    setComments(null);
    setReply({ value: '', placeholder: 'Send a comment…', disabled: false });
    setBackground('');
    if (!frame.share?.layout?.background && !frame.share?.image) {
      const src = frame.share ? frame.share.image : isVideo(frame.src) ? '' : frame.src;
      if (src)
        void palette(src).then(colours => {
          if (current.current?.key === frame.key && colours) setBackground(`linear-gradient(180deg, ${colours[0]}, ${colours[1]})`);
        });
    }
    if (!pendingLikes.has(storyApi(frame))) void loadSummary(frame);
    const tick = () => {
      const bar = barsRef.current?.children[pos.frame]?.firstElementChild;
      const video = videoRef.current;
      const duration = video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration * 1000 : PHOTO_MS;
      const spent = video ? video.currentTime * 1000 : t.elapsed + (t.paused ? 0 : performance.now() - t.startedAt);
      const share = Math.min(1, spent / duration);
      if (bar) bar.style.width = `${share * 100}%`;
      if (!video && share >= 1) {
        next();
        return;
      }
      t.raf = requestAnimationFrame(tick);
    };
    tick();
    const video = videoRef.current;
    if (video) {
      video.muted = false;
      video.play().catch(() => {
        video.muted = true;
        void video.play().catch(() => {});
      });
    }
    return () => cancelAnimationFrame(t.raf);
  }, [frame, pos]);

  const key = frame && storyApi(frame);
  const summary = key && summaries.get(key);

  async function like(event) {
    event.stopPropagation();
    if (!frame || pendingLikes.has(key)) return;
    setPendingLikes(set => new Set(set).add(key));
    summaryRequests.current.delete(key);
    let saved = false;
    try {
      const before = summaries.get(key) || (await storyRequest(frame, '/summary'));
      const data = await storyRequest(frame, '/like', { method: 'PUT', body: JSON.stringify({ liked: !before.liked }) });
      setSummaries(map => new Map(map).set(key, { ...data, comments: map.get(key)?.comments ?? data.comments }));
      saved = true;
    } catch {
      /* Check whether the write reached the server. */
    } finally {
      setPendingLikes(set => {
        const copy = new Set(set);
        copy.delete(key);
        return copy;
      });
      if (!saved) void loadSummary(frame);
    }
  }

  async function openComments() {
    const target = frame;
    if (!target) return;
    setPaused(true);
    setComments({ loading: true });
    try {
      const data = await storyRequest(target, '/comments');
      if (current.current?.key === target.key) setComments({ items: data.comments });
    } catch (error) {
      if (current.current?.key === target.key) setComments({ error: error.message || '' });
    }
  }

  async function sendComment(event) {
    event.preventDefault();
    const body = reply.value.trim();
    const target = frame;
    if (!body || !target) return;
    const requestId = crypto.randomUUID?.() || '00000000-0000-4000-8000-' + String(Date.now()).padStart(12, '0').slice(-12);
    setReply(value => ({ ...value, disabled: true }));
    try {
      const data = await storyRequest(target, '/comments', { method: 'POST', body: JSON.stringify({ body, requestId }) });
      if (!/^[a-f0-9]{24}$/.test(data?.comment?.id || '')) throw new Error('Could not confirm the comment was posted.');
      const targetKey = storyApi(target);
      summaryRequests.current.delete(targetKey);
      setSummaries(map => new Map(map).set(targetKey, { ...data, ...map.get(targetKey), comments: data.comments }));
      if (current.current?.key !== target.key) return;
      setReply({ value: '', placeholder: 'Comment sent', disabled: false });
      if (comments) await openComments();
    } catch (error) {
      window.showSavedToast?.({ title: error.message || 'Not sent. Try again.', variant: 'error' });
    } finally {
      setReply(value => ({ ...value, disabled: false }));
    }
  }

  async function shareStory(event) {
    event.stopPropagation();
    const url = new URL('/pages/feed.html', location.origin);
    url.searchParams.set('story', `${frame.club.id}-${frame.story.id}`);
    setPaused(true);
    try {
      if (navigator.share) await navigator.share({ title: `${frame.club.name} story`, url: url.href });
      else {
        await navigator.clipboard.writeText(url.href);
        setReply(value => ({ ...value, placeholder: 'Story link copied' }));
      }
    } catch {
      /* cancelled */
    }
    setPaused(false);
  }

  // Hold to pause; swipe down to close.
  const gesture = useRef({ downY: null, holdTimer: 0, held: false });
  const caption = frame && frame.story.title && frame.story.title !== 'Story' ? frame.story.title : '';
  const stop = event => event.stopPropagation();

  return (
    <dialog
      ref={dialogRef}
      className="feed-story-viewer"
      aria-label="Club story"
      onClose={() => {
        cancelAnimationFrame(timing.current.raf);
        onClose();
      }}
      onKeyDown={event => {
        if (event.target.closest('input')) return;
        if (event.key === 'ArrowRight') next();
        else if (event.key === 'ArrowLeft') previous();
        else if (event.key === ' ' && !event.target.closest('button, a')) {
          event.preventDefault();
          setPaused(!timing.current.paused);
        }
      }}
    >
      <div
        className="feed-story-stage"
        tabIndex="-1"
        autoFocus
        style={{ background: frame?.share ? undefined : background || undefined }}
        onPointerDown={event => {
          const g = gesture.current;
          g.downY = event.clientY;
          g.held = false;
          g.holdTimer = setTimeout(() => {
            g.held = true;
            setPaused(true);
          }, 220);
        }}
        onPointerUp={event => {
          const g = gesture.current;
          clearTimeout(g.holdTimer);
          if (g.downY !== null && event.clientY - g.downY > 90) close();
          else if (g.held) setPaused(false);
          g.downY = null;
        }}
        onClickCapture={event => {
          if (gesture.current.held) {
            event.stopPropagation();
            event.preventDefault();
            gesture.current.held = false;
          }
        }}
      >
        <div className="feed-story-bars" aria-hidden="true" ref={barsRef}>
          {list.map((item, index) => (
            <i key={item.key} className={index < pos.frame ? 'is-done' : ''}>
              <b></b>
            </i>
          ))}
        </div>
        {frame && (
          <header className="feed-story-head">
            <span className="feed-story-avatar feed-story-logo">
              <StoryLogo club={frame.club} />
            </span>
            <span className="feed-story-who">
              <strong>{frame.club.name}</strong>
              <time>{timeAgo(frame.story.publishedAt)}</time>
            </span>
            <button
              type="button"
              className="feed-story-pause"
              aria-label={paused ? 'Play story' : 'Pause story'}
              onClick={() => setPaused(!timing.current.paused)}
            >
              {paused ? '▶' : '❚❚'}
            </button>
            <button type="button" className="feed-story-close" aria-label="Close story" onClick={close}>
              ×
            </button>
          </header>
        )}
        <div className="feed-story-media">
          {frame &&
            (frame.share ? (
              <ShareFrame key={frame.key} frame={frame} background={background} />
            ) : isVideo(frame.src) ? (
              <video key={frame.key} ref={videoRef} src={frame.src} playsInline autoPlay preload="auto" onEnded={next} />
            ) : (
              <img key={frame.key} src={image(frame.src, 1080)} alt={caption || frame.club.name + ' story'} />
            ))}
        </div>
        <button type="button" className="feed-story-nav is-prev" aria-label="Previous" onClick={previous}></button>
        <button type="button" className="feed-story-nav is-next" aria-label="Next" onClick={next}></button>
        <div className="feed-story-footer">
          <section className="feed-story-comments" hidden={!comments} aria-label="Story comments" onPointerDown={stop}>
            <header>
              <strong>Comments</strong>
              <button
                type="button"
                data-story-comments-close=""
                aria-label="Close comments"
                onClick={() => {
                  setComments(null);
                  setPaused(false);
                }}
              >
                ×
              </button>
            </header>
            <ol>
              {comments?.loading && <li className="is-empty">Loading…</li>}
              {comments?.error !== undefined && <li className="is-empty">{comments.error}</li>}
              {comments?.items &&
                (comments.items.length ? (
                  comments.items.map((comment, index) => (
                    <li key={index}>
                      <strong>{comment.name}</strong> {comment.body}
                      <small>{timeAgo(comment.createdAt)}</small>
                    </li>
                  ))
                ) : (
                  <li className="is-empty">No comments yet. Be the first.</li>
                ))}
            </ol>
          </section>
          <p className="feed-story-caption" hidden={!caption}>
            {caption}
          </p>
          <form className="feed-story-reply" data-no-unsaved="" onSubmit={sendComment} onPointerDown={stop}>
            <input
              ref={inputRef}
              type="text"
              maxLength="500"
              enterKeyHint="send"
              placeholder={reply.placeholder}
              aria-label="Comment on this story"
              value={reply.value}
              disabled={reply.disabled}
              onChange={event => setReply(value => ({ ...value, value: event.target.value }))}
              onFocus={() => setPaused(true)}
              onBlur={() => {
                if (!comments && !reply.value) setPaused(false);
              }}
            />
            <button
              type="button"
              className="feed-story-icon"
              data-story-like=""
              disabled={Boolean(key && pendingLikes.has(key))}
              aria-pressed={String(summary?.liked ?? false)}
              aria-label="Like story"
              onClick={like}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 20.5s-7.5-4.6-9.3-9.4C1.5 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.4 0 5.5 3.4 4.3 6.6-1.8 4.8-9.3 9.4-9.3 9.4Z" />
              </svg>
              <span data-story-likes="">{summary?.likes || ''}</span>
            </button>
            <button
              type="button"
              className="feed-story-icon"
              data-story-comments=""
              aria-label="Comments"
              onClick={event => {
                event.stopPropagation();
                void openComments();
              }}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.2A8.5 8.5 0 1 1 21 12Z" />
              </svg>
              <span data-story-comment-count="">{summary?.comments || ''}</span>
            </button>
            <button type="button" className="feed-story-icon" data-story-share="" aria-label="Share story" onClick={shareStory}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z" />
              </svg>
            </button>
          </form>
        </div>
      </div>
    </dialog>
  );
}

export function FeedStories({ reloadRef }) {
  const [clubs, setClubs] = useState([]);
  const [viewer, setViewer] = useState(null); // { viewing, start }
  const [, repaint] = useState(0);
  const loading = useRef(false);
  const linked = useRef(new URLSearchParams(location.search).get('story'));
  const viewerOpen = useRef(false);
  viewerOpen.current = Boolean(viewer);
  const groups = ordered(clubs);

  const open = useCallback((list, index, storyId) => {
    const watched = seen();
    const viewing = list.map(club => framesOf(club).sort((a, b) => Number(watched.has(a.key)) - Number(watched.has(b.key))));
    setViewer({
      viewing,
      start: {
        club: index,
        frame: Math.max(
          0,
          (viewing[index] || []).findIndex(frame => frame.story.id === storyId)
        )
      }
    });
  }, []);

  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const response = await fetch('/api/club-stories', { cache: 'no-store' });
      if (!response.ok) return;
      const next = (await response.json()).clubs || [];
      setClubs(next);
      if (linked.current && !viewerOpen.current) {
        const [clubId, storyId] = linked.current.split('-').map(Number);
        linked.current = null;
        const list = ordered(next).map(group => group.club);
        const index = list.findIndex(club => club.id === clubId && club.stories.some(story => story.id === storyId));
        if (index >= 0) open(list, index, storyId);
      }
    } catch {
      /* The Feed works without stories. */
    } finally {
      loading.current = false;
    }
  }, [open]);

  if (reloadRef) reloadRef.current = load;
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 30000);
    return () => clearInterval(timer);
  }, [load]);
  useLiveRefresh(load);

  return (
    <>
      <div id="feedStories" className="feed-stories" aria-label="Club stories" hidden={!groups.length}>
        {groups.map(({ club, latestNew }, index) => (
          <button
            key={club.id}
            type="button"
            className={'feed-story-bubble' + (latestNew === -Infinity ? ' is-seen' : '')}
            data-story-club={index}
            aria-label={`View ${club.name} story`}
            onClick={() =>
              open(
                groups.map(group => group.club),
                index
              )
            }
          >
            <span className="feed-story-ring">
              <span className="feed-story-logo">
                <StoryLogo club={club} />
              </span>
            </span>
            <span className="feed-story-name">{club.name}</span>
          </button>
        ))}
      </div>
      {viewer && (
        <Viewer
          viewing={viewer.viewing}
          start={viewer.start}
          onClose={() => {
            setViewer(null);
            repaint(value => value + 1);
          }}
        />
      )}
    </>
  );
}
