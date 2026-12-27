// The page at /pages/feed.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  FeedMedia,
  Pagination,
  StudentFeedbackForm,
  usePagedContent,
  useLiveRefresh,
  useSavedVersion
} from '../../components/content/public-content.jsx';
import {
  FeedComments,
  FeedShare,
  Notice,
  goToLogin,
  request,
  sharePost,
  signedIn,
  useFeedSummaries
} from '../../components/content/feed-engagement.jsx';
import { FeedStories } from '../../components/content/feed-stories.jsx';
import { CollabAttribution, CollabLogos } from '../../components/content/collaboration.jsx';
import { pageFrame, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => (
  <SiteHead
    title="Community Feed · MIU Activities"
    live
    styles={[
      'event-modal',
      'pages/events',
      'pages/feed',
      'story-share-card',
      'pages/public-listings',
      'modal-controls',
      'content-pagination'
    ]}
    scripts={['feed-media', 'event-popup-loader', 'story-share-card', 'story-layout-editor', 'saved-content']}
  />
);

export const Body = () => pageFrame('app-container catalog-page community-feed-page social-feed-page');

// React logic: club posts, events and university announcements in one feed (paged by
// /api/public-content/feed), with stories, likes, comments, sharing, saving, a photo
// carousel, a photo viewer and a single-post view (?entry=<feed key>).
const parseDate = value => {
  if (!value) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T00:00:00' : value);
  return Number.isNaN(date.getTime()) ? null : date;
};
function describe(row) {
  const item = row.item;
  const isEvent = row.collection === 'events';
  const galleryImages = Array.isArray(item.images) ? item.images : [];
  const cover = item.image === row.club.image || (isEvent && !row.university && window.isMiuEventLogo(item.image)) ? [] : [item.image];
  const media = [...new Set([...cover, ...galleryImages].filter(Boolean))];
  let logoFallback = '';
  if (!media.length) {
    const fallback = isEvent
      ? window.miuEventPictures({ ...item, university: row.university, clubImage: row.club.image }, 1400)[0]
      : { src: row.club.image, isLogo: true };
    if (fallback?.src) {
      media.push(fallback.src);
      if (fallback.isLogo) logoFallback = fallback.src;
    }
  }
  const announcement = row.university || /announcement|notice/.test(String(item.type || item.category || item.kind || '').toLowerCase());
  return {
    ...row,
    isEvent,
    media,
    logoFallback,
    eventDate: isEvent ? parseDate(item.date) : null,
    publishedAt: parseDate(item.publishedAt || item.createdAt || item.submittedAt || item.date),
    label: row.university ? 'University announcement' : announcement ? 'Announcement' : ''
  };
}
const saveKey = entry => (entry.isEvent ? 'event:' : 'feed:') + entry.feedKey;
const saveAliases = entry => (entry.isEvent ? ['event:' + entry.club.id + '-' + entry.index] : []);
const titleOf = entry => String(entry.item.title || '').trim();
const postOf = entry => ({
  feedKey: entry.feedKey,
  universityId: entry.university ? entry.item.id : null,
  title: titleOf(entry) || entry.label || entry.club.name || 'MIU'
});

const svgIcon = children => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);
const icons = {
  heart: () =>
    svgIcon(
      <path d="M20.7 4.8a5.3 5.3 0 0 0-7.5 0L12 6l-1.2-1.2a5.3 5.3 0 0 0-7.5 7.5l1.2 1.2L12 21l7.5-7.5 1.2-1.2a5.3 5.3 0 0 0 0-7.5Z" />
    ),
  comments: () =>
    svgIcon(
      <>
        <path d="M20 11a8 8 0 0 1-8 8H4l2.1-3.2A8 8 0 1 1 20 11Z" />
        <path d="M8.5 11h7" />
      </>
    ),
  menu: () =>
    svgIcon(
      <>
        <circle cx="12" cy="5" r="1" />
        <circle cx="12" cy="12" r="1" />
        <circle cx="12" cy="19" r="1" />
      </>
    ),
  send: () =>
    svgIcon(
      <>
        <path d="M21 3 10 14" />
        <path d="m21 3-7 18-4-7-7-4 18-7Z" />
      </>
    ),
  bookmark: () => svgIcon(<path d="M6 3h12v18l-6-4-6 4V3Z" />),
  calendar: () =>
    svgIcon(
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M8 3v4M16 3v4M3 10h18" />
      </>
    )
};

// Instagram-style carousel: one photo at a time, swipe sideways, dots and a 1/N counter.
function Carousel({ entry, title, onPhoto }) {
  const sources = entry.media;
  const trackRef = useRef(null);
  const [current, setCurrent] = useState(0);
  if (!sources.length) return null;
  const slides = sources.map((source, index) =>
    window.FeedMedia.isVideo(source) ? (
      <FeedMedia key={index} source={source} title={title} className="feed-photo" />
    ) : (
      <button
        key={index}
        className="feed-photo"
        type="button"
        data-feed-photo={index}
        aria-label={`View photo ${index + 1} of ${sources.length}`}
        onClick={() => onPhoto(index)}
      >
        <img
          className={source === entry.logoFallback ? 'university-brand-image' : undefined}
          src={(window.miuImage || String)(source, 1000)}
          alt=""
          loading="lazy"
          decoding="async"
        />
      </button>
    )
  );
  if (sources.length === 1)
    return (
      <div className="feed-carousel">
        <div className="feed-carousel-track">{slides}</div>
      </div>
    );
  const step = direction => {
    const track = trackRef.current;
    track.scrollBy({ left: direction * track.clientWidth, behavior: 'smooth' });
  };
  // Keep the counter, dots and arrows in step with the scroll position.
  const sync = () => {
    const track = trackRef.current;
    setCurrent(Math.min(sources.length - 1, Math.round(track.scrollLeft / Math.max(1, track.clientWidth))));
  };
  return (
    <div className="feed-carousel" data-feed-carousel="">
      <div className="feed-carousel-track" ref={trackRef} onScroll={sync}>
        {slides}
      </div>
      <span className="feed-carousel-count" aria-hidden="true">
        {current + 1}/{sources.length}
      </span>
      <button
        className="feed-carousel-arrow is-prev"
        type="button"
        data-carousel-step="-1"
        aria-label="Previous photo"
        hidden={current === 0}
        onClick={() => step(-1)}
      >
        ‹
      </button>
      <button
        className="feed-carousel-arrow is-next"
        type="button"
        data-carousel-step="1"
        aria-label="Next photo"
        hidden={current === sources.length - 1}
        onClick={() => step(1)}
      >
        ›
      </button>
      <span className="feed-carousel-dots" aria-hidden="true">
        {sources.map((_, index) => (
          <i key={index} className={index === current ? 'is-on' : undefined}></i>
        ))}
      </span>
    </div>
  );
}

function FeedCard({ entry, index, expanded, summary, onLike, onComments, onShare, onOpen, onPhoto, status, setStatus, cardRef }) {
  const { club, item, isEvent, publishedAt, feedKey } = entry;
  const title = titleOf(entry);
  const message = String(item.text || item.description || '').trim();
  const captionRef = useRef(null);
  const [clipped, setClipped] = useState(false);
  const [saving, setSaving] = useState(false);
  const clubsDialog = useRef(null);
  const group = Array.isArray(item.collaborators) && item.collaborators.length > 1;
  const [liking, setLiking] = useState(false);
  const menuRef = useRef(null);
  // Show "more" only on captions that are actually cut off.
  useLayoutEffect(() => {
    const caption = captionRef.current;
    if (!caption || expanded) return undefined;
    const frame = requestAnimationFrame(() => setClipped(caption.scrollHeight > caption.clientHeight + 2));
    return () => cancelAnimationFrame(frame);
  }, [message, expanded]);
  const savedKey = feedKey ? saveKey(entry) : '';
  const heading = title || entry.label || club.name || 'MIU';
  const likes = summary?.likes ?? 0,
    commentCount = summary?.comments ?? 0;
  const shareButton = (
    <button className="feed-share" type="button" data-feed-action="share" aria-haspopup="dialog" aria-label="Share post" onClick={onShare}>
      {icons.send()}
    </button>
  );

  async function toggleSave() {
    setSaving(true);
    try {
      await window.MiuSaved.set(savedKey, !window.MiuSaved.has(savedKey, saveAliases(entry)), saveAliases(entry));
      setStatus(null);
    } catch (error) {
      setStatus({ text: error.message });
    } finally {
      setSaving(false);
    }
  }
  async function like() {
    if (!(await signedIn())) {
      goToLogin();
      return;
    }
    setLiking(true);
    setStatus(null);
    try {
      await onLike(!summary?.liked);
    } catch (error) {
      if (error.status === 401) {
        goToLogin();
        return;
      }
      setStatus({ text: error.message });
    } finally {
      setLiking(false);
    }
  }

  return (
    <article
      ref={cardRef}
      className="feed-post-card feed-social-card"
      data-feed-index={index}
      data-feed-key={feedKey || undefined}
      data-university-content-id={entry.university ? item.id : undefined}
    >
      <header className="feed-author">
        {club.image && !(isEvent && !entry.university && window.isMiuEventLogo(club.image)) ? (
          <img src={(window.miuImage || String)(club.image, 160)} alt="" className="feed-author-image" loading="lazy" />
        ) : (
          <span className="feed-author-image feed-author-initial" aria-hidden="true">
            {String(club.name || 'MIU').charAt(0)}
          </span>
        )}
        <CollabLogos collaborators={item.collaborators} />
        <div className="feed-author-copy">
          <strong className={group ? 'feed-group-name' : undefined}>
            {club.name || 'MIU'}
            {group ? (
              <>
                {' '}
                and{' '}
                <button type="button" aria-haspopup="dialog" onClick={() => clubsDialog.current.showModal()}>
                  {item.collaborators.length} others
                </button>
              </>
            ) : (
              <CollabAttribution collaborators={item.collaborators} />
            )}
          </strong>
          {publishedAt && (
            <span className="feed-author-date">
              {icons.calendar()}
              <time dateTime={publishedAt.toISOString()}>
                {publishedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
              </time>
            </span>
          )}
          {entry.label && <span className="feed-author-label">{entry.label}</span>}
        </div>
        {feedKey && (
          <details className="feed-post-menu" ref={menuRef}>
            <summary aria-label="Post options">{icons.menu()}</summary>
            <button
              type="button"
              data-feed-action="copy"
              onClick={async () => {
                menuRef.current.open = false;
                setStatus(await sharePost(postOf(entry), true));
              }}
            >
              Copy post link
            </button>
          </details>
        )}
      </header>
      {group && (
        <dialog
          ref={clubsDialog}
          className="feed-clubs-dialog"
          aria-label="Participating clubs"
          onClick={event => {
            if (event.target === event.currentTarget) event.currentTarget.close();
          }}
        >
          <header className="feed-dialog-heading">
            <h2>Participating clubs</h2>
            <button type="button" className="feed-dialog-close" aria-label="Close clubs" onClick={() => clubsDialog.current.close()}>
              ×
            </button>
          </header>
          <ul className="feed-club-list">
            {[club, ...item.collaborators].map(participant => (
              <li key={participant.id}>
                <a href={participant.id ? `/?club=${encodeURIComponent(participant.id)}` : '/'}>
                  {participant.image ? (
                    <img src={(window.miuImage || String)(participant.image, 80)} alt="" loading="lazy" />
                  ) : (
                    <span aria-hidden="true">{(participant.name || 'MIU')[0]}</span>
                  )}
                  {participant.name || 'MIU'}
                </a>
              </li>
            ))}
          </ul>
        </dialog>
      )}
      {/* Card order: photos, actions row, then the title, a 2-line description and "Read more". */}
      <div className="feed-social-body">
        <Carousel entry={entry} title={title || 'Club post'} onPhoto={onPhoto} />
      </div>
      {feedKey ? (
        <>
          <div className="feed-social-actions">
            <button
              className="feed-like"
              type="button"
              aria-label={summary ? `Like post, ${likes} ${likes === 1 ? 'like' : 'likes'}` : 'Like post'}
              aria-pressed={String(Boolean(summary?.liked))}
              data-feed-action="like"
              disabled={liking}
              onClick={like}
            >
              {icons.heart()}
              <span>{likes}</span>
            </button>
            <button
              type="button"
              data-feed-action="comments"
              aria-haspopup="dialog"
              aria-label={summary ? `${commentCount} ${commentCount === 1 ? 'comment' : 'comments'}` : 'Comments'}
              onClick={onComments}
            >
              {icons.comments()}
              <span data-comment-count="">{commentCount}</span>
            </button>
            {shareButton}
            <button
              className="feed-save"
              type="button"
              data-feed-save={savedKey}
              disabled={saving}
              aria-pressed={String(window.MiuSaved.has(savedKey, saveAliases(entry)))}
              aria-label="Save post"
              onClick={toggleSave}
            >
              {icons.bookmark()}
            </button>
          </div>
          <p className="feed-interaction-status" role="status">
            <Status value={status} />
          </p>
        </>
      ) : entry.university ? (
        <>
          <div className="feed-social-actions">{shareButton}</div>
          <p className="feed-interaction-status" role="status">
            <Status value={status} />
          </p>
        </>
      ) : null}
      <div className="feed-post-text">
        <h2 className="feed-timeline-title">{heading}</h2>
        {message && message !== title && (
          <>
            <p className={'feed-caption' + (expanded ? ' is-expanded' : '')} data-feed-caption="" ref={captionRef}>
              {message}
            </p>
            {!expanded && (
              <button className="feed-read-more" type="button" data-feed-more="" hidden={!clipped} onClick={onOpen}>
                Read more <span aria-hidden="true">→</span>
              </button>
            )}
          </>
        )}
        {entry.university && <StudentFeedbackForm kind="university" item={item} />}
      </div>
    </article>
  );
}

// A card's status line: text (with an optional Sign in link), or a selectable link field
// when copying to the clipboard failed.
function Status({ value }) {
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.select();
  }, [value]);
  if (value?.link) return <input ref={ref} value={value.link} readOnly aria-label="Post link" />;
  return <Notice value={value} />;
}

function Gallery({ photos, start, onClose }) {
  const ref = useRef(null);
  const [index, setIndex] = useState(start);
  useEffect(() => {
    ref.current.showModal();
  }, []);
  return (
    <dialog ref={ref} className="feed-gallery-dialog" id="feedGallery" aria-labelledby="feedGalleryTitle" onClose={onClose}>
      <header className="feed-dialog-heading">
        <h2 id="feedGalleryTitle">Post photos</h2>{' '}
        <form method="dialog">
          <button className="feed-dialog-close" type="submit" aria-label="Close photos">
            ×
          </button>
        </form>
      </header>{' '}
      <img id="feedGalleryImage" src={(window.miuImage || String)(photos[index], 1400)} alt={`Photo ${index + 1} of ${photos.length}`} />{' '}
      <div className="feed-gallery-controls" hidden={photos.length < 2}>
        <button
          id="feedGalleryPrevious"
          className="secondary-btn"
          type="button"
          aria-label="Previous photo"
          disabled={index === 0}
          onClick={() => setIndex(value => value - 1)}
        >
          ←
        </button>{' '}
        <span id="feedGalleryPosition" aria-live="polite">
          {index + 1} / {photos.length}
        </span>{' '}
        <button
          id="feedGalleryNext"
          className="secondary-btn"
          type="button"
          aria-label="Next photo"
          disabled={index === photos.length - 1}
          onClick={() => setIndex(value => value + 1)}
        >
          →
        </button>
      </div>
    </dialog>
  );
}

// "Read more" opens the post on its own (full caption, all photos, like / comment / save), like
// an Instagram post page; the address bar gets the post's link so it can be shared.
function PostView({ children, feedKey, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const back = location.href;
    if (feedKey) {
      const url = new URL(location.href);
      url.searchParams.set('entry', feedKey);
      history.replaceState(history.state, '', url);
    }
    ref.current.showModal();
    ref.current.scrollTop = 0;
    return () => {
      if (feedKey) history.replaceState(history.state, '', back);
    };
  }, [feedKey]);
  return (
    <dialog
      ref={ref}
      className="feed-post-view"
      aria-label="Post"
      onClose={onClose}
      onClick={event => {
        if (event.target === ref.current) ref.current.close();
      }}
    >
      <header className="feed-dialog-heading">
        <h2>Post</h2>
        <form method="dialog">
          <button className="feed-dialog-close" type="submit" aria-label="Close post">
            ×
          </button>
        </form>
      </header>
      <div id="feedPostViewBody" className="feed-post-view-body">
        {/* Same id as the Feed list (as before): the card styles are scoped to #communityFeedList. */}
        <div id="communityFeedList" className="community-feed-list" data-post-view="">
          {children}
        </div>
      </div>
    </dialog>
  );
}

const FILTERS = [
  ['all', 'All'],
  ['announcements', 'Announcements']
];
const MORE_FILTERS = [
  ['events', 'Events'],
  ['activities', 'Activities']
];
const SHARED_KEY = /^[1-9]\d{0,15}\.(posts|events)\.(r[1-9]\d{0,15}|h[0-9a-f]{32})$/;

export function App() {
  const [params] = useState(() => new URLSearchParams(location.search));
  const requestedPost = Number(params.get('post'));
  const pager = usePagedContent('feed', { post: Number.isSafeInteger(requestedPost) && requestedPost > 0 ? requestedPost : 0 });
  const [sharedKey, setSharedKey] = useState(() => params.get('entry'));
  const [sharedEntry, setSharedEntry] = useState(null);
  const [sharedError, setSharedError] = useState('');
  const [statuses, setStatuses] = useState({});
  const [dialog, setDialog] = useState(null); // { type: 'comments'|'share'|'gallery'|'post', ... }
  const storiesReload = useRef(null);
  const menuRef = useRef(null);
  const focused = useRef(false);
  const cards = useRef(new Map());
  useSavedVersion();

  const entries = (pager.rows || []).map(describe);
  const displayed = sharedEntry ? [sharedEntry, ...entries.filter(entry => entry.feedKey !== sharedEntry.feedKey)] : entries;
  const engagement = useFeedSummaries(displayed.map(entry => entry.feedKey));
  useLiveRefresh(() => engagement.refresh());

  // A shared ?entry= post that is not on the first page is fetched and shown first.
  useEffect(() => {
    if (!sharedKey || !SHARED_KEY.test(sharedKey) || !pager.rows || sharedEntry) return;
    if (entries.some(entry => entry.feedKey === sharedKey)) return;
    const key = sharedKey;
    request('/api/feed-interactions/' + key + '/post')
      .then(row => {
        if (key === sharedKey) setSharedEntry(describe(row));
      })
      .catch(error => {
        if (!focused.current) setSharedError(error.message);
      });
  }, [sharedKey, Boolean(pager.rows)]);

  // Scroll to and focus the linked post once.
  useEffect(() => {
    if (focused.current || !pager.rows) return;
    const target = sharedKey
      ? displayed.find(entry => entry.feedKey === sharedKey)
      : requestedPost > 0
        ? displayed.find(entry => entry.university && Number(entry.item.id) === requestedPost)
        : null;
    const card = target && cards.current.get(target);
    if (!card) return;
    focused.current = true;
    card.tabIndex = -1;
    card.scrollIntoView({ block: 'start' });
    card.focus({ preventScroll: true });
  });

  function chooseFilter(value) {
    const menu = menuRef.current;
    if (menu?.contains(document.activeElement) || MORE_FILTERS.some(([key]) => key === value)) {
      if (menu) {
        menu.open = false;
        menu.querySelector('summary').focus({ preventScroll: true });
      }
    }
    if (sharedKey) {
      setSharedKey(null);
      setSharedEntry(null);
      const url = new URL(location.href);
      url.searchParams.delete('entry');
      history.replaceState(history.state, '', url);
    }
    void pager.setFilter(value);
  }

  const setStatus = key => value => setStatuses(map => ({ ...map, [key]: value }));

  function card(entry, index, expanded = false) {
    const key = entry.feedKey || 'u' + entry.item.id;
    return (
      <FeedCard
        key={key}
        entry={entry}
        index={index}
        expanded={expanded}
        summary={engagement.summaries.get(entry.feedKey)}
        cardRef={
          expanded
            ? undefined
            : node => {
                if (node) cards.current.set(entry, node);
                else cards.current.delete(entry);
              }
        }
        status={statuses[key]}
        setStatus={setStatus(key)}
        onLike={async liked =>
          engagement.update(
            entry.feedKey,
            await request(`/api/feed-interactions/${entry.feedKey}/like`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ liked })
            })
          )
        }
        onComments={() => setDialog(value => ({ type: 'comments', feedKey: entry.feedKey, under: value }))}
        onShare={() => setDialog(value => ({ type: 'share', entry, key, under: value }))}
        onOpen={() => setDialog({ type: 'post', entry, index })}
        onPhoto={photoIndex => {
          const source = entry.media[photoIndex];
          if (source && source === entry.logoFallback) {
            window.openMiuEventPhoto({ src: source, isLogo: true }, entry.item.title || entry.club.name);
            return;
          }
          const photos = entry.media.filter(item => !window.FeedMedia.isVideo(item));
          setDialog(value => ({ type: 'gallery', photos, start: photos.indexOf(source), under: value }));
        }}
      />
    );
  }

  // Dialogs stack: comments / share / photos opened from the single-post view return to it.
  const back = () => setDialog(value => value?.under || null);
  const layers = [];
  for (let layer = dialog; layer; layer = layer.under) layers.unshift(layer);

  let statusText = null;
  if (pager.error && !(pager.rows && displayed.length)) statusText = pager.error.message;
  else if (sharedError && !displayed.length) statusText = sharedError;
  else if (!pager.rows) statusText = 'Loading community updates…';
  else if (!displayed.length)
    statusText = pager.filter === 'all' ? 'No club updates have been published yet.' : 'No posts match this filter yet.';

  const filterButton = ([key, text]) => (
    <button
      key={key}
      className={'feed-filter' + (pager.filter === key ? ' is-active' : '')}
      type="button"
      data-filter={key}
      aria-pressed={String(pager.filter === key)}
      onClick={() => chooseFilter(key)}
    >
      {text}
    </button>
  );

  return (
    <>
      <section className="miu-ref-hero">
        <div className="miu-ref-hero-copy">
          <span className="admin-eyebrow">Club news and posts</span>
          <h1 className="miu-ref-hero-title">Feed</h1>
        </div>
      </section>
      <section className="community-feed-panel" aria-label="Club community posts">
        <FeedStories reloadRef={storiesReload} />
        <div className="community-feed-toolbar" role="group" aria-label="Filter community feed">
          {FILTERS.map(filterButton)}{' '}
          <details className="feed-filter-menu" ref={menuRef}>
            <summary aria-label="More feed filters">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="M4 6h16M7 12h10m-7 6h4"></path>
              </svg>
            </summary>
            <div>{MORE_FILTERS.map(filterButton)}</div>
          </details>
        </div>
        <p id="communityFeedStatus" className="community-feed-status" role="status" hidden={statusText === null}>
          {statusText}
        </p>
        <div id="communityFeedList" className="community-feed-list" aria-live="polite" ref={pager.listRef} aria-busy={String(pager.busy)}>
          {displayed.map((entry, index) => card(entry, index))}
        </div>
        <Pagination pager={pager} label="feed pages" />
        {layers.map((layer, depth) => {
          const top = depth === layers.length - 1;
          if (layer.type === 'post')
            return (
              <PostView key="post" feedKey={layer.entry.feedKey} onClose={() => top && setDialog(null)}>
                {card(layer.entry, layer.index, true)}
              </PostView>
            );
          if (layer.type === 'comments')
            return <FeedComments key="comments" feedKey={layer.feedKey} onSummary={engagement.update} onClose={back} />;
          if (layer.type === 'share')
            return (
              <FeedShare
                key="share"
                post={postOf(layer.entry)}
                onClose={back}
                onStatus={setStatus(layer.key)}
                onStoryPublished={() => storiesReload.current?.()}
              />
            );
          if (layer.type === 'gallery')
            return <Gallery key="gallery" photos={layer.photos} start={Math.max(0, layer.start)} onClose={back} />;
          return null;
        })}
      </section>
    </>
  );
}
