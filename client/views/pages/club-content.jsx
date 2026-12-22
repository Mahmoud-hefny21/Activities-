// The page at /pages/club-content.html, served by Express (services/platform/react-pages.js) from this file.
import { ContentStudio } from '../../components/content/content-studio.jsx';
import { YearPlanPanel } from '../../components/content/year-plan.jsx';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreload, PageMeta } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <title>{"Club Content Studio · MIU Activities"}</title>
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/pages/club-content.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <script src={asset('/assets/js/feed-media.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container" data-react-root></main>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}

// React logic: renders into <main data-react-root>. The studio hub lists every content type.
const MODULE_CARDS = [
  ['event-form', 'Upcoming Event', 'Submit a club event for the Events page.', <><rect x="3" y="4" width="18" height="17" rx="2"></rect><path d="M8 2v4M16 2v4M3 10h18"></path></>],
  ['feed-form', 'Latest Feed', 'Post an update to your club and home feed.', <><rect x="3" y="3" width="18" height="18" rx="2"></rect><rect x="7" y="7" width="5" height="5" rx="1"></rect><path d="M15 8h2M15 11h2M7 16h10"></path></>],
  ['sponsor-form', 'Upcoming Sponsor', 'Add a club sponsor for approval.', <polygon points="12 2 15.1 8.3 22 9.3 17 14.1 18.2 21 12 17.8 5.8 21 7 14.1 2 9.3 8.9 8.3 12 2"></polygon>],
  ['booth-form', 'Booth Opening Soon', 'Reserve a campus booth for your club.', <><path d="M3 10h18l-2-6H5l-2 6Z"></path><path d="M4 10v10h16V10M9 20v-6h6v6"></path></>]
];
const LINKS = [['event-form', 'Events'], ['feed-form', 'Feed'], ['sponsor-form', 'Sponsors'], ['booth-form', 'Booths']];

export function App() {
  return (
    <ContentStudio pageTitle="Content Studio" label="CLUB CONTENT" listTitle="Your content" summary panels={role => <>
      <div className={'panel' + (role === 'head' ? ' hidden' : '')}>
        <h2>Create content</h2>
        {' '}
        <p className="meta u-gap-below">
          Choose a module to submit new club content.
        </p>
        {' '}
        <div className="module-cards">
          {MODULE_CARDS.map(([file, title, text, icon]) => (
            <a key={file} className="module-card" href={`/pages/${file}.html`}>
              <svg className="module-card-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
              {' '}
              <strong>{title}</strong>
              {' '}
              <span>{text}</span>
            </a>
          ))}
        </div>
        {' '}
        <div className={'module-nav' + (role === 'head' ? ' hidden' : '')} aria-label="Content modules">
          {LINKS.map(([file, text]) => <a key={file} href={`/pages/${file}.html`}>{text}</a>)}
        </div>
      </div>
      {' '}
      <YearPlanPanel enabled={role === 'president'} />
    </>} />
  );
}
