// Reuse the event popup and registration workflow on pages without its markup: add the popup frame
// from /components/event-popup.html, then import the React bundle it names (client/entries/event-modal.jsx),
// which sets window.openEventModal.
(() => {
  let pending;
  const failed = () => new Error('Event details could not be loaded. Please try again.');
  const load = async () => {
    const response = await fetch('/components/event-popup.html', { cache: 'no-cache' });
    if (!response.ok) throw failed();
    const template = document.createElement('template');
    template.innerHTML = await response.text();
    const bundle = template.content.querySelector('script[type="module"]');
    if (!bundle) throw failed();
    bundle.remove();
    if (!document.getElementById('eventModal')) document.body.append(template.content);
    try {
      await import(bundle.getAttribute('src'));
    } catch {
      throw failed();
    }
  };
  const open = async event => {
    if (!pending)
      pending = load().catch(error => {
        pending = null;
        throw error;
      });
    await pending;
    if (window.openEventModal === open) throw failed();
    window.openEventModal(event);
  };
  if (!window.openEventModal) window.openEventModal = open;
})();
