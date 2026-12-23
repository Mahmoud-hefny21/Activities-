// The page at /pages/attendance-qr.html, served by Express (services/platform/react-pages.js) from this file.
import { Slot } from '../../lib/slot.js';
import { StudentQr } from '../../components/attendance/reverse-attendance.jsx';
import { ToolHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export const Head = () => (
  <ToolHead title="My attendance QR · MIU Activities" zoom features={false}
    styles={['modal-controls', 'mobile-sidebars']}
    late={['pages/dashboard-hero', 'pages/reverse-attendance']}
    scripts={['layout', 'attendance-qr-style', 'pwa-register']}>
    <Slot name="BUNDLE:bottom-bar" />
  </ToolHead>
);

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
