// Server-only template private:error-page (services/platform/react-pages.js), filled in by the server.
import { asset, SiteFont } from '../components/shared/page-head.jsx';
import { ErrorCard } from '../components/shared/error-card.jsx';
export const htmlProps = { "lang": "en" };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <meta name="theme-color" content="#f8fafc" />
      <title>{"{{TITLE}} · MIU Activities"}</title>
      <SiteFont />
      <link rel="stylesheet" href={asset('/assets/css/pages/error-page.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark.css')} />
      <link rel="stylesheet" href={asset('/assets/css/redesign.css')} />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
    </>
  );
}

export function Body() {
  return (
    <>
      <ErrorCard spaced status="{{STATUS}}" title="{{TITLE}}" detail="{{DETAIL}}"
        help="Your work and account are safe. You can go back and try again, or return to the portal home page."
        reference="If this keeps happening, contact MIU support and mention error {{STATUS}}.">
        <a className="home-action" href="/">Go to home</a>
        {' '}
        <button className="back-action" type="button" data-action="history-back">Go back</button>
        {' '}
        {"{{RETRY_BUTTON}}"}
      </ErrorCard>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}
