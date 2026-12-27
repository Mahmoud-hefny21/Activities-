// The page at /pages/booths.html, served by Express (services/platform/react-pages.js) from this file.
import { useCallback, useState } from 'react';
import {
  DetailSheet,
  HubCard,
  Meta,
  Pagination,
  SearchBox,
  FilterPills,
  image,
  siteTime,
  usePagedContent
} from '../../components/content/public-content.jsx';
import { MIU_LOGO } from '../../lib/brand.js';
import { pageFrame, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => (
  <SiteHead
    title="Booths · MIU Activities"
    live
    styles={['pages/events', 'pages/public-listings', 'event-modal', 'modal-controls', 'content-pagination']}
    late={['pages/miu-hub', 'pages/portal-details']}
  />
);

export const Body = () => pageFrame('app-container catalog-page miu-hub-page miu-booths-page');

// React logic: renders into <main data-react-root>.
const FILTERS = [
  ['all', 'All booths'],
  ['open', 'Open now'],
  ['upcoming', 'Upcoming']
];

const parseDay = value => {
  if (!value) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return d;
};
const nice = value => {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? new Date(`${value}T00:00:00`) : null;
  return d ? d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : value || '';
};
const opens = booth => {
  const date = booth.boothOpenDate || booth.date;
  return date ? `Opens ${nice(date)}${booth.boothOpenTime ? ` · ${siteTime(booth.boothOpenTime)}` : ''}` : '';
};

function boothStatus(booth) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = parseDay(booth.boothOpenDate || booth.date);
  const end = parseDay(booth.boothCloseDate) || start;
  if (start && today >= start && (!end || today <= end)) return { key: 'open', label: 'Open now' };
  if (start && start > today) return { key: 'upcoming', label: 'Upcoming' };
  return { key: 'scheduled', label: 'Campus booth' };
}

function BoothCard({ booth, onOpen }) {
  const status = boothStatus(booth);
  const hasPhoto = booth.image && booth.image !== booth.clubImage;
  // Same card as MIU Hub and Events. Booth images are usually club logos, so the cover shows
  // them whole on white, like logo covers there.
  return (
    <HubCard
      className="booth-timeline-item"
      data-club={booth.clubId}
      data-idx={booth.index}
      onOpen={onOpen}
      cover={
        <img
          className={'miu-hub-media' + (hasPhoto ? '' : ' university-brand-image')}
          src={image(hasPhoto ? booth.image : booth.clubImage || MIU_LOGO, 900)}
          alt=""
          loading="lazy"
          decoding="async"
        />
      }
      pill="Booth"
      badge={status.key === 'scheduled' ? '' : status.label}
      title={booth.title || booth.boothName || 'Booth'}
      meta={
        <>
          <Meta icon="calendar">{opens(booth) || 'Date to be announced'}</Meta>
          <Meta icon="place">{booth.boothLocation || 'MIU Campus'}</Meta>
        </>
      }
      description={booth.boothDescription || booth.description || ''}
      publisher={{ image: image(booth.clubImage || MIU_LOGO, 160), name: booth.clubName || 'MIU Club', role: 'Club booth' }}
    />
  );
}

export function App() {
  const pager = usePagedContent('booths', { search: true });
  const [activeFilter, setActiveFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const close = useCallback(() => setOpen(null), []);
  const items = (pager.rows || []).map(row => ({
    ...row.item,
    clubId: row.club.id,
    clubName: row.club.name,
    clubImage: row.club.image,
    index: row.index
  }));
  const booths = activeFilter === 'all' ? items : items.filter(b => boothStatus(b).key === activeFilter);
  const status = open ? boothStatus(open) : null;

  let list;
  if (!pager.rows) list = pager.error ? pager.error.message : null;
  else if (!booths.length)
    list = (
      <p className="events-empty">
        {pager.searching || activeFilter !== 'all' ? 'No booths match your filter.' : 'No approved booths right now.'}
      </p>
    );
  else list = booths.map(booth => <BoothCard key={`${booth.clubId}-${booth.index}`} booth={booth} onOpen={() => setOpen(booth)} />);

  return (
    <section className="events-page">
      <div className="miu-ref-hero">
        <div className="miu-ref-hero-copy">
          <span className="admin-eyebrow">Campus booths</span>
          <h1 className="miu-ref-hero-title is-burgundy">Booths</h1>
        </div>
      </div>
      <div className="miu-ref-toolbar">
        <FilterPills
          id="boothFilterPills"
          label="Filter booths"
          options={FILTERS}
          value={activeFilter}
          onChange={setActiveFilter}
          attr="data-booth-filter"
        />
        <SearchBox id="miuBoothSearch" label="Search booths" placeholder="Search booths…" pager={pager} />
      </div>
      <header className="miu-ref-section-head">
        <h2>Available booths</h2>
        <a className="miu-ref-section-meta" href="/#calendar">
          Calendar <span aria-hidden="true">→</span>
        </a>
      </header>
      <div id="boothsList" className="miu-hub-list" ref={pager.listRef} aria-busy={String(pager.busy)}>
        {list}
      </div>
      <Pagination pager={pager} label="booths pages" />
      <DetailSheet
        id="boothDetail"
        item={open}
        onClose={close}
        closeId="boothBack"
        closeLabel="Close booth details"
        logo={open?.clubImage || ''}
        club={open?.clubName || ''}
        title={open?.title || open?.boothName || 'Booth'}
        status={status?.label || ''}
        statusId="detailStatus"
        withMeta
        statusClass={'booth-sheet-status' + (status ? ` is-${status.key}` : '')}
        facts={
          open
            ? [
                ['Location', open.boothLocation, 'place'],
                ['Opens', nice(open.boothOpenDate || open.date), 'calendar'],
                ['Time', siteTime(open.boothOpenTime), 'time'],
                ['Closes', nice(open.boothCloseDate), 'closes']
              ].filter(([, value]) => value)
            : []
        }
        aboutTitle="About this booth"
        about={open ? open.boothDescription || open.description || '' : ''}
        clubId={open?.clubId}
      />
    </section>
  );
}
