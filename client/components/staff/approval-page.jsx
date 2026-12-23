// What every approval-team dashboard page shares (PR, English, Dean, Faculty Advisor, Security, SSO):
// the <head>, the sidebar's brand row, the banner and the scripts at the end of the page.
import { Slot } from '../../lib/slot.js';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreload, PageMeta } from '../shared/page-head.jsx';

const LOGO = 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png';
export const approvalBodyProps = { className: 'staff-dashboard approval-dashboard' };

export function ApprovalHead({ title, children }) {
  return (
    <>
      <PageMeta />
      <CoreScripts />
      <title>{`${title} · MIU Activities`}</title>
      <FontPreload />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <FontNoscript />
      <CoreStyles />
      <AppIcons />
      <link rel="stylesheet" href={asset('/assets/css/pages/approval-dashboard.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/event-reports.css')} />
      {children}
      <script src={asset('/assets/js/feed-media.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/club-dashboard-ref.css')} />
      <link rel="stylesheet" href={asset('/assets/css/sidebar-clean.css')} />
    </>
  );
}

// Same brand row as the club dashboard's sidebar (desktop only; the phone drawer has its own heading).
export function ApprovalBrand({ name }) {
  return (
    <div className="president-sidebar-brand" aria-hidden="true">
      <img src={LOGO} alt="" />
      <span><strong>{name}</strong><small>Approval Dashboard</small></span>
    </div>
  );
}

export function ApprovalHero({ label = 'APPROVALS COMMITTEE', title, titleId = 'committeeTitle', note, children }) {
  return (
    <div className="committee-top">
      <div className="club-dashboard-identity">
        <span className="club-dashboard-logo"><img src={LOGO} alt="" /></span>
        <div>
          <div className="committee-label">{label}</div>
          {' '}
          <h2 id={titleId}>{title}</h2>
          {' '}
          <p className="club-dashboard-subtitle">{note}</p>
          {children}
        </div>
      </div>
      {' '}
      <div className="top-actions">
        <a className="secondary-btn" href="/?explore=clubs">Home</a>
        {' '}
        <a className="secondary-btn" href="/" data-history-back="">Back</a>
      </div>
    </div>
  );
}

export function ApprovalScripts() {
  return (
    <>
      <Slot name="BUNDLE:dashboard-sidebar" />
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <Slot name="BUNDLE:report-dashboard-panels" />
      <Slot name="BUNDLE:staff-overview-card" />
    </>
  );
}
