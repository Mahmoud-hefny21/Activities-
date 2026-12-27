import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createStore, useStore } from '../../lib/store.js';

const store = createStore(null);

export function updateClubGrid(filteredClubs) {
  store.set({ clubs: getOrderedClubs(filteredClubs) });
}

// Cloudinary serves CORS headers, so its images can be read back from a canvas.
function getCrossOrigin(src) {
  try {
    return new URL(src, window.location.origin).hostname === 'res.cloudinary.com' ? 'anonymous' : undefined;
  } catch {
    return undefined;
  }
}

// Paints the card background with the average colour of the image's left edge,
// so the fade blends into the picture. Very bright colours are darkened so the
// white text stays readable. Falls back to the CSS default if the image can't be read.
function applyClubCardTintFromImage(image) {
  const card = image.closest('.clubs-banner-card, .miu-featured-card');
  if (!card || !image.naturalWidth || !image.naturalHeight) return;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 16;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const stripWidth = Math.max(1, Math.round(image.naturalWidth * 0.15));
    ctx.drawImage(image, 0, 0, stripWidth, image.naturalHeight, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue;
      r += data[i];
      g += data[i + 1];
      b += data[i + 2];
      n += 1;
    }
    if (!n) return;
    r /= n;
    g /= n;
    b /= n;
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const maxLuminance = 0.3;
    if (luminance > maxLuminance) {
      const scale = maxLuminance / luminance;
      r *= scale;
      g *= scale;
      b *= scale;
    }
    const rgb = `${Math.round(r)} ${Math.round(g)} ${Math.round(b)}`;
    card.style.setProperty('--banner-tint', `rgb(${rgb})`);
    card.style.setProperty('--banner-tint-rgb', rgb);
  } catch {
    // Cross-origin image without CORS: keep the default tint.
  }
}

function ClubCardImage({ club }) {
  const [failed, setFailed] = useState(false);
  const image = useRef(null);
  const tinted = useRef(false);
  const src = String(getClubCardImageUrl(club.image) ?? '');

  function tint(target) {
    if (tinted.current) return;
    tinted.current = true;
    applyClubCardTintFromImage(target);
  }

  useLayoutEffect(() => {
    if (!src) image.current.setAttribute('src', '');
    if (image.current.complete && image.current.naturalWidth) tint(image.current);
  }, [src]);

  if (failed) return null;
  return (
    <img
      ref={image}
      className={'club-image' + (club.imageFit === 'contain' ? ' club-image-contain' : '')}
      src={src || undefined}
      crossOrigin={getCrossOrigin(src)}
      alt={String(club.name ?? '') + ' activities'}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      onLoad={event => tint(event.currentTarget)}
    />
  );
}

function showDetails(id) {
  const clubId = Number(id);
  if (Number.isSafeInteger(clubId) && typeof openClubDetail === 'function') openClubDetail(clubId);
}

function ClubCard({ club }) {
  const hasMembers = Number.isFinite(club.members) && club.members > 0;
  const count = hasMembers ? club.members : Number(club.applicants) || 0;
  const label = hasMembers ? 'Members' : 'Applicants';
  const open = club.status === 'open';
  const id = String(club.id);
  return (
    <article
      className={'club-card clubs-banner-card is-clickable' + (club.pinned ? ' is-pinned' : '')}
      data-club-id={id}
      onClick={event => {
        if (!event.target.closest('button, a')) showDetails(event.currentTarget.dataset.clubId);
      }}
    >
      <div className="club-image-wrap clubs-banner-media">
        <ClubCardImage key={club.image} club={club} />
      </div>
      <div className="club-card-content clubs-banner-body">
        <div className="club-card-header clubs-banner-top">
          <div className="clubs-banner-heading">
            <div className="club-name">
              {String(club.name ?? '')}
              {club.pinned ? (
                <>
                  {' '}
                  <span className="club-pin-label">Pinned</span>
                </>
              ) : null}
            </div>
            <div className="club-tagline">{String(club.tagline || club.category || '')}</div>
          </div>
          <span className={'status-pill club-state status-' + String(club.status ?? '')}>{getClubStatusLabel(club.status)}</span>
        </div>
        <div className="clubs-banner-footer">
          <div className="clubs-banner-count">
            <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="9" cy="7" r="3" />
              <circle cx="17" cy="8.5" r="2.3" />
              <path d="M3 20v-1.5a5.5 5.5 0 0 1 11 0V20H3Zm12 0v-1.5a6.8 6.8 0 0 0-1.1-3.7A4.5 4.5 0 0 1 21 18.8V20h-6Z" />
            </svg>
            <strong>{String(count)}</strong> <span>{label}</span>
          </div>
          <div className="club-actions clubs-banner-actions">
            <button
              className="clubs-banner-view-btn"
              type="button"
              data-action="view-club"
              data-id={id}
              onClick={event => {
                event.preventDefault();
                event.stopPropagation();
                showDetails(event.currentTarget.dataset.id);
              }}
            >
              Details
            </button>
            {open ? (
              <button
                className="clubs-banner-apply-btn"
                type="button"
                data-action="apply-club"
                data-id={id}
                onClick={event => openApplicationForm(Number(event.currentTarget.dataset.id))}
              >
                Apply <span aria-hidden="true">{'\u2192'}</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
}

export function ClubGrid() {
  const grid = useStore(store);
  const host = document.getElementById('clubGrid');
  const empty = document.getElementById('emptyClubsState');

  useLayoutEffect(() => {
    if (grid) empty?.classList.toggle('hidden', grid.clubs.length > 0);
  }, [grid, empty]);

  if (!grid || !host) return null;
  // Keyed by club: a data refresh keeps every card, so its picture never disappears and loads again.
  return createPortal(
    grid.clubs.map(club => <ClubCard key={club.id} club={club} />),
    host
  );
}
