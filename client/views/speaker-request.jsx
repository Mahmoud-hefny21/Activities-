// The page at /speaker-request.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect } from 'react';
import { asset, SiteFont } from '../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <meta charSet="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <title>{"Speaker requests · MIU Activities"}</title>
      <SiteFont />
      <script src={asset('/assets/js/shared.js')}></script>
      <script src={asset('/assets/js/search-text.js')}></script>
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark-theme.css')} />
      <link rel="stylesheet" href={asset('/assets/css/shared-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-theme.css')} />
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      {' '}
      <main className="page-shell" data-react-root></main>
      {' '}
      <div id="site-footer"></div>
      <script src={asset('/assets/js/layout.js')} defer></script>
    </>
  );
}

// React logic: speaker requests now live in the Club Dashboard, so this old address forwards there.
const TARGET = '/club-dashboard#speakerRequestDashboardPanel';
export function App() {
  useEffect(() => { window.location.replace(TARGET); }, []);
  return (
    <p>
      Speaker requests are managed by authorized club representatives in the{' '}
      <a href={TARGET}>Club Dashboard</a>.
    </p>
  );
}
