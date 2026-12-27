import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const BUS_EVENT = 'miu:saved-toast';

function normalizeOptions(options) {
  if (typeof options === 'string') return { title: options, variant: 'ok' };
  const opts = options && typeof options === 'object' ? options : {};
  return {
    id: Date.now() + Math.random(),
    title: typeof opts.title === 'string' && opts.title.trim() ? opts.title.trim() : 'Saved',
    variant: opts.variant === 'error' ? 'error' : 'ok',
    undoLabel: typeof opts.undoLabel === 'string' && opts.undoLabel.trim() ? opts.undoLabel.trim() : 'Undo',
    undoneTitle: typeof opts.undoneTitle === 'string' && opts.undoneTitle.trim() ? opts.undoneTitle.trim() : 'Undone',
    onUndo: typeof opts.onUndo === 'function' ? opts.onUndo : null,
    actionLabel: typeof opts.actionLabel === 'string' && opts.actionLabel.trim() ? opts.actionLabel.trim() : 'View',
    href: typeof opts.href === 'string' && opts.href.trim() ? opts.href.trim() : '',
    onAction: typeof opts.onAction === 'function' ? opts.onAction : null
  };
}

export function showSavedToast(options) {
  if (typeof window === 'undefined') return;
  const payload = normalizeOptions(options);
  if (window.__miuToastViewportActive) {
    window.dispatchEvent(new CustomEvent(BUS_EVENT, { detail: payload }));
    return;
  }
  if (typeof window.MiuSaveFeedback?.showSavedToast === 'function') {
    window.MiuSaveFeedback.showSavedToast(payload);
    return;
  }
  window.dispatchEvent(new CustomEvent(BUS_EVENT, { detail: payload }));
}

function CheckCircle2Icon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function AlertTriangleIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

function RotateCcwIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

export function ToastViewport() {
  const [toast, setToast] = useState(null);
  const [undoing, setUndoing] = useState(false);
  const timerRef = useRef(0);
  const hoveredRef = useRef(false);
  const undoingRef = useRef(false);
  const activeToastRef = useRef(null);
  const regionRef = useRef(null);

  const clearTimer = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = 0;
    }
  };

  const scheduleDismiss = item => {
    clearTimer();
    if (!item || hoveredRef.current || undoingRef.current) return;
    timerRef.current = window.setTimeout(() => {
      setToast(current => (current?.id === item.id ? null : current));
    }, 3000);
  };

  useEffect(() => {
    window.__miuToastViewportActive = true;
    const onToast = event => {
      const next = normalizeOptions(event.detail);
      undoingRef.current = false;
      setUndoing(false);
      activeToastRef.current = next;
      setToast(next);
      scheduleDismiss(next);
    };
    window.addEventListener(BUS_EVENT, onToast);
    return () => {
      window.__miuToastViewportActive = false;
      window.removeEventListener(BUS_EVENT, onToast);
      clearTimer();
    };
  }, []);

  // Above any open popup (shared.js). It goes back to the page before React takes it away.
  useLayoutEffect(() => {
    if (toast) window.miuKeepToastOnTop?.(regionRef.current);
  }, [toast]);
  useLayoutEffect(() => {
    const region = regionRef.current;
    return () => {
      if (region && region.parentNode !== document.body) document.body.append(region);
    };
  }, []);

  const dismiss = () => {
    clearTimer();
    undoingRef.current = false;
    setUndoing(false);
    activeToastRef.current = null;
    setToast(null);
  };

  const handleMouseEnter = () => {
    hoveredRef.current = true;
    clearTimer();
  };

  const handleMouseLeave = () => {
    hoveredRef.current = false;
    if (activeToastRef.current && !undoingRef.current) scheduleDismiss(activeToastRef.current);
  };

  const handleUndo = async () => {
    const current = activeToastRef.current;
    if (!current?.onUndo || undoingRef.current) return;
    undoingRef.current = true;
    setUndoing(true);
    clearTimer();
    try {
      await current.onUndo();
      undoingRef.current = false;
      setUndoing(false);
      showSavedToast({ title: current.undoneTitle || 'Undone', variant: 'ok' });
    } catch (error) {
      undoingRef.current = false;
      setUndoing(false);
      showSavedToast({ title: error?.message || 'Could not undo.', variant: 'error' });
    }
  };

  const handleAction = () => {
    const current = activeToastRef.current;
    dismiss();
    current?.onAction?.();
  };

  const region = (
    <div ref={regionRef} className="saved-toast-region" aria-live="polite" aria-atomic="true">
      {toast ? (
        <div
          key={toast.id}
          className={'saved-toast' + (toast.variant === 'error' ? ' is-error' : '')}
          role="status"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          <span className="saved-toast-icon">{toast.variant === 'error' ? <AlertTriangleIcon /> : <CheckCircle2Icon />}</span>
          <span className="saved-toast-title">{toast.title}</span>
          {toast.onUndo ? (
            <button type="button" className="saved-toast-undo" disabled={undoing} onClick={handleUndo}>
              <RotateCcwIcon />
              <span>{undoing ? 'Undoing…' : toast.undoLabel}</span>
            </button>
          ) : toast.href ? (
            <a className="saved-toast-action" href={toast.href} onClick={dismiss}>
              {toast.actionLabel}
            </a>
          ) : toast.onAction ? (
            <button type="button" className="saved-toast-action" onClick={handleAction}>
              {toast.actionLabel}
            </button>
          ) : null}
          <button type="button" className="saved-toast-close" aria-label="Dismiss" onClick={dismiss}>
            <CloseIcon />
          </button>
        </div>
      ) : null}
    </div>
  );

  if (typeof document === 'undefined' || !document.body) return null;
  return createPortal(region, document.body);
}
