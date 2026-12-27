// The page at /pages/workflow.html, served by Express (services/platform/react-pages.js) from this file.
import { useEffect, useState } from 'react';
import { Board, Detail, request } from '../../components/staff/requests-board.jsx';
import { asset, CoreScripts, SiteFont } from '../../components/shared/page-head.jsx';
export const htmlProps = { lang: 'en' };

export function Head() {
  return (
    <>
      <meta charSet="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
      <title>{'Request workflow · MIU Activities'}</title>
      <CoreScripts />
      <SiteFont />
      <script src={asset('/assets/js/inline-actions.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/base.css')} />
      <link rel="stylesheet" href={asset('/assets/css/responsive.css')} />
      <link rel="stylesheet" href={asset('/assets/css/dark-theme.css')} />
      <link rel="stylesheet" href={asset('/assets/css/pages/workflow.css')} />
      <script src={asset('/assets/js/theme.js')} defer></script>
      <script src={asset('/assets/js/layout.js')} defer></script>
      <script src={asset('/assets/js/cloudinary-upload.js')} defer></script>
      <link rel="stylesheet" href={asset('/assets/css/shared-controls.css')} />
      <link rel="stylesheet" href={asset('/assets/css/site-theme.css')} />
      <script defer src={asset('/assets/js/pwa-register.js')}></script>
    </>
  );
}

export function Body() {
  return (
    <>
      <div id="site-header"></div>
      <main className="app-container workflow-page" data-react-root></main>
      <div id="site-footer"></div>
    </>
  );
}

// React logic: renders into <main data-react-root>. ?kind=&id= opens one request; otherwise the
// approval board for the signed-in account (client/components/staff/requests-board.jsx).
export const panel = 'mountWorkflowBoard';

export function App({ standalone = true } = {}) {
  const [context, setContext] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    request('/api/workflow/context')
      .then(setContext)
      .catch(failure => setError(failure.message));
  }, []);
  const params = new URLSearchParams(location.search);
  const showDetail = standalone && params.has('kind') && params.has('id');
  return (
    <>
      {standalone ? (
        <header className="workflow-hero">
          <a href={context?.dashboardUrl || '/club-dashboard'} className="workflow-back-pill" data-history-back="">
            ← Back to dashboard
          </a>
          <h1>Approval requests</h1>
        </header>
      ) : (
        <h1>Approval requests</h1>
      )}
      <div id="workflowWorkspace" aria-live="polite">
        {error ? (
          error
        ) : !context ? (
          <p>Loading your requests…</p>
        ) : showDetail ? (
          <Detail kind={params.get('kind')} id={params.get('id')} onError={failure => setError(failure.message)} />
        ) : (
          <Board context={context} />
        )}
      </div>
    </>
  );
}
