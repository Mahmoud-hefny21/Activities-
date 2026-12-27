// The page at /pages/sponsors.html, served by Express (services/platform/react-pages.js) from this file.
import { useCallback, useState } from 'react';
import {
  DetailSheet,
  HubCard,
  Meta,
  Pagination,
  SearchBox,
  FilterPills,
  image,
  usePagedContent
} from '../../components/content/public-content.jsx';
import { MIU_LOGO } from '../../lib/brand.js';
import { pageFrame, SiteHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => (
  <SiteHead
    title="Sponsors · MIU Activities"
    live
    styles={['pages/events', 'pages/public-listings', 'event-modal', 'modal-controls', 'content-pagination']}
    late={['pages/miu-hub', 'pages/portal-details']}
  />
);

export const Body = () => pageFrame('app-container catalog-page miu-hub-page miu-sponsors-page');

// React logic: renders into <main data-react-root>.
const FILTERS = [
  ['all', 'All'],
  ['with-logo', 'Featured brands'],
  ['with-company', 'Organizations']
];

function sponsorDescription(sponsor) {
  const description = sponsor.sponsorDescription || sponsor.description || '';
  const normalized = description.trim().replace(/\s+/g, ' ').toLowerCase();
  return /^i don'?t know anyth(?:ing|img) blabla$/.test(normalized) ? '' : description;
}

function SponsorCard({ sponsor, onOpen }) {
  const title = sponsor.title || sponsor.sponsorName || 'Sponsor';
  const desc = sponsorDescription(sponsor);
  const company = String(sponsor.sponsorCompany || '').trim();
  // Same card as MIU Hub and Events; the sponsor logo is shown whole.
  return (
    <HubCard
      className="sponsor-timeline-item"
      data-club={sponsor.clubId}
      data-idx={sponsor.index}
      onOpen={onOpen}
      cover={
        <img
          className="miu-hub-media university-brand-image"
          src={image(sponsor.sponsorLogo || sponsor.clubImage || MIU_LOGO, 900)}
          alt=""
          loading="lazy"
          decoding="async"
        />
      }
      pill="Sponsor"
      title={title}
      meta={
        <>
          {company ? <Meta icon="company">{company}</Meta> : null}
          <Meta icon="people">Supports {sponsor.clubName || 'MIU student activities'}</Meta>
        </>
      }
      description={desc && desc.trim().toLowerCase() !== company.toLowerCase() ? desc : ''}
      publisher={{ image: image(sponsor.clubImage || MIU_LOGO, 160), name: sponsor.clubName || 'MIU Club', role: 'Club sponsor' }}
    />
  );
}

export function App() {
  const pager = usePagedContent('sponsors', { search: true });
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
  const sponsors =
    activeFilter === 'with-logo'
      ? items.filter(s => Boolean(s.sponsorLogo))
      : activeFilter === 'with-company'
        ? items.filter(s => Boolean((s.sponsorCompany || '').trim()))
        : items;

  let list;
  if (!pager.rows) list = pager.error ? pager.error.message : null;
  else if (!sponsors.length)
    list = (
      <p className="events-empty">
        {pager.searching || activeFilter !== 'all' ? 'No sponsors match your filter.' : 'No approved sponsors right now.'}
      </p>
    );
  else
    list = sponsors.map(sponsor => (
      <SponsorCard key={`${sponsor.clubId}-${sponsor.index}`} sponsor={sponsor} onOpen={() => setOpen(sponsor)} />
    ));

  return (
    <section className="events-page">
      <div className="miu-ref-hero">
        <div className="miu-ref-hero-copy">
          <span className="admin-eyebrow">Our partners</span>
          <h1 className="miu-ref-hero-title is-burgundy">Sponsors</h1>
        </div>
      </div>
      <div className="miu-ref-toolbar">
        <FilterPills
          id="sponsorFilterPills"
          label="Filter sponsors"
          options={FILTERS}
          value={activeFilter}
          onChange={setActiveFilter}
          attr="data-sponsor-filter"
        />
        <SearchBox id="miuSponsorSearch" label="Search sponsors" placeholder="Search sponsors…" pager={pager} />
      </div>
      <header className="miu-ref-section-head">
        <h2>Our sponsors</h2>
        <a className="miu-ref-section-meta" href="/clubs">
          Explore clubs <span aria-hidden="true">→</span>
        </a>
      </header>
      <div id="sponsorsList" className="miu-hub-list" ref={pager.listRef} aria-busy={String(pager.busy)}>
        {list}
      </div>
      <Pagination pager={pager} label="sponsors pages" />
      <DetailSheet
        id="sponsorDetail"
        item={open}
        onClose={close}
        closeId="sponsorBack"
        closeLabel="Close sponsor details"
        logo={open?.sponsorLogo || open?.clubImage || ''}
        club={open?.clubName || ''}
        title={open?.title || open?.sponsorName || 'Sponsor'}
        status="Sponsor"
        facts={
          open
            ? [
                ['Company', open.sponsorCompany, 'company'],
                ['Supported club', open.clubName, 'people']
              ].filter(([, value]) => String(value || '').trim())
            : []
        }
        aboutTitle="About this sponsor"
        about={open ? sponsorDescription(open) : ''}
        clubId={open?.clubId}
      />
    </section>
  );
}
