import { scrollToPageStart } from '../lib/page-scroll.mjs';
// The React app: every page listed in routes.js shares one page load. The header and footer
// are rendered once and stay; moving between these pages swaps only the page (and its
// stylesheets) through React Router, without reloading. Links to any other page load normally.
// Header/menu behaviour still comes from /assets/js/layout.js (shared with the other pages),
// which this app tells about each page change through window.MiuLayout.routeChanged().
import { StrictMode, memo, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import {
  createBrowserRouter,
  Outlet,
  RouterProvider,
  ScrollRestoration,
  useLoaderData,
  useLocation,
  useNavigationType
} from 'react-router';
import { Body as HeaderMarkup } from '../views/components/site-header.jsx';
import { Body as FooterMarkup } from '../views/components/site-footer.jsx';
import { ToastViewport } from '../components/shared/saved-toast.jsx';
import { applyFrame, finishHead, frameSpec, headSpec, prepareHead } from './head.js';
import { pathFor, spaPages } from './routes.js';

const paths = new Map(Object.entries(spaPages).map(([name, load]) => [pathFor(name), load]));
const isAppPath = pathname => paths.has(pathname);

// Header and footer markup never re-render: layout.js, theme.js and the push client add to
// and change it directly, exactly as on the other pages.
const Header = memo(() => createPortal(<HeaderMarkup />, document.getElementById('site-header')));
const Footer = memo(() => createPortal(<FooterMarkup />, document.getElementById('site-footer')));

// Help and About & Privacy arrive with their text already in <main> (it reads without scripts). It stays until the
// app's own copy is there, and leaves before the browser paints.
const serverNodes = [...document.querySelector('main[data-react-root]').childNodes];

function Page({ page }) {
  const main = document.querySelector('main[data-react-root]');
  const { pathname, search } = useLocation();
  useLayoutEffect(() => {
    serverNodes.splice(0).forEach(node => node.remove());
    applyFrame(page.frame, main);
    finishHead(page.head);
  }, [page, main]);
  return createPortal(<page.App key={pathname + search} standalone />, main);
}

// Where each page was left, for Back: the browser's own restore would glide there (the site scrolls smoothly) and stop
// short while the page is still loading.
const places = new Map();
let shownKey = 'default';
window.addEventListener('popstate', () => {
  document.documentElement.style.scrollBehavior = 'auto';
});

// Runs after each in-app page change (not the first load): layout.js updates the active
// header link, the Back target, the added Back button and the club quiz launcher.
function Root() {
  const location = useLocation();
  const type = useNavigationType();
  const previous = useRef(null);
  // ScrollRestoration handles history and anchors. Override smooth scrolling for new pages.
  useLayoutEffect(() => {
    if (location.hash) return;
    if (type === 'POP' && (previous.current !== null || performance.getEntriesByType?.('navigation')[0]?.type === 'back_forward')) return;
    scrollToPageStart();
  }, [location, type]);
  useEffect(() => {
    const url = location.pathname + location.search + location.hash;
    document.documentElement.style.scrollBehavior = '';
    const place = type === 'POP' && previous.current !== null && !location.hash && places.get(location.key);
    if (place?.y) window.siteStartup?.settleAt?.(place);
    shownKey = location.key;
    if (previous.current !== null && previous.current !== url) {
      window.MiuLayout?.recordNavigation?.(previous.current, type === 'PUSH');
      window.MiuLayout?.routeChanged?.();
      window.dispatchEvent(new CustomEvent('miu:route-change', { detail: { url } }));
    }
    previous.current = url;
  }, [location, type]);
  return (
    <>
      <Outlet />
      <ScrollRestoration />
      <ToastViewport />
    </>
  );
}

const loadedPages = new Map();
async function pageFor(path, load) {
  if (!loadedPages.has(path)) {
    const module = await load();
    loadedPages.set(path, { App: module.App, head: headSpec(module.Head), frame: frameSpec(module) });
  }
  return loadedPages.get(path);
}
function LoadedPage() {
  return <Page page={useLoaderData()} />;
}

function LeaveApp() {
  useEffect(() => {
    window.location.reload();
  }, []);
  return null;
}

// The server guards some pages (sign-in, role). A page change inside the app asks the server
// for the page first: only a plain 200 opens it here, anything else (a redirect to sign-in,
// 401, 403, an error) becomes a normal page load so the server's answer is what the user sees.
let firstLoad = true;
async function allowedByServer({ request }) {
  if (firstLoad) {
    firstLoad = false;
    return;
  }
  const url = new URL(request.url);
  let allowed = false;
  try {
    const response = await fetch(url.pathname + url.search, {
      method: 'HEAD',
      redirect: 'manual',
      credentials: 'same-origin',
      cache: 'no-store'
    });
    allowed = response.status === 200;
  } catch {
    /* Offline or unreachable: let the browser load it (the service worker may answer). */
  }
  if (allowed) return;
  window.location.assign(url.pathname + url.search + url.hash);
  return new Promise(() => {});
}

const router = createBrowserRouter([
  {
    Component: Root,
    HydrateFallback: () => null,
    children: [
      ...[...paths].map(([path, load]) => ({
        path,
        // Runs before every change to this page: the old page stays on screen until the
        // server allows it and the new one's code, stylesheets and scripts are ready.
        loader: async args => {
          window.miuKeepPage?.();
          places.set(shownKey, { y: window.scrollY, height: document.documentElement.scrollHeight });
          await allowedByServer(args);
          const page = await pageFor(path, load);
          await prepareHead(page.head);
          return page;
        },
        Component: LoadedPage
      })),
      { path: '*', Component: LeaveApp }
    ]
  }
]);

window.miuNavigate = url => {
  const target = new URL(url, location.href);
  if (target.origin === location.origin && isAppPath(target.pathname)) router.navigate(target.pathname + target.search + target.hash);
  else location.assign(url);
};

// Same-site links to app pages navigate inside the app; layout.js handles Back and the
// calendar link first (they call preventDefault), and anything else loads normally.
document.addEventListener('click', event => {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target.closest?.('a[href]');
  if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
  const target = new URL(link.href, location.href);
  if (target.origin !== location.origin || !isAppPath(target.pathname)) return;
  if (target.pathname === location.pathname && target.search === location.search && target.hash) return;
  event.preventDefault();
  router.navigate(target.pathname + target.search + target.hash);
});

const container = document.createElement('div');
container.hidden = true;
container.id = 'miu-app';
document.body.append(container);
// Synchronous first render: the header exists before layout.js starts (on DOMContentLoaded).
flushSync(() =>
  createRoot(container).render(
    <StrictMode>
      <Header />
      <Footer />
      <RouterProvider router={router} />
    </StrictMode>
  )
);
