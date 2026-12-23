// The page at /500.html, served by Express (services/platform/react-pages.js) from this file.
import { AppIcons, asset, SiteFont } from '../components/shared/page-head.jsx';
import { ErrorCard } from '../components/shared/error-card.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <link rel="manifest" href="/manifest.webmanifest" />
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <meta name="theme-color" content="#f8fafc" />
      <title>{"Something went wrong | MIU Activities"}</title>
      <SiteFont />
      <link rel="stylesheet" href={asset('/assets/css/pages/error-page.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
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
      <ErrorCard status="500" title="Something went wrong"
        detail="We couldn’t complete this request. Please try again in a moment."
        help="Your saved work is safe. If you were submitting a form, check its status before sending it again."
        reference="If this keeps happening, contact MIU support and mention error 500.">
        <a className="home-action" href="/">Go to home</a>
        <button className="back-action" type="button" data-action="history-back">Go back</button>
        <button className="retry-action" type="button" data-action="reload">Try again</button>
      </ErrorCard>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}
