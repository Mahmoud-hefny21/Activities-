// The first page of a PDF, drawn on a canvas: the site's security rules do not allow a PDF in a frame.
// children: what lies on top of the page (the template editor's two texts).
import { useEffect, useRef, useState } from 'react';

let library; // public/assets/vendor, only loaded when a certificate is on screen
const pdfjs = () =>
  (library ||= import(/* @vite-ignore */ String('/assets/vendor/pdf.min.mjs'))
    .then(module => {
      module.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdf.worker.min.mjs';
      return module;
    })
    .catch(error => {
      library = null;
      throw error;
    }));

export function download(url) {
  const link = Object.assign(document.createElement('a'), { href: url, download: '' });
  document.body.append(link);
  link.click();
  link.remove();
}

export function PdfPage({ url, label, onReady, children }) {
  const canvas = useRef(null);
  const [state, setState] = useState({ ready: false, error: '' });
  useEffect(() => {
    let stopped = false,
      task;
    setState({ ready: false, error: '' });
    (async () => {
      const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'The certificate could not be loaded.');
      const [{ getDocument }, data] = await Promise.all([pdfjs(), response.arrayBuffer()]);
      if (stopped) return;
      task = getDocument({ data, useSystemFonts: true });
      const page = await (await task.promise).getPage(1),
        full = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 1600 / Math.max(full.width, full.height) });
      if (stopped) return;
      Object.assign(canvas.current, { width: viewport.width, height: viewport.height });
      await page.render({ canvas: canvas.current, viewport }).promise;
      if (!stopped) {
        setState({ ready: true, error: '' });
        onReady?.();
      }
    })().catch(error => {
      if (!stopped) setState({ ready: false, error: error.message });
    });
    return () => {
      stopped = true;
      void task?.destroy();
    };
  }, [url]);
  return (
    <>
      {!state.ready && (
        <p className="sa-note" role={state.error ? 'alert' : 'status'}>
          {state.error || 'Loading the certificate…'}
        </p>
      )}
      <div className="certificate-page" hidden={!state.ready}>
        <canvas ref={canvas} role="img" aria-label={label} />
        {children}
      </div>
    </>
  );
}
