// The page at /pages/attendance-qr.html, served by Express (services/platform/react-pages.js) from this file.
import { Slot } from '../../lib/slot.js';
import { StudentQr } from '../../components/attendance/reverse-attendance.jsx';
import { asset, SiteFont } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
      <title>{"My attendance QR · MIU Activities"}</title>
      <SiteFont />
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark.css')} />
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/mobile-sidebars.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-polish.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/dashboard-hero.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/reverse-attendance.css')} />
      <script src={asset('/assets/js/shared.js')}></script>
      <script src={asset('/assets/js/search-text.js')}></script>
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/attendance-qr-style.js')} defer></script>
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
      <Slot name="BUNDLE:bottom-bar" />
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container container reverse-attendance-page" data-reverse-attendance="student" data-react-root></main>
      {' '}
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root> (client/components/attendance/reverse-attendance.jsx).
export function App() {
  return <StudentQr />;
}
