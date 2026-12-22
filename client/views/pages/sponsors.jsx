// The page at /pages/sponsors.html, served by Express (services/platform/react-pages.js) from this file.
import { useCallback, useState } from 'react';
import { DetailSheet, HubCard, Meta, MIU_LOGO, Pagination, SearchBox, FilterPills, image, usePagedContent } from '../../components/content/public-content.jsx';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreconnect, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <script src={asset('/assets/js/public-live-data.js')}></script>
      <title>{"Sponsors - MIU Activities"}</title>
      <FontPreconnect />
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <link rel="stylesheet" href={asset('/assets/css/pages/events.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/public-listings.css')} />
      <link rel="stylesheet" href={asset('/assets/css/event-modal.css')} />
      <AppIcons />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/content-pagination.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/miu-hub.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/portal-details.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div className="page-shell">
        <div id="site-header"></div>
        {' '}
        <main className="app-container catalog-page miu-hub-page miu-sponsors-page" data-react-root></main>
      </div>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>.
const FILTERS = [['all', 'All'], ['with-logo', 'Featured Brands'], ['with-company', 'Organizations']];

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
    <HubCard className="sponsor-timeline-item" data-club={sponsor.clubId} data-idx={sponsor.index} onOpen={onOpen}
      cover={<img className="miu-hub-media university-brand-image" src={image(sponsor.sponsorLogo || sponsor.clubImage || MIU_LOGO, 900)} alt="" loading="lazy" decoding="async" />}
      pill="Sponsor" title={title}
      meta={<>{company ? <Meta icon="company">{company}</Meta> : null}<Meta icon="people">Supports {sponsor.clubName || 'MIU student activities'}</Meta></>}
      description={desc && desc.trim().toLowerCase() !== company.toLowerCase() ? desc : ''}
      publisher={{ image: image(sponsor.clubImage || MIU_LOGO, 160), name: sponsor.clubName || 'MIU Club', role: 'Club Sponsor' }} />
  );
}

export function App() {
  const pager = usePagedContent('sponsors', { search: true });
  const [activeFilter, setActiveFilter] = useState('all');
  const [open, setOpen] = useState(null);
  const close = useCallback(() => setOpen(null), []);
  const items = (pager.rows || []).map(row => ({ ...row.item, clubId: row.club.id, clubName: row.club.name, clubImage: row.club.image, index: row.index }));
  const sponsors = activeFilter === 'with-logo' ? items.filter(s => Boolean(s.sponsorLogo))
    : activeFilter === 'with-company' ? items.filter(s => Boolean((s.sponsorCompany || '').trim())) : items;

  let list;
  if (!pager.rows) list = pager.error ? pager.error.message : null;
  else if (!sponsors.length) list = <p className="events-empty">{pager.searching || activeFilter !== 'all' ? 'No sponsors match your filter.' : 'No approved sponsors right now.'}</p>;
  else list = sponsors.map(sponsor => <SponsorCard key={`${sponsor.clubId}-${sponsor.index}`} sponsor={sponsor} onOpen={() => setOpen(sponsor)} />);

  return (
    <section className="events-page">
      <div className="miu-ref-hero">
        <div className="miu-ref-hero-copy">
          <span className="admin-eyebrow">MIU Hub · Partners</span>
          {' '}
          <h1 className="miu-ref-hero-title is-burgundy">Sponsors</h1>
          {' '}
          <p className="miu-ref-hero-sub">
            Partners and sponsors supporting student life at MIU.
          </p>
        </div>
      </div>
      {' '}
      <div className="miu-ref-toolbar">
        <FilterPills id="sponsorFilterPills" label="Filter sponsors" options={FILTERS} value={activeFilter} onChange={setActiveFilter} attr="data-sponsor-filter" />
        {' '}
        <SearchBox id="miuSponsorSearch" label="Search sponsors" placeholder="Search sponsors…" pager={pager} />
      </div>
      {' '}
      <header className="miu-ref-section-head">
        <h2>Our Sponsors</h2>
        {' '}
        <a className="miu-ref-section-meta" href="/clubs">
          Explore Clubs
          {' '}
          <span aria-hidden="true">→</span>
        </a>
      </header>
      {' '}
      <div id="sponsorsList" className="miu-hub-list" ref={pager.listRef} aria-busy={String(pager.busy)}>{list}</div>
      <Pagination pager={pager} label="sponsors pages" />
      {' '}
      <DetailSheet id="sponsorDetail" item={open} onClose={close} closeId="sponsorBack" closeLabel="Close sponsor details"
        logo={open?.sponsorLogo || open?.clubImage || ''} club={open?.clubName || ''} title={open?.title || open?.sponsorName || 'Sponsor'}
        status="Sponsor" facts={open ? [['Company', open.sponsorCompany, 'company'], ['Supported club', open.clubName, 'people']].filter(([, value]) => String(value || '').trim()) : []}
        aboutTitle="About this sponsor" about={open ? sponsorDescription(open) : ''} clubId={open?.clubId} />
    </section>
  );
}
