import { Fragment, useLayoutEffect } from 'react';
import { CLUB_CONTENT_SECTIONS } from '../../lib/club-content.js';
import { bindClubProfileControls } from './club-profile-controls.js';
import { ClubContentSections } from './club-content-sections.jsx';
import { StudentFeedbackForm } from '../content/student-feedback.jsx';
import { splitCategories, text } from '../../lib/helpers.js';

const tabs = { event: 'Events', feed: 'Feed', sponsor: 'Sponsors', booth: 'Booths' };
const fallbackCover = '/assets/img/brand/miu-campus-evening.webp';

const socialIcons = {
  instagram: [
    'Instagram',
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none" />
    </>
  ],
  tiktok: [
    'TikTok',
    <>
      <path d="M14.5 3.5v10.8a3.7 3.7 0 1 1-3.1-3.65" />
      <path d="M14.5 3.5c.7 2.4 2.4 4.1 5 4.4" />
    </>
  ],
  facebook: [
    'Facebook',
    <path d="M15.5 3.5H13a3.5 3.5 0 0 0-3.5 3.5v2.5H7v3.2h2.5V20.5h3.3v-7.8h2.6l.6-3.2h-3.2V7.2a.8.8 0 0 1 .8-.8h1.9z" />
  ],
  linkedin: [
    'LinkedIn',
    <>
      <rect x="3" y="3" width="18" height="18" rx="3.5" />
      <path d="M8 10.5V16.5M12 16.5v-6M12 13a2.5 2.5 0 0 1 5 0v3.5" />
      <circle cx="8" cy="7.5" r="1" fill="currentColor" stroke="none" />
    </>
  ],
  youtube: [
    'YouTube',
    <>
      <rect x="2.5" y="5.5" width="19" height="13" rx="3.5" />
      <path d="m10.5 9.5 4.5 2.5-4.5 2.5z" fill="currentColor" stroke="none" />
    </>
  ],
  x: [
    'X',
    <>
      <path d="m4.5 4.5 15 15M19.5 4.5l-15 15" />
    </>
  ],
  whatsapp: [
    'WhatsApp',
    <>
      <path d="M20 11.5a8 8 0 0 1-11.9 7L4 20l1.5-4A8 8 0 1 1 20 11.5Z" />
      <path d="M9.5 9.2c.2-.4.5-.5.8-.2l1 1.2c.2.2.2.5 0 .8l-.5.6c.5.9 1.3 1.7 2.2 2.2l.6-.5c.3-.2.6-.2.8 0l1.2 1c.3.3.2.6-.2.8-.8.5-2 .5-3.2-.2a7.5 7.5 0 0 1-2.5-2.5c-.7-1.2-.7-2.4-.2-3.2Z" />
    </>
  ],
  website: [
    'Website',
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </>
  ]
};

function socialKind(url) {
  let host;
  try {
    host = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com') || host === 'instagr.am') return 'instagram';
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
  if (host === 'facebook.com' || host.endsWith('.facebook.com') || host === 'fb.com') return 'facebook';
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) return 'linkedin';
  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
  if (host === 'x.com' || host === 'twitter.com' || host.endsWith('.twitter.com')) return 'x';
  if (host === 'wa.me' || host === 'whatsapp.com' || host.endsWith('.whatsapp.com')) return 'whatsapp';
  return 'website';
}

function SocialLinks({ club }) {
  const links = (Array.isArray(club.socialLinks) ? club.socialLinks : []).filter(link => /^https:\/\//i.test(link));
  if (!links.length) return null;
  return (
    <nav className="club-social-links" aria-label={text(club.name) + ' social media'}>
      {links.map((link, index) => {
        const kind = socialKind(link);
        if (!kind) return null;
        const [label, icon] = socialIcons[kind];
        return (
          <a
            key={index}
            className={'club-social-link is-' + kind}
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={text(club.name) + ' on ' + label}
            title={label}
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {icon}
            </svg>
          </a>
        );
      })}
    </nav>
  );
}

export function ClubProfile({ club, host, applyForClub }) {
  useLayoutEffect(() => bindClubProfileControls(host, club, applyForClub), [host, club, applyForClub]);
  const available = CLUB_CONTENT_SECTIONS.filter(section => Array.isArray(club[section.key]) && club[section.key].length);
  const visibleTabs = available.length ? available.map(section => section.type) : ['event'];
  const canApply = club.status === 'open';
  const name = text(club.name);
  const members = Number(club.members) || 0;
  const logo = text(club.image);
  // Each name stays on one line: "Model United Nations" moves down whole.
  const categories = splitCategories(club.category),
    committee = club.committee && club.committee !== club.category ? club.committee : '';
  const meta = categories.map((name, index) => name + (index < categories.length - 1 ? ',' : ''));
  return (
    <>
      <div className="club-profile-banner">
        <img
          className={'club-profile-cover' + (club.image ? ' is-logo' : '')}
          src={text((window.miuImage || String)(club.image || fallbackCover, 1080))}
          alt=""
          decoding="async"
        />
        <span className="club-profile-flag" aria-hidden="true"></span>
        <a className="club-profile-back" href="/clubs" data-history-back="">
          <span aria-hidden="true">{'\u2190'}</span> Back to clubs
        </a>
        <div className="club-detail-hero">
          <div className="detail-logo-frame">
            <img
              className={'detail-logo' + (club.imageFit === 'contain' ? ' detail-logo-contain' : '')}
              src={logo || undefined}
              ref={
                !logo
                  ? node => {
                      node?.setAttribute('src', '');
                    }
                  : undefined
              }
              alt={name + ' logo'}
            />
          </div>
          <div className="detail-hero-copy">
            <div className="detail-title-row">
              <h2 className="detail-title">{name}</h2>
              <SocialLinks club={club} />
            </div>
            <div className="detail-chip-row">
              <span className={'detail-status-dot status-' + text(club.status)}>
                <span aria-hidden="true"></span>
                {getClubStatusLabel(club.status)}
              </span>
              <span className="detail-meta">
                <span className="detail-meta-names">
                  {meta.map((name, index) => (
                    <Fragment key={index}>
                      {index ? ' ' : ''}
                      <span>{name}</span>
                    </Fragment>
                  ))}
                  {committee && (
                    <>
                      {' '}
                      <span className={meta.length ? 'detail-meta-club' : undefined}>
                        {meta.length > 0 && <i>{'\u00b7'}</i>}
                        {committee}
                      </span>
                    </>
                  )}
                </span>
              </span>
            </div>
            <span className="detail-members-line">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
                <circle cx="9" cy="7" r="3" />
                <circle cx="17" cy="8.5" r="2.3" />
                <path d="M3 20v-1.5a5.5 5.5 0 0 1 11 0V20H3Zm12 0v-1.5a6.8 6.8 0 0 0-1.1-3.7A4.5 4.5 0 0 1 21 18.8V20h-6Z" />
              </svg>
              {String(members)} {members === 1 ? 'Member' : 'Members'}
            </span>
            {club.tagline && club.tagline !== club.category ? <p className="detail-tagline">{text(club.tagline)}</p> : null}
          </div>
          <div className="club-detail-actions">
            <button className="primary-btn club-detail-apply" data-action="apply-club" data-id={String(club.id)} disabled={!canApply}>
              {canApply && (
                <svg
                  viewBox="0 0 24 24"
                  width="15"
                  height="15"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M22 2 11 13" />
                  <path d="M22 2 15 22l-4-9-9-4 20-7Z" />
                </svg>
              )}{' '}
              {canApply ? 'Apply now' : getClubActionLabel(club.status)}
            </button>
            <button className="secondary-btn club-rate-button club-calendar-button" data-action="show-year-plan" type="button">
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect width="18" height="18" x="3" y="4" rx="2" />
                <path d="M16 2v4M8 2v4M3 10h18" />
              </svg>{' '}
              Calendar
            </button>
            <button
              className="secondary-btn club-rate-button"
              data-action="rate-club"
              type="button"
              aria-haspopup="dialog"
              aria-label="Rate this club"
            >
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m12 2.8 2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3.1-5.8 3.1 1.1-6.5L2.6 9.6l6.5-.9L12 2.8Z" />
              </svg>{' '}
              Rate
              <span className="detail-label-extra" aria-hidden="true">
                {' '}
                this club
              </span>
            </button>
          </div>
        </div>
      </div>
      <nav className="club-profile-tabs" aria-label={name + ' sections'}>
        <a href="#clubOverview" className="is-active" data-club-tab="">
          Overview
        </a>
        {visibleTabs.map(type => (
          <a key={type} href="#" data-club-tab={type}>
            {tabs[type]}
          </a>
        ))}
      </nav>
      <div className="club-profile-overview" id="clubOverview">
        <section className="detail-section">
          <h3>About the club</h3>
          <p className="detail-description">{text(club.description)}</p>
          <button className="detail-read-more" type="button" data-action="read-more" hidden>
            Read more {'\u2192'}
          </button>
        </section>
        <div className="detail-info detail-stats" role="list" aria-label={name + ' in numbers'}>
          <div className="detail-box" role="listitem">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="9" cy="7" r="3" />
              <path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2" />
            </svg>
            <strong>{String(members)}</strong>
            <p>Members</p>
          </div>
          <div className="detail-box" role="listitem">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="3" y="5" width="18" height="16" rx="2" />
              <path d="M8 3v4M16 3v4M3 10h18M12 14v4M10 16h4" />
            </svg>
            <strong>{Number.isInteger(club.seats) && club.seats > 0 ? String(club.seats) : 'Unlimited'}</strong>
            <p>Seats</p>
          </div>
          <div className="detail-box" role="listitem">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="5" y="3" width="14" height="18" rx="2" />
              <path d="M8 8h8m-8 4h8m-8 4h5" />
            </svg>
            <strong>{String(Number(club.applicants) || 0)}</strong>
            <p>Applications</p>
          </div>
        </div>
      </div>
      <dialog className="club-rating-dialog" aria-label={'Rate ' + name}>
        <button className="club-detail-close" data-action="close-rating" type="button" aria-label="Close club rating">
          {'\u00d7'}
        </button>
        <StudentFeedbackForm kind="club" item={{ id: club.id }} />
      </dialog>
      <div className="club-profile-content">
        <ClubContentSections club={club} />
      </div>
    </>
  );
}
