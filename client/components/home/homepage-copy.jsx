import { useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

export const defaultTitle = 'University Clubs';
export const legacySubtitle = 'Explore all clubs and apply to the ones that match your interests.';
export const defaultSubtitle = 'More than a university. Explore clubs, discover opportunities, and make your MIU journey unforgettable.';

export function DefaultHomepageTitle() {
  return <>
    <span className="miu-hero-line">Find Your <em>People.</em></span>
    {' '}
    <span className="miu-hero-line">Find Your <em>Place.</em></span>
  </>;
}

let pending;
let loadedAt = 0;
let copy = {};
const listeners = new Set();
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export async function loadHomepageSettings(force = false) {
  if (!force && loadedAt && Date.now() - loadedAt < 30_000) return;
  if (!pending) {
    pending = (async () => {
      const response = await fetch('/api/site/homepage');
      if (!response.ok) return;
      const settings = await response.json();
      copy = {
        title: settings.title || copy.title,
        subtitle: settings.subtitle === legacySubtitle ? defaultSubtitle : settings.subtitle || copy.subtitle
      };
      loadedAt = Date.now();
      listeners.forEach(listener => listener());
    })().finally(() => { pending = null; });
  }
  await pending;
}

const getCopy = () => copy;
const clearedHosts = new WeakSet();
function portal(id, value) {
  const host = document.getElementById(id);
  if (!host) return null;
  if (!clearedHosts.has(host)) {
    host.replaceChildren();
    clearedHosts.add(host);
  }
  return createPortal(value, host);
}

export function HomepageCopy() {
  const { title, subtitle } = useSyncExternalStore(subscribe, getCopy, getCopy);
  return <>
    {title ? portal('homePageTitle', title === defaultTitle ? <DefaultHomepageTitle /> : String(title)) : null}
    {subtitle ? portal('homePageSubtitle', String(subtitle)) : null}
  </>;
}
