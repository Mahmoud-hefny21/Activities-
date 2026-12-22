import { useLayoutEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { updateStudentNextEvent } from './student-next-event.jsx';

const logo = 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png';
const countIds = ['studentSidebarClubCount', 'studentDashboardClubCount', 'studentProfileClubCount'];
let loaded = false;
let view = { clubs: null, error: null };
const listeners = new Set();
const getView = () => view;
function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function publish(change) {
  view = { ...view, ...change };
  listeners.forEach(listener => listener());
}

export async function loadStudentClubs(force = false) {
  if (!document.getElementById('studentClubsList') || (loaded && !force)) return;
  loaded = true;
  let clubs;
  try {
    const response = await fetch('/api/student/my-clubs', { cache: 'no-store' });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || 'Your clubs could not be loaded.');
    clubs = (await response.json()).clubs || [];
  } catch (error) {
    loaded = false;
    publish({ error: error.message || 'Your clubs could not be loaded.' });
    return;
  }
  publish({ clubs, error: null });
  updateStudentNextEvent(clubs);
}

function StudentClubCard({ club }) {
  return <button type="button" className="student-club-card" data-open-club={String(club.id)} onClick={event => openClubDetail(Number(event.currentTarget.dataset.openClub))}>
    <img src={String(club.image || logo)} alt="" loading="lazy" decoding="async" />
    <span className="student-club-copy">
      <strong>{String(club.name ?? '')}</strong>
      <span>{[club.committee, club.position].filter(Boolean).join(' \u00b7 ') || 'Member'}</span>
      {club.memberType === 'senior' ? <span className="student-club-tag">Senior member</span> : null}
    </span>
    <span className="student-club-open" aria-hidden="true">{'\u203a'}</span>
  </button>;
}

const prepared = new WeakSet();
function countPortal(id, value) {
  const host = document.getElementById(id);
  if (!host) return null;
  if (!prepared.has(host)) {
    host.replaceChildren();
    prepared.add(host);
  }
  return createPortal(String(value), host, id);
}

export function StudentClubs() {
  const { clubs, error } = useSyncExternalStore(subscribe, getView, getView);
  const list = document.getElementById('studentClubsList');
  const preview = document.getElementById('studentClubsPreview');
  const previewList = document.getElementById('studentClubsPreviewList');

  useLayoutEffect(() => {
    if (clubs && preview && previewList) preview.hidden = !clubs.length;
  }, [clubs, preview, previewList]);

  const content = error ? <p className="member-assignment-empty">{String(error)}</p>
    : clubs?.length ? clubs.map((club, index) => <StudentClubCard key={index} club={club} />)
    : <p className="member-assignment-empty">You are not on any club member list yet. When a club accepts you, it will appear here. <a href="/?explore=clubs#clubGrid">Explore clubs {'\u2192'}</a></p>;

  return <>
    {list && (clubs || error) && createPortal(content, list, 'list')}
    {preview && previewList && clubs && createPortal(clubs.length ? <StudentClubCard club={clubs[0]} /> : null, previewList, 'preview')}
    {clubs && countIds.map(id => countPortal(id, clubs.length))}
  </>;
}
