// The Faculty Advisor's "Club members" panel: the president's members list with fewer permissions
// (services/staff/supervisor-dashboard.js decides them). It follows the club by itself while it is open.
import { useEffect } from 'react';
import { MemberListTools } from '../club-dashboard/member-roster.jsx';
import { connectMemberList, drawMembers } from '../club-dashboard/member-list.jsx';
import { el } from '../../lib/helpers.js';

export function ClubMembers({ clubId, api }) {
  useEffect(() => {
    const base = `/api/supervisor/clubs/${encodeURIComponent(clubId)}`,
      stop = new AbortController(),
      { signal } = stop;
    let shown = '';
    connectMemberList(`${base}/members.xlsx`, signal);
    async function load() {
      try {
        const { members } = await api(`${base}/members`);
        if (signal.aborted) return;
        el('memberRosterCount').textContent = `${members.length} member${members.length === 1 ? '' : 's'}`;
        const now = JSON.stringify(members);
        if (now === shown) return;
        shown = now;
        drawMembers(members, [], {
          base,
          advisor: true,
          notice: members.length ? '' : 'No members yet.',
          reload: load,
          reloadAfterRemoval: load
        });
      } catch (error) {
        if (!signal.aborted && !shown) el('memberRosterCount').textContent = error.message;
      }
    }
    const follow = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const timer = setInterval(follow, 30_000);
    document.addEventListener('visibilitychange', follow, { signal });
    window.addEventListener('dashboard:refresh', follow, { signal });
    void load();
    return () => {
      clearInterval(timer);
      stop.abort();
    };
  }, [clubId]);
  return (
    <section className="club-members-panel">
      <div className="member-dialog-toolbar">
        <h2>Club members</h2>
        <span id="memberRosterCount" role="status">
          Loading members…
        </span>
        <button id="downloadMembersExcelBtn" className="secondary-btn" type="button">
          Download Excel
        </button>
      </div>
      <MemberListTools activity />
    </section>
  );
}
