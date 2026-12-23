// The one design of the approval team (PR, English, Dean, Faculty Advisor, Security, SSO, MIU Events):
// the banner and the sidebar's brand row, plus the <head> and scripts of the six approval pages.
// Its styles are in public/assets/css/staff-dashboard.css. Edit these two files to change all seven.
import { Slot } from '../../lib/slot.js';
import { asset, AppIcons, CoreScripts, CoreStyles, FontNoscript, FontPreload, PageMeta } from './page-head.jsx';
import { MIU_SEAL } from '../../lib/brand.js';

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
      <link rel="stylesheet" href={asset('/assets/css/staff-dashboard.css')} />
    </>
  );
}

// Same brand row as the club dashboard's sidebar (desktop only; the phone drawer has its own heading).
export function StaffBrand({ name, note = 'Approval Dashboard' }) {
  return (
    <div className="president-sidebar-brand" aria-hidden="true">
      <img src={MIU_SEAL} alt="" />
      <span><strong>{name}</strong><small>{note}</small></span>
    </div>
  );
}

// Logo, name, one short line, Home and Back (phones and tablets have those two in the bottom bar and menu).
export function StaffBanner({ title, note, children }) {
  return (
    <div className="committee-top">
      <div className="club-dashboard-identity">
        <span className="club-dashboard-logo"><img src={MIU_SEAL} alt="" /></span>
        <div>
          <h2 id="committeeTitle">{title}</h2>
          <p className="club-dashboard-subtitle">{note}</p>
          {children}
          <div className="top-actions">
            <a className="secondary-btn" href="/">Home</a>
            {' '}
            <a className="secondary-btn" href="/" data-history-back="">Back</a>
          </div>
        </div>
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
