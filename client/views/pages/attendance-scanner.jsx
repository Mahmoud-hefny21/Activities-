// The page at /pages/attendance-scanner.html, served by Express (services/platform/react-pages.js) from this file.
import { Slot } from '../../lib/slot.js';
import { Scanner } from '../../components/attendance/reverse-attendance.jsx';
import { ToolHead } from '../../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export const Head = () => (
  <ToolHead title="Attendance Scanner · MIU Activities" zoom features={false}
    styles={['modal-controls', 'mobile-sidebars']}
    late={['pages/reverse-attendance']}
    scripts={['layout', 'attendance-qr-style', 'pwa-register']}>
    <Slot name="BUNDLE:bottom-bar" />
  </ToolHead>
);

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="app-container container reverse-attendance-page" data-reverse-attendance="scanner" data-react-root></main>
      {' '}
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root> (client/components/attendance/reverse-attendance.jsx).
export function App() {
  return <Scanner />;
}
