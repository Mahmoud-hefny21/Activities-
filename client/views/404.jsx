// The page at /404.html, served by Express (services/platform/react-pages.js) from this file.
import { asset } from '../components/shared/page-head.jsx';
import { ErrorCard, ErrorHead } from '../components/shared/error-card.jsx';
export const htmlProps = { "lang": "en" };

export const Head = () => <ErrorHead title="Page not found" />;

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
