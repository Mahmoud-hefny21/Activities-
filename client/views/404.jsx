// The page at /404.html, served by Express (services/platform/react-pages.js) from this file.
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
      <title>{"Page not found | MIU Activities"}</title>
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
      <ErrorCard status="404" title="We couldn’t find that page"
        detail="The address may be incorrect, or the page may have moved."
        help="Your account and saved work are safe. Check the link, or return to the portal home page."
        reference="If you followed a link on MIU Activities, contact support and mention error 404.">
        <a className="home-action" href="/">Go to home</a>
        <button className="back-action" type="button" data-action="history-back">Go back</button>
      </ErrorCard>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}
