// The page at /offline.html, served by Express (services/platform/react-pages.js) from this file.
import { asset, AppIcons } from '../components/shared/page-head.jsx';
export const htmlProps = { "lang": "en", "data-theme": "light" };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <meta name="theme-color" content="#f8fafc" />
      <title>{"You're offline | MIU Activities"}</title>
      <script src={asset('/assets/js/offline-theme.js')}></script>
      <link rel="stylesheet" href={asset('/assets/css/offline.css')} />
      <link rel="stylesheet" href={asset('/assets/css/modal-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <AppIcons />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
    </>
  );
}

export function Body() {
  return (
    <>
      <main>
        <div className="offline-logo">
          <img src="https://res.cloudinary.com/dksecydgj/image/upload/v1796119910/miu-activities/static/pics/pwa-icon-192.png" alt="Misr International University" />
        </div>
        {' '}
        <h1>{"You're offline"}</h1>
        {' '}
        <p>
          This page needs an internet connection. Reconnect and try again. Forms and other changes cannot be saved while offline.
        </p>
        {' '}
        <button type="button" data-action="reload">Try again</button>
      </main>
    </>
  );
}
