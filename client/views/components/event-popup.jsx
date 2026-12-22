// The page at /components/event-popup.html, served by Express (services/platform/react-pages.js) from this file.
// event-popup-loader.js adds this frame to pages without one and imports the bundle named below;
// client/components/content/event-modal.jsx draws the panel.
import { Slot } from '../../lib/slot.js';

export const fragment = true;

export function Body() {
  return (
    <>
      <div className="event-modal hidden" id="eventModal" role="dialog" aria-modal="true" aria-labelledby="eventModalTitle">
        <article className="event-modal-panel"></article>
      </div>
      <Slot name="BUNDLE:event-modal" />
    </>
  );
}
