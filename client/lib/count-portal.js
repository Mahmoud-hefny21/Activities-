// A number drawn into the element with this id in the server's markup; the placeholder there is cleared once, before the first draw.
import { createPortal } from 'react-dom';

const prepared = new WeakSet();
export function countPortal(id, value) {
  const host = document.getElementById(id);
  if (!host || value === undefined) return null;
  if (!prepared.has(host)) {
    host.replaceChildren();
    prepared.add(host);
  }
  return createPortal(String(value), host, id);
}
