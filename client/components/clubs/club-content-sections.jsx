import {
  CLUB_CONTENT_SECTIONS,
  clubBoothLiveStatus,
  compareClubNewest,
  compareClubUpcoming,
  formatClubCardDate
} from '../../lib/club-content.js';
import { FeedMedia } from '../content/public-content.jsx';
import { CollabAttribution, CollabLogos } from '../content/collaboration.jsx';
import { MIU_LOGO } from '../../lib/brand.js';
import { text } from '../../lib/helpers.js';

const arrow = '\u203a';
const right = '\u2192';
const viewAll = { event: '/pages/events.html', feed: '/pages/feed.html', sponsor: '/pages/sponsors.html', booth: '/pages/booths.html' };

function EventDate({ value }) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? new Date(value + 'T12:00:00') : null;
  if (!date || Number.isNaN(date.getTime()))
    return (
      <span className="portal-date">
        <span>TBA</span>
        <strong>{'\u2014'}</strong>
      </span>
    );
  return (
    <time className="portal-date" dateTime={value} aria-label={formatClubCardDate(value)}>
      <span>{date.toLocaleDateString('en-US', { month: 'short' })}</span>
      <strong>{String(date.getDate()).padStart(2, '0')}</strong>
      <span>{date.toLocaleDateString('en-US', { weekday: 'short' })}</span>
    </time>
  );
}

function EventRow({ club, item, ordinal, original }) {
  const time = item.time ? String(window.formatSiteTime(item.time) || item.time) : '';
  const place = text(item.location || '');
  const title = text(item.title || 'Event');
  const picture = window.miuEventPictures({ ...item, clubImage: club.image }, 420)[0];
  return (
    <article className="club-card club-content-card club-ref-event-row">
      <EventDate value={item.date} />
      <div className="club-ref-event-thumb">
        {picture ? (
          <img
            className={picture.isLogo ? 'university-brand-image' : undefined}
            src={text(picture.src)}
            alt=""
            loading="lazy"
            decoding="async"
          />
        ) : null}
      </div>
      <div className="club-card-content club-ref-event-info">
        <div className="club-name" title={title}>
          {title}
        </div>
        {place ? (
          <div className="club-ref-event-meta">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 21s-6-5.2-6-10a6 6 0 1 1 12 0c0 4.8-6 10-6 10Z" />
              <circle cx="12" cy="11" r="2.2" />
            </svg>
            <span>{place}</span>
          </div>
        ) : null}
        {item.owner || item.collaborators?.length ? (
          <p className="collab-by">
            {'By '}
            {item.owner ? (
              <a href={'/?club=' + item.owner.clubId} onClick={event => event.stopPropagation()}>
                {text(item.owner.name)}
              </a>
            ) : (
              text(club.name)
            )}
            <CollabAttribution collaborators={item.collaborators} />
          </p>
        ) : null}
        {time || !item.date ? (
          <div className="club-ref-event-meta">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            <span>{time || 'Time TBA'}</span>
          </div>
        ) : null}
      </div>
      <button
        className="event-info-btn club-ref-row-arrow"
        type="button"
        data-info={'events-' + ordinal}
        data-content-section="events"
        data-content-index={original}
        data-event-index={original}
        data-owner-club={item.owner?.clubId}
        data-owner-index={item.owner?.index}
        aria-label={'View details for ' + title}
      >
        <span aria-hidden="true">{arrow}</span>
      </button>
    </article>
  );
}

function MiniCard({ club, item, section, ordinal, original }) {
  const sponsor = section.type === 'sponsor';
  const logo = (window.miuImage || String)((sponsor && item.sponsorLogo) || club.image || MIU_LOGO, 180);
  const status = sponsor ? { key: 'sponsor', label: item.sponsorCompany || 'Sponsor' } : clubBoothLiveStatus(item);
  const title = text(item.title || (sponsor ? item.sponsorName : item.boothName) || section.label);
  return (
    <article className="club-card club-content-card club-ref-mini-card">
      <span className="club-ref-mini-logo">
        <img src={text(logo)} alt="" loading="lazy" decoding="async" />
      </span>
      <div className="club-ref-mini-copy">
        <div className="club-name" title={title}>
          {title}
        </div>
        <span className={'club-ref-mini-pill is-' + status.key}>{text(status.label)}</span>
      </div>
      <button
        className="event-info-btn club-ref-mini-trigger"
        type="button"
        data-info={section.key + '-' + ordinal}
        data-content-section={section.key}
        data-content-index={original}
        aria-label={'View details for ' + (item.title || section.label)}
      >
        <span aria-hidden="true">{arrow}</span>
      </button>
    </article>
  );
}

function FeedCard({ club, item, section, ordinal, original }) {
  const image = item.image || club.image;
  const hasPhoto = Boolean(image && image !== club.image);
  const time = text(window.formatSiteTime(item.time) || '').replace(/ (AM|PM)$/, '\u00a0$1');
  const when = [formatClubCardDate(item.date), time].filter(Boolean).join(' \u00b7 ');
  const title = text(item.title || section.label);
  const copy = item.text || item.description;
  return (
    <article className={'club-card feed-card club-content-card club-ref-feed-card' + (hasPhoto ? ' has-photo' : '')}>
      <div className="portal-club-publisher">
        <img src={text((window.miuImage || String)(item.owner?.image || club.image, 96))} alt="" loading="lazy" />
        <CollabLogos collaborators={item.collaborators} />
        <div>
          <strong>
            {text(item.owner?.name || club.name)}
            <CollabAttribution collaborators={item.collaborators} />
          </strong>
          {when ? <span>{when}</span> : null}
        </div>
      </div>
      <div className="club-card-content">
        <div className="club-name" title={title}>
          {title}
        </div>
        {copy ? <p className="portal-club-post-copy">{text(copy)}</p> : null}
        {hasPhoto ? (
          <div className="club-image-wrap">
            <FeedMedia source={image} title={title} className="club-image" />
          </div>
        ) : null}
        <div className="club-actions club-ref-feed-footer">
          <button
            className="event-info-btn"
            type="button"
            data-info={section.key + '-' + ordinal}
            data-content-section={section.key}
            data-content-index={original}
            data-owner-club={item.owner?.clubId}
          >
            View post <span aria-hidden="true">{right}</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export function ClubContentSections({ club }) {
  // Items other clubs published together with this one are listed after its own: same item, same links, same counts.
  const listed = key => [
    ...(Array.isArray(club[key]) ? club[key] : []),
    ...(Array.isArray(club.collaborations?.[key]) ? club.collaborations[key] : [])
  ];
  const sections = CLUB_CONTENT_SECTIONS.filter(section => listed(section.key).length);
  if (!sections.length)
    return (
      <section className="detail-section detail-content-section is-empty" data-club-content-type="event" aria-label="Club events">
        <div className="detail-section-heading">
          <h3>Events</h3>
        </div>
        <p className="detail-content-empty">No events or posts published yet.</p>
      </section>
    );

  return sections.map(section => {
    const heading = section.type === 'feed' ? 'Feed' : section.label + 's';
    const records = listed(section.key);
    const sorted = [...records].sort(section.order === 'upcoming' ? compareClubUpcoming : compareClubNewest);
    const Card = section.type === 'event' ? EventRow : section.type === 'feed' ? FeedCard : MiniCard;
    return (
      <section
        key={section.key}
        className="detail-section detail-content-section"
        data-club-content-type={section.type}
        aria-label={'Club ' + heading}
      >
        <div className="detail-section-heading">
          <h3>{heading}</h3>
          <div className="club-ref-section-right">
            <div className="detail-carousel-controls" aria-label={section.label + ' navigation'}>
              <button
                type="button"
                className="detail-carousel-arrow"
                data-carousel-direction="-1"
                aria-label={'Scroll ' + section.label + ' cards left'}
              >
                {'\u2190'}
              </button>
              <button
                type="button"
                className="detail-carousel-arrow"
                data-carousel-direction="1"
                aria-label={'Scroll ' + section.label + ' cards right'}
              >
                {right}
              </button>
            </div>
            <a className="club-ref-view-all" href={viewAll[section.type]}>
              View all <span aria-hidden="true">{right}</span>
            </a>
          </div>
        </div>
        <div
          className="detail-cards-grid detail-club-cards"
          tabIndex={0}
          role="region"
          aria-label={text(club.name) + ' ' + section.label + ' cards'}
        >
          {sorted.map((item, ordinal) => (
            <Card key={ordinal} club={club} item={item} section={section} ordinal={ordinal} original={records.indexOf(item)} />
          ))}
        </div>
      </section>
    );
  });
}
