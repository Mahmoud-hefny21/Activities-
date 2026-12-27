// The website's popup: burgundy header, body and buttons (styles: "site-dialog" in site-theme.css).
// SiteDialog is the frame; confirmAction asks "are you sure?" in it and answers true or false. The admin dashboard
// has its own popup design and answers through window.miuConfirmAction (client/components/admin/admin-ui.jsx).
import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

// queue: a name for a popup nobody asked for; it waits until no other popup is open (site-loading.js).
export function SiteDialog({ eyebrow, title, note, label = title, queue, onClose, children }) {
  const dialogRef = useRef(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    if (queue && window.queueSitePrompt) window.queueSitePrompt(queue, dialog, { requested: true, eligible: () => dialog.isConnected });
    else if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);
  function close() {
    const dialog = dialogRef.current;
    if (dialog?.open && typeof dialog.close === 'function') dialog.close();
    else dialog?.removeAttribute('open');
    onClose();
  }
  return (
    <dialog
      ref={dialogRef}
      className="site-dialog"
      data-prompt={queue}
      aria-label={label}
      onCancel={event => {
        event.preventDefault();
        close();
      }}
      onClick={event => {
        if (event.target === dialogRef.current) close();
      }}
    >
      <div className="site-dialog-inner">
        <div className="modal-close-rail">
          <button type="button" className="site-dialog-close" aria-label="Close" onClick={close}>
            ×
          </button>
        </div>
        <header className="site-dialog-header">
          <span className="committee-label">{eyebrow}</span>
          <h4>{title}</h4>
          {note && <p className="site-dialog-note">{note}</p>}
        </header>
        {typeof children === 'function' ? children(close) : children}
      </div>
    </dialog>
  );
}

// One sentence gets its own verb on the button: "Archive this club? …" → Archive.
const VERBS =
  /\b(archive|delete|remove|restore|reject|accept|publish|close|open|reopen|reset|cancel|load|undo|import|replace|discard|send|end)\b/i;
export function confirmQuestion(options) {
  if (typeof options === 'object' && options) return options;
  const text = String(options || 'Continue?').trim(),
    end = text.indexOf('?') + 1;
  const title = end ? text.slice(0, end) : text,
    verb = VERBS.exec(title)?.[1].toLowerCase();
  return {
    title,
    message: end ? text.slice(end).trim() : '',
    confirm: verb ? verb[0].toUpperCase() + verb.slice(1) : 'Continue',
    danger: ['archive', 'delete', 'remove', 'reject', 'discard', 'load', 'replace'].includes(verb)
  };
}

function askInDialog(options) {
  const { title, message, list = [], confirm = 'Continue', cancel = 'Go back', danger } = confirmQuestion(options);
  return new Promise(resolve => {
    const host = document.body.appendChild(document.createElement('div')),
      root = createRoot(host),
      before = document.activeElement;
    const answer = value => {
      resolve(value);
      setTimeout(() => {
        root.unmount();
        host.remove();
        before?.focus?.({ preventScroll: true });
      });
    };
    let agreed = false;
    flushSync(() =>
      root.render(
        <SiteDialog eyebrow="PLEASE CONFIRM" title={title} onClose={() => answer(agreed)}>
          {close => (
            <div className="site-dialog-form">
              <div className="site-dialog-body">
                {message && <p className="site-dialog-intro">{message}</p>}
                {list.map(line => (
                  <p key={line} className="site-dialog-point">
                    {line}
                  </p>
                ))}
              </div>
              <div className="site-dialog-footer">
                <button type="button" className="secondary-btn" autoFocus={Boolean(danger)} onClick={close}>
                  {cancel}
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  autoFocus={!danger}
                  onClick={() => {
                    agreed = true;
                    close();
                  }}
                >
                  {confirm}
                </button>
              </div>
            </div>
          )}
        </SiteDialog>
      )
    );
  });
}

export const confirmAction = options => (window.miuConfirmAction || askInDialog)(options);
