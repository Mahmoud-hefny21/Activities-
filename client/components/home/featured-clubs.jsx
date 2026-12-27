import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';

const widthQuery = '(min-width: 741px)';
const motionQuery = '(prefers-reduced-motion: reduce)';
let source;
const store = createStore(null);

export function updateFeaturedClubs(records) {
  if (source === records || !document.getElementById('featuredClubs')) return;
  source = records;
  // the home data module shares these helpers with the club grid and club details.
  store.set(getOrderedClubs(records));
}

function FeaturedClubCard({ club }) {
  const [imageFailed, setImageFailed] = useState(false);
  const hasMembers = Number.isFinite(club.members) && club.members > 0;
  const count = hasMembers ? club.members : Number(club.applicants) || 0;
  const label = count === 1 ? (hasMembers ? 'Member' : 'Applicant') : hasMembers ? 'Members' : 'Applicants';
  const id = Number(club.id);
  const recruiting = club.status === 'open';
  const name = String(club.name ?? '');

  return (
    <article className="miu-featured-card">
      {club.image && !imageFailed ? (
        <img
          className="miu-featured-image"
          src={getClubCardImageUrl(club.image)}
          alt=""
          decoding="sync"
          onError={() => setImageFailed(true)}
        />
      ) : null}
      <span className={'miu-featured-status status-pill club-state status-' + String(club.status ?? '')}>
        {getClubStatusLabel(club.status)}
      </span>
      <div className="miu-featured-copy">
        <a className="miu-featured-details" href={'/?club=' + id}>
          <strong>{name}</strong>
        </a>
        <span>{String(club.tagline || club.category || '')}</span>
      </div>
      <div className="miu-featured-footer">
        <span className="miu-featured-count">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="9" cy="7" r="3" />
            <circle cx="17" cy="8.5" r="2.3" />
            <path d="M3 20v-1.5a5.5 5.5 0 0 1 11 0V20H3Zm12 0v-1.5a6.8 6.8 0 0 0-1.1-3.7A4.5 4.5 0 0 1 21 18.8V20h-6Z" />
          </svg>
          <strong>{String(count)}</strong> {label}
        </span>
        {recruiting ? (
          <a className="miu-featured-apply" href={'/?apply=' + id} aria-label={'Apply now to ' + name}>
            Apply now <span aria-hidden="true">{'\u2192'}</span>
          </a>
        ) : null}
      </div>
    </article>
  );
}

export function FeaturedClubs() {
  const list = useStore(store);
  const [wide] = useState(() => window.matchMedia(widthQuery));
  const [reduce] = useState(() => window.matchMedia(motionQuery));
  const [isWide, setIsWide] = useState(wide.matches);
  const [selection, setSelection] = useState({ index: 0 });
  const focusDot = useRef(false);
  const section = document.getElementById('featuredClubs');
  const track = document.getElementById('featuredClubsTrack');
  const dots = document.getElementById('featuredClubsDots');
  const prev = document.getElementById('featuredPrev');
  const next = document.getElementById('featuredNext');
  const total = list?.length ?? 0;
  const index = selection.index < total ? selection.index : 0;
  const shown = Math.min(isWide ? 3 : 1, total);

  const move = useCallback(
    step => {
      if (total < 2) return;
      setSelection(current => ({
        index: ((current.index < total ? current.index : 0) + step + total) % total
      }));
    },
    [total]
  );

  useLayoutEffect(() => {
    const resize = () => setIsWide(wide.matches);
    wide.addEventListener('change', resize);
    return () => wide.removeEventListener('change', resize);
  }, [wide]);

  useLayoutEffect(() => {
    if (!list || !section || !track || !dots) return;
    if (selection.index !== index) setSelection({ index });
    section.hidden = total === 0;
    track.scrollLeft = 0;
    track.onscroll = null;
    dots.hidden = total < 2;
    if (prev) prev.hidden = total <= shown;
    if (next) next.hidden = total <= shown;
    if (focusDot.current) {
      focusDot.current = false;
      dots.querySelector('[aria-current="true"]')?.focus({ preventScroll: true });
    }
  }, [list, section, track, dots, prev, next, selection, index, shown, total, isWide]);

  useLayoutEffect(() => {
    if (!list || !section || !track || !dots) return;
    const previous = () => move(-1);
    const forward = () => move(1);
    let timer;
    const syncTimer = () => {
      clearInterval(timer);
      if (!wide.matches && total > 1 && document.visibilityState === 'visible' && !reduce.matches) {
        timer = setInterval(() => {
          if (!section.contains(document.activeElement)) forward();
        }, 2000);
      }
    };
    prev?.addEventListener('click', previous);
    next?.addEventListener('click', forward);
    document.addEventListener('visibilitychange', syncTimer);
    reduce.addEventListener('change', syncTimer);
    syncTimer();
    return () => {
      prev?.removeEventListener('click', previous);
      next?.removeEventListener('click', forward);
      document.removeEventListener('visibilitychange', syncTimer);
      reduce.removeEventListener('change', syncTimer);
      clearInterval(timer);
    };
  }, [list, section, track, dots, prev, next, selection, isWide, total, wide, reduce, move]);

  const swipe = useRef(null);
  useLayoutEffect(() => {
    if (!list || !track || !dots) return;
    track.dataset.swipeReady = 'true';
    const start = event => {
      swipe.current = event.clientX;
    };
    const cancel = () => {
      swipe.current = null;
    };
    const end = event => {
      if (swipe.current === null) return;
      const delta = event.clientX - swipe.current;
      cancel();
      if (Math.abs(delta) > 40) move(delta < 0 ? 1 : -1);
    };
    track.addEventListener('pointerdown', start);
    track.addEventListener('pointerup', end);
    track.addEventListener('pointercancel', cancel);
    return () => {
      track.removeEventListener('pointerdown', start);
      track.removeEventListener('pointerup', end);
      track.removeEventListener('pointercancel', cancel);
    };
  }, [list, track, dots, move]);

  // The clubs beside the visible ones are fetched ahead, so a card never slides in without its picture.
  useEffect(() => {
    if (!list || total <= shown) return;
    for (const club of [list[(index + shown) % total], list[(index - 1 + total) % total]]) {
      if (club.image) new Image().src = getClubCardImageUrl(club.image);
    }
  }, [list, index, shown, total]);

  if (!list || !track || !dots) return null;

  return (
    <>
      {createPortal(
        Array.from({ length: shown }, (_, offset) => list[(index + offset) % total]).map(club => (
          <FeaturedClubCard key={club.id} club={club} />
        )),
        track
      )}
      {createPortal(
        <>
          {total > 1 &&
            list.map((club, dot) => (
              <button
                key={dot}
                type="button"
                data-featured={dot}
                aria-label={'Show ' + String(club.name ?? '')}
                aria-current={dot === index}
                onClick={event => {
                  focusDot.current = document.activeElement === event.currentTarget;
                  setSelection({ index: dot });
                }}
              />
            ))}
        </>,
        dots
      )}
    </>
  );
}
