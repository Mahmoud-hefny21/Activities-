// The page at /pages/year-plan.html, served by Express (services/platform/react-pages.js) from this file.
import { StudioHead } from '../../components/content/content-studio.jsx';
import { YearPlanPanel } from '../../components/content/year-plan.jsx';
import { pageFrame } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export const Head = () => <StudioHead title="Year plan" styles={['pages/club-content']} />;

export const Body = () => pageFrame('app-container', false);

// React logic: renders into <main data-react-root>. The server answers only those who manage the club's events.
export function App() {
  return (
    <section className="committee-card">
      <div className="committee-top">
        <div>
          <div className="committee-label">CLUB CALENDAR</div>
          <h2>Year plan</h2>
        </div>
        <div className="top-actions">
          <a className="secondary-btn page-back-control" href="/" data-history-back="">
            Back
          </a>
        </div>
      </div>
      <YearPlanPanel />
    </section>
  );
}
