// window.openEventModal on pages whose event popup markup comes from /components/event-popup.html
// (event-popup-loader.js adds it, then imports this bundle). The home page renders <EventModal />
// in its own App instead. Built as /assets/react/event-modal.js (scripts/react-site/build.mjs).
import { mountInHost } from '../lib/mount.jsx';
import { EventModal } from '../components/content/event-modal.jsx';

// The popup draws into #eventModal through a portal, so its root needs no place in the page.
mountInHost(document.createElement('div'), <EventModal />);
