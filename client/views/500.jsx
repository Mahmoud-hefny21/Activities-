// The page at /500.html, served by Express (services/platform/react-pages.js) from this file.
import { asset } from '../components/shared/page-head.jsx';
import { ErrorCard, ErrorHead } from '../components/shared/error-card.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <ErrorHead title="Something went wrong" />;

export function Body() {
  return (
    <>
      <ErrorCard
        status="500"
        title="Something went wrong"
        detail="Please try again in a moment."
        help="Sent a form? Check its status before sending again."
        reference="Error 500"
      >
        <a className="home-action" href="/">
          Go to home
        </a>
        <button className="back-action" type="button" data-action="history-back">
          Go back
        </button>
        <button className="retry-action" type="button" data-action="reload">
          Try again
        </button>
      </ErrorCard>
      <script src={asset('/assets/js/theme.js')} defer></script>
    </>
  );
}
