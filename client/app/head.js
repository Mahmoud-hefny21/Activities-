// Swaps the <head> between pages of the React app: each page keeps exactly its own
// stylesheets (in its own order, so the cascade matches a full page load), its title and
// viewport. New stylesheets finish loading before the page appears; the old page's
// stylesheets are removed only after it is gone, so nothing renders unstyled.
import { Children, Fragment, isValidElement } from 'react';

// expand: also unfold plain head components (client/components/shared/page-head.jsx), which have no hooks.
const flatten = (node, out = [], expand = false) => {
  Children.forEach(node, child => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) flatten(child.props.children, out, expand);
    else if (expand && typeof child.type === 'function') flatten(child.type(child.props), out, expand);
    else out.push(child);
  });
  return out;
};

// What a page module's Head() asks for.
export function headSpec(Head) {
  const spec = { title: '', viewport: '', styles: [], scripts: [] };
  for (const el of flatten(Head ? Head() : null, [], true)) {
    const p = el.props;
    if (el.type === 'title') spec.title = [].concat(p.children).join('');
    else if (el.type === 'meta' && p.name === 'viewport') spec.viewport = p.content;
    else if (el.type === 'link' && p.rel === 'stylesheet') spec.styles.push(p.href);
    else if (el.type === 'script' && p.src) spec.scripts.push(p.src);
  }
  return spec;
}

// Main element and body classes come from the page's Body(): <main ... data-react-root>.
// Finds <main> in a page's Body, at the top level or inside <div className="page-shell">
// (the wrapper most pages put around the header and main; some CSS depends on it).
function findMain(nodes, parent = null) {
  for (const el of nodes) {
    if (el.type === 'main') return { main: el, shell: /(^|\s)page-shell(\s|$)/.test(parent?.props.className || '') };
    if (typeof el.type === 'string' && el.props.children) {
      const found = findMain(flatten(el.props.children), el);
      if (found) return found;
    }
  }
  return null;
}
export function frameSpec(module) {
  const found = findMain(flatten(module.Body()));
  if (!found) throw new Error('A React app page needs <main data-react-root> in its Body.');
  const { children, ...mainProps } = found.main.props;
  return { mainProps, shell: found.shell, bodyClass: module.bodyProps?.className || '' };
}

let marker;
const hrefPath = href => {
  try {
    const url = new URL(href, location.origin);
    return url.origin === location.origin ? url.pathname + url.search : url.href;
  } catch {
    return href;
  }
};
// The page's own stylesheets (those its Head lists) sit before this marker and are swapped
// between pages. Every other stylesheet (the web font, theme-toggle.css, mobile-sidebars.css
// and others that scripts add) is never touched, exactly as on a normal page load.
function styleMarker(spec) {
  if (marker) return marker;
  const own = new Set(spec.styles.map(hrefPath));
  const initial = [...document.head.querySelectorAll('link[rel="stylesheet"]')].filter(link =>
    own.has(hrefPath(link.getAttribute('href')))
  );
  initial.forEach(link => {
    link.dataset.pageStyle = '';
  });
  marker = document.createElement('meta');
  marker.name = 'miu-page-styles';
  const last = initial.at(-1);
  if (last) last.after(marker);
  else document.head.append(marker);
  return marker;
}

const scriptPath = src => new URL(src, location.origin).pathname;
const loadedScript = src => [...document.scripts].some(script => script.src && scriptPath(script.src) === scriptPath(src));
const loadScript = src =>
  new Promise(resolve => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = script.onerror = resolve;
    document.head.append(script);
  });

// Before the page shows: its stylesheets are in place and loaded, its scripts have run.
export async function prepareHead(spec) {
  const end = styleMarker(spec);
  const kept = new Map([...document.head.querySelectorAll('link[data-page-style]')].map(link => [link.getAttribute('href'), link]));
  const loads = [];
  const wanted = spec.styles.map(href => {
    const existing = kept.get(href);
    if (existing) return existing;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.pageStyle = '';
    loads.push(
      new Promise(resolve => {
        link.onload = link.onerror = resolve;
      })
    );
    return link;
  });
  // Place each wanted stylesheet before the next one, from the end, moving only what is out of order.
  let next = end;
  for (let i = wanted.length - 1; i >= 0; i--) {
    const link = wanted[i];
    if (link.parentNode !== document.head || !(link.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING))
      document.head.insertBefore(link, next);
    next = link;
  }
  await Promise.all(loads);
  // Classic scripts run once per visit, in the page's order; a script already loaded is not loaded again.
  for (const src of spec.scripts) if (!loadedScript(src)) await loadScript(src);
}

// After the new page is on screen.
export function finishHead(spec) {
  const wanted = new Set(spec.styles);
  document.head.querySelectorAll('link[data-page-style]').forEach(link => {
    if (!wanted.has(link.getAttribute('href'))) link.remove();
  });
  if (spec.title) document.title = spec.title;
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport && spec.viewport) viewport.content = spec.viewport;
}

const htmlName = { className: 'class', htmlFor: 'for' };
let bodyClasses = [];
export function applyFrame(frame, main) {
  // Wrap or unwrap the header and main in .page-shell, as the page's own Body has them.
  const header = document.getElementById('site-header');
  const current = main.parentElement?.classList.contains('page-shell') ? main.parentElement : null;
  if (frame.shell && !current && header) {
    const shell = document.createElement('div');
    shell.className = 'page-shell';
    header.before(shell);
    shell.append(header, document.createTextNode(' '), main);
  } else if (!frame.shell && current) {
    current.before(...current.childNodes);
    current.remove();
  }
  for (const { name } of [...main.attributes]) if (name !== 'data-react-root') main.removeAttribute(name);
  for (const [key, value] of Object.entries(frame.mainProps)) {
    if (value === false || value == null) continue;
    main.setAttribute(htmlName[key] || key, value === true ? '' : String(value));
  }
  document.body.classList.remove(...bodyClasses);
  bodyClasses = frame.bodyClass.split(/\s+/).filter(Boolean);
  document.body.classList.add(...bodyClasses);
}
