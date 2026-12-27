import { CLUB_CONTENT_SECTIONS } from '../../lib/club-content.js';
import { studentSessionState, studentSignInUrl } from '../../lib/student-session.js';

export function bindClubProfileControls(clubDetail, club, applyForClub) {
  const normalizedClubId = Number(club.id);
  clubDetail.querySelector('[data-action="apply-club"]').addEventListener('click', () => applyForClub(normalizedClubId));
  // Section tabs: jump to Overview / Events / Feed / Sponsors / Booths; hide tabs for empty sections.
  clubDetail.querySelectorAll('[data-club-tab]').forEach(tab => {
    const type = tab.dataset.clubTab;
    const target = type
      ? clubDetail.querySelector(`[data-club-content-type="${type}"]`)
      : clubDetail.querySelector('.club-profile-overview');
    if (!target) return;
    tab.addEventListener('click', event => {
      event.preventDefault();
      clubDetail.querySelectorAll('[data-club-tab]').forEach(item => item.classList.toggle('is-active', item === tab));
      target.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start'
      });
    });
  });
  // Long descriptions show three lines first; "Read more" opens the rest.
  const description = clubDetail.querySelector('.detail-description');
  const readMore = clubDetail.querySelector('[data-action="read-more"]');
  if (description && readMore) {
    description.classList.add('is-clamped');
    requestAnimationFrame(() => {
      readMore.hidden = description.scrollHeight <= description.clientHeight + 2;
    });
    readMore.addEventListener('click', () => {
      const open = description.classList.toggle('is-clamped') === false;
      readMore.textContent = open ? 'Show less' : 'Read more';
    });
  }
  const ratingDialog = clubDetail.querySelector('.club-rating-dialog');
  // Rating needs a signed-in student: guests go to sign in, then come straight back to this rating.
  clubDetail.querySelector('[data-action="rate-club"]').addEventListener('click', async () => {
    const session = await studentSessionState();
    if (session !== 'student') {
      window.location.assign(studentSignInUrl(`/?rate=${normalizedClubId}`, session === 'staff'));
      return;
    }
    ratingDialog.showModal();
  });
  clubDetail.querySelector('[data-action="close-rating"]').addEventListener('click', () => ratingDialog.close());
  ratingDialog.addEventListener('click', event => {
    if (event.target !== ratingDialog) return;
    const bounds = ratingDialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)
      ratingDialog.close();
  });

  clubDetail.querySelectorAll('.detail-club-cards .club-card').forEach(card => {
    card.style.cursor = 'pointer';
    card.addEventListener('click', event => {
      if (event.target.closest('button, a, input, select, textarea, video')) return;
      card.querySelector('.event-info-btn')?.click();
    });
  });
  clubDetail.querySelectorAll('.detail-content-section').forEach(section => {
    const track = section.querySelector('.detail-club-cards');
    const controls = section.querySelector('.detail-carousel-controls');
    const arrows = [...section.querySelectorAll('[data-carousel-direction]')];
    if (!track || !controls || arrows.length < 2) return;
    const updateControls = () => {
      const canScroll = track.scrollWidth > track.clientWidth + 2;
      controls.hidden = !canScroll;
      arrows[0].disabled = track.scrollLeft <= 1;
      arrows[1].disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    };
    controls.addEventListener('click', event => {
      const button = event.target.closest('[data-carousel-direction]');
      if (!button) return;
      track.scrollBy({ left: Number(button.dataset.carouselDirection) * track.clientWidth * 0.85, behavior: 'smooth' });
    });
    track.addEventListener('scroll', updateControls, { passive: true });
    requestAnimationFrame(updateControls);
  });
  const resizeCarousels = () => {
    clubDetail.querySelectorAll('.detail-content-section').forEach(section => {
      const track = section.querySelector('.detail-club-cards');
      const controls = section.querySelector('.detail-carousel-controls');
      const arrows = [...section.querySelectorAll('[data-carousel-direction]')];
      if (!track || !controls || arrows.length < 2) return;
      controls.hidden = track.scrollWidth <= track.clientWidth + 2;
      arrows[0].disabled = track.scrollLeft <= 1;
      arrows[1].disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    });
  };
  window.addEventListener('resize', resizeCarousels, { passive: true });
  // Opens the site calendar filtered to this club: its events plus its approved year plan.
  clubDetail.querySelector('[data-action="show-year-plan"]').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.setAttribute('aria-busy', 'true');
    let plan = [];
    try {
      const response = await fetch(`/api/clubs/${encodeURIComponent(normalizedClubId)}/year-plan`, { cache: 'no-store' });
      if (response.ok) plan = (await response.json()).entries || [];
    } catch {
      /* Still open the calendar with the club's events. */
    }
    button.removeAttribute('aria-busy');
    window.openClubCalendar?.(club, plan);
  });
  clubDetail.querySelectorAll('.event-info-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const section = CLUB_CONTENT_SECTIONS.find(section => section.key === btn.dataset.contentSection);
      const index = Number(btn.dataset.contentIndex);
      const item = section && [...(club[section.key] || []), ...(club.collaborations?.[section.key] || [])][index];
      if (!item) return;
      // Each card opens its real page: the event page, the post on the Feed, or the Sponsors / Booths list.
      const href = {
        // An item shared with this club opens as the Primary Organizer's one record (same page, registration and counts).
        event: `/pages/event.html?club=${encodeURIComponent(item.owner?.clubId || club.id)}&event=${item.owner ? item.owner.index : index}`,
        feed: item.feedKey ? `/pages/feed.html?entry=${encodeURIComponent(item.feedKey)}` : '/pages/feed.html',
        sponsor: '/pages/sponsors.html',
        booth: '/pages/booths.html'
      }[section.type];
      if (href) window.location.assign(href);
      else window.openClubContentInfoPopup(item, section.type, club, btn);
    });
  });

  return () => window.removeEventListener('resize', resizeCarousels);
}
