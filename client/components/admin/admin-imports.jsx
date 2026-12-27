// Tools of the admin dashboard that an own script draws (the two Excel imports), or that cannot merge new data.
import { useEffect, useRef, useState } from 'react';
import { request } from '../../lib/admin-api.mjs';

// Drawn again when its data changed. AdminShell asks for it only while nothing is being edited.
export function Redrawn({ Tool }) {
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound(value => value + 1);
    window.addEventListener('admin:embedded-reload', again);
    return () => window.removeEventListener('admin:embedded-reload', again);
  }, []);
  return <Tool key={round} />;
}

// Public scripts (assets/js/pages/admin-*-import.js); the member import also serves the club dashboards.
function Import({ start }) {
  const host = useRef(null);
  useEffect(() => {
    if (host.current.hasChildNodes()) return;
    window[start]({
      host: host.current,
      request,
      read: request,
      escape: window.MiuUI.escapeHtml,
      invalidate: () => window.adminDashboardData.invalidate(),
      refresh: () => {}
    });
  }, [start]);
  return <div ref={host} />;
}
export const ClubImport = () => <Import start="mountAdminExcelImport" />;
export const MemberImport = () => <Import start="mountAdminMemberImport" />;
