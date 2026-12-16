const state = {
  clubs: [],
  universityContent: [],
  applications: [],
  selectedClub: null,
  selectedApplication: null,
  presidentApplicationFields: [],
  interviewSections: [],
  pendingInterviewPhoto: '',
  clubAccount: null,
  myForms: [],
  editingMyForm: null,
  applicationReturnView: 'home',
  studentProfile: null,
  searchQuery: '',
  activeCategory: 'All',
};
let clubsLoaded = false;
let clubsLoadPromise = null;
let clubsLoadedAt = 0;
let publicContentRefreshStarted = false;
let universityContentRefreshId = 0;
let universityContentLoaded = false;
let universityContentLoadPromise = null;
let universityContentPrefetchScheduled = false;
const publicDataCacheKeys = {
  clubs: 'miu-public-clubs-v1',
  universityContent: 'miu-public-university-content-v1',
};

function readPublicDataCache(key) {
  try {
    const cached = JSON.parse(localStorage.getItem(key) || 'null');
    return cached && Array.isArray(cached.data) ? cached.data : null;
  } catch {
    return null;
  }
}

function writePublicDataCache(key, data) {
  try {
    const snapshot = JSON.stringify({ savedAt: Date.now(), data });
    if (snapshot.length <= 3 * 1024 * 1024) localStorage.setItem(key, snapshot);
  } catch {
    // The public pages still work when storage is disabled or full.
  }
}

function samePublicData(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

let clubGrid;

function rememberMyForm(id, token) {
  window.rememberStudentForm(id, token);
}

async function loadMyForms() {
  await window.loadStudentForms(state);
}

async function startEditingMyForm(item) {
  await window.applicationEditor.startEdit(item);
}

async function loadClubs(force = false) {
  if (!universityContentPrefetchScheduled) {
    universityContentPrefetchScheduled = true;
    void loadUniversityContentInBackground();
  }
  if (!force && clubsLoaded && Date.now() - clubsLoadedAt < 30_000) {
    renderClubGrid();
    return;
  }
  if (!clubsLoaded) {
    const cachedClubs = readPublicDataCache(publicDataCacheKeys.clubs);
    if (cachedClubs) {
      state.clubs = cachedClubs;
      clubsLoaded = true;
      renderClubGrid();
    }
  }
  if (!clubsLoadPromise) {
    clubsLoadPromise = (async () => {
      let response = await fetch('/api/clubs?media=links', { cache: 'no-cache' });
      // A busy database can answer 503 once; one quick retry avoids showing an empty club list.
      if (response.status >= 500) { await new Promise((resolve) => setTimeout(resolve, 800)); response = await fetch('/api/clubs?media=links', { cache: 'no-cache' }); }
      if (!response.ok) throw new Error('Could not load club events.');
      const records = await response.json();
      const nextClubs = Array.isArray(records) ? records : [];
      const changed = !clubsLoaded || !samePublicData(nextClubs, state.clubs);
      state.clubs = nextClubs;
      writePublicDataCache(publicDataCacheKeys.clubs, nextClubs);
      clubsLoaded = true;
      clubsLoadedAt = Date.now();
      if (changed) {
        renderClubGrid();
        renderEventsSlideshow();
        renderTodayEvents();
      }
    })();
  }
  try {
    await clubsLoadPromise;
  } finally {
    clubsLoadPromise = null;
  }
}

async function loadUniversityContentInBackground() {
  if (!publicContentRefreshStarted) {
    publicContentRefreshStarted = true;
    window.siteStartup.watch(() => Promise.allSettled([loadClubs(true), refreshUniversityContentFromDatabase()]));
  }
  if (universityContentLoaded) return;
  if (!universityContentLoaded) {
    const cachedContent = readPublicDataCache(publicDataCacheKeys.universityContent);
    if (cachedContent) {
      state.universityContent = cachedContent;
      universityContentLoaded = true;
      renderEventsSlideshow();
      renderTodayEvents();
    }
  }
  if (!universityContentLoadPromise) {
    universityContentLoadPromise = refreshUniversityContentFromDatabase()
      .then(() => { universityContentLoaded = true; })
      .catch(() => {})
      .finally(() => { universityContentLoadPromise = null; });
  }
  await universityContentLoadPromise;
}

function getClubCardImageUrl(imageUrl) {
  if (typeof imageUrl !== 'string' || !imageUrl) return imageUrl;
  try {
    let url = new URL(imageUrl, window.location.origin);
    // Old records may still point at images that used to live in the code; use their Cloudinary copy.
    const legacy = url.origin === window.location.origin && window.MIU_LEGACY_IMAGES?.[url.pathname.toLowerCase()];
    if (legacy) url = new URL(legacy);
    if (url.hostname === 'res.cloudinary.com' && /\/image\/upload\/v\d+\//.test(url.pathname)) {
      // Club cards render at 120 px; 480 px keeps a 2× source for high-density screens.
      url.pathname = url.pathname.replace('/image/upload/', '/image/upload/f_auto,q_auto,w_480,c_limit/');
      return url.href;
    }
    return legacy || imageUrl;
  } catch {
    return imageUrl;
  }
}

async function loadApplications() {
  const response = await fetch('/api/club/applications', { credentials: 'same-origin', cache: 'no-store' });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error('Your club dashboard session is not active. Choose President · MUN from My dashboards, then try again.');
    if (response.status === 403) throw new Error(result.message || 'This account does not have access to these applications.');
    if (response.status >= 500) throw new Error(result.message || 'Your login is active, but applications could not be loaded from the database. Try again shortly.');
    throw new Error(result.message || 'Applications could not be loaded. Please try again.');
  }
  state.applications = await response.json();
  window.dashboardUnread?.update('applicants', state.applications.filter((item) => item.status === 'pending').map((item) => `${item.id}:${item.updatedAt || item.status || ''}`));
  renderHeadDashboard();
}

function renderClubGrid() {
  if (!clubGrid) return;
  window.updateClubFilters?.(state, renderClubGrid);

  window.updateHomepageClubStats?.(state.clubs);
  window.updateFeaturedClubs?.(state.clubs);

  const filteredClubs = state.clubs.filter((club) => {
    const matchesCat = state.activeCategory === 'All'
      || (state.activeCategory === '__recruiting__'
        ? club.status === 'open'
        : String(club.category || '').split(',').map(part => part.trim()).includes(state.activeCategory));
    const q = state.searchQuery;
    const matchesSearch = window.MiuSearch.matchesSearch(q, club.name, club.tagline, club.category, club.committee, club.description);
    return matchesCat && matchesSearch;
  });

  window.updateClubGrid?.(filteredClubs);

  renderEventsSlideshow();
  renderTodayEvents();
}

function getAllEvents() {
  const clubEvents = (state.clubs || []).flatMap((club) =>
    (Array.isArray(club.events) ? club.events : []).map((event, eventIndex) => ({ ...event, clubId: club.id, clubName: club.name, clubImage: club.image, eventIndex }))
  );
  const universityEvents = (state.universityContent || []).filter((item) => item.type === 'event').map((event, index) => ({
    ...event, clubId: 0, clubName: event.organization?.name || 'Misr International University',
    clubImage: event.organization?.image || 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png', eventIndex: event.id, university: true,
    universityContentId: event.id
  }));
  return [...clubEvents, ...universityEvents];
}

async function refreshUniversityContentFromDatabase() {
  const refreshId = ++universityContentRefreshId;
  try {
    const response = await fetch('/api/university-content', { cache: 'no-cache' });
    if (!response.ok) throw new Error('University updates are unavailable.');
    const latest = await response.json();
    if (refreshId !== universityContentRefreshId) return;
    const nextItems = Array.isArray(latest) ? latest : [];
    if (samePublicData(nextItems, state.universityContent)) return;
    state.universityContent = nextItems;
    writePublicDataCache(publicDataCacheKeys.universityContent, nextItems);
  } catch {
    // Keep the last public snapshot visible when the database is temporarily unavailable.
    return;
  }
  renderEventsSlideshow();
  renderTodayEvents();
  window.refreshOpenCalendar?.();
}

function parseEventDate(value) {
  const text = String(value || '').trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00`) : new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function startOfLocalDay(value) {
  const day = new Date(value);
  day.setHours(0, 0, 0, 0);
  return day;
}

// layout.js (which defines window.formatSiteTime) loads after the home entry, so the first
// render formats 24-hour times itself.
function formatHomeTime(value) {
  if (!value) return '';
  const formatted = window.formatSiteTime?.(value);
  if (formatted) return formatted;
  const clock = String(value).match(/^(\d{1,2}):(\d{2})/);
  return clock ? `${Number(clock[1]) % 12 || 12}:${clock[2]} ${Number(clock[1]) < 12 ? 'AM' : 'PM'}` : String(value);
}

function renderTodayEvents() {
  window.updateTodayEvents?.();
}

// MIU events appear in "Upcoming" only with a real date from today up to one year ahead;
// undated items and far-future placeholder dates (for example 2099) stay out.
const UPCOMING_HORIZON_DAYS = 366;
function isUpcomingUniversityEvent(item, today = startOfLocalDay(new Date())) {
  if (item.contentType !== 'event' || !/^\d{4}-\d{2}-\d{2}$/.test(String(item.date || '').trim())) return false;
  const date = parseEventDate(item.date);
  const horizon = new Date(today);
  horizon.setDate(horizon.getDate() + UPCOMING_HORIZON_DAYS);
  return Boolean(date) && date >= today && date <= horizon;
}

// MIU and faculty announcements and polls also appear in "Upcoming", but only while they are new: the newest
// ones from the last 7 days, shown after the events.
const SLIDESHOW_ANNOUNCEMENT_DAYS = 7;
const SLIDESHOW_ANNOUNCEMENT_LIMIT = 6;
function recentUniversityAnnouncements(items, today = startOfLocalDay(new Date())) {
  const since = new Date(today);
  since.setDate(since.getDate() - SLIDESHOW_ANNOUNCEMENT_DAYS);
  return items.filter((item) => item.contentType !== 'event')
    .map((item) => ({ ...item, parsedDate: parseEventDate(item.publishedAt || item.createdAt) }))
    .filter((item) => item.parsedDate && item.parsedDate >= since)
    .sort((left, right) => right.parsedDate - left.parsedDate)
    .slice(0, SLIDESHOW_ANNOUNCEMENT_LIMIT);
}

// An event leaves "Upcoming" once it is over: at its end time when one is set, otherwise at the end of its day.
function eventIsOver(item, now = new Date()) {
  const day = parseEventDate(item.date);
  if (!day) return false;
  const end = new Date(day);
  const endTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(item.endTime || '')) ? item.endTime : '';
  if (endTime) end.setHours(Number(endTime.slice(0, 2)), Number(endTime.slice(3, 5)), 0, 0);
  else end.setDate(end.getDate() + 1);
  return now >= end;
}

function renderEventsSlideshow() {
  if (!document.getElementById('eventsSlideshowTrack') || !document.getElementById('eventsSlideshowDots')) return;
  const todayStart = startOfLocalDay(new Date());
  const universityItems = (state.universityContent || []).map((item) => ({
    ...item, contentType: item.type === 'event' ? 'event' : 'feed',
    clubId: 0, clubName: item.organization?.name || 'Misr International University',
    clubImage: item.organization?.image || 'https://res.cloudinary.com/dksecydgj/image/upload/v1796119905/miu-activities/static/pics/logo-svg.png', university: true,
    universityContentId: item.id, index: item.id,
    parsedDate: parseEventDate(item.date || item.createdAt) || todayStart
  }));
  const items = getAllEvents().filter((event) => !event.university)
    .map((event) => ({ ...event, contentType: 'event', index: event.eventIndex, parsedDate: parseEventDate(event.date) }))
    .filter((event) => event.parsedDate && event.parsedDate >= todayStart && !eventIsOver(event))
    .concat(universityItems.filter((item) => isUpcomingUniversityEvent(item) && !eventIsOver(item)))
    .concat(recentUniversityAnnouncements(universityItems, todayStart))
    .sort((left, right) => {
      const leftEvent = left.contentType === 'event';
      const rightEvent = right.contentType === 'event';
      if (leftEvent !== rightEvent) return leftEvent ? -1 : 1;
      const leftDay = startOfLocalDay(left.parsedDate);
      const rightDay = startOfLocalDay(right.parsedDate);
      if (leftDay.getTime() !== rightDay.getTime()) return leftEvent ? leftDay - rightDay : rightDay - leftDay;
      return leftEvent ? left.parsedDate - right.parsedDate : right.parsedDate - left.parsedDate;
    });
  window.updateEventsSlideshow?.(items, renderEventsSlideshow);
}

function escapeHtml(value) { return window.MiuUI.escapeHtml(value); }

function getClubStatusLabel(status) {
  return status === 'opening-soon' ? 'Opening Soon' : status.charAt(0).toUpperCase() + status.slice(1);
}

function getClubActionLabel(status) {
  if (status === 'opening-soon') return 'Opening Soon';
  if (status === 'full') return 'Applications Full';
  return 'Applications Closed';
}

function getClubStatusPriority(status) {
  return { open: 0, 'opening-soon': 1, full: 2, closed: 3 }[status] ?? 4;
}

function getOrderedClubs(clubs) {
  return [...clubs].sort((left, right) => {
    if (Boolean(left.pinned) !== Boolean(right.pinned)) return left.pinned ? -1 : 1;
    const statusDifference = getClubStatusPriority(left.status) - getClubStatusPriority(right.status);
    if (statusDifference) return statusDifference;
    return (Number(left.sortOrder) || Number(left.id)) - (Number(right.sortOrder) || Number(right.id));
  });
}

// The home page's remaining integrations share these synchronous startup bindings.
export function initializeHomeData() {
  const views = {
    authLoading: document.getElementById('authLoadingView'),
    home: document.getElementById('homeView'),
    signIn: document.getElementById('signInView'),
    myForms: document.getElementById('myFormsView'),
    club: document.getElementById('clubView'),
    application: document.getElementById('applicationView'),
    head: document.getElementById('headDashboardView'),
  };

  const clubDetail = document.getElementById('clubDetail');
  const applicationForm = document.getElementById('applicationForm');
  const applicationTitle = document.getElementById('applicationTitle');
  const applicationsList = document.getElementById('applicationsList');
  const clubDashboardName = document.getElementById('clubDashboardName');
  const clubDashboardLogo = document.getElementById('clubDashboardLogo');
  const applicationCommitteeInput = document.getElementById('applicationCommitteeInput');
  const presidentHeadManager = document.getElementById('presidentHeadManager');
  const presidentFormManager = document.getElementById('presidentFormManager');
  const interviewFormManager = document.getElementById('interviewFormManager');
  const presidentSidebar = document.getElementById('presidentSidebar');
  const presidentDashboardLayout = document.getElementById('presidentDashboardLayout');
  const toggleInterviewFormBtn = document.getElementById('toggleInterviewFormBtn');
  const committeeHeadList = document.getElementById('committeeHeadList');
  const committeeHeadFeedback = document.getElementById('committeeHeadFeedback');

  const statTotal = document.getElementById('statTotal');
  const statAccepted = document.getElementById('statAccepted');
  const statRejected = document.getElementById('statRejected');
  const applicationFormIntro = document.getElementById('applicationFormIntro');
  const applicationCustomFields = document.getElementById('applicationCustomFields');
  const applicationFeedback = document.getElementById('applicationFeedback');
  const applicationClubLogo = document.getElementById('applicationClubLogo');
  const applicantPhotoInput = document.getElementById('applicantPhotoInput');

  const reviewModal = document.getElementById('reviewModal');
  const modalName = document.getElementById('modalName');
  const modalEmail = document.getElementById('modalEmail');
  const modalMotivation = document.getElementById('modalMotivation');
  const modalNotes = document.getElementById('modalNotes');
  const modalRating = document.getElementById('modalRating');
  const photoName = document.getElementById('photoName');
  const modalCustomAnswers = document.getElementById('modalCustomAnswers');
  const modalApplicantPhoto = document.getElementById('modalApplicantPhoto');
  const modalApplicantAvatar = document.getElementById('modalApplicantAvatar');
  clubGrid = document.getElementById('clubGrid');
  Object.assign(window, {
    state, views, clubDetail, applicationForm,
    applicationTitle, applicationsList, clubDashboardName, clubDashboardLogo,
    applicationCommitteeInput, presidentHeadManager, presidentFormManager, interviewFormManager,
    presidentSidebar, presidentDashboardLayout, toggleInterviewFormBtn, committeeHeadList,
    committeeHeadFeedback, statTotal, statAccepted, statRejected,
    applicationFormIntro, applicationCustomFields, applicationFeedback, applicationClubLogo,
    applicantPhotoInput, reviewModal, modalName, modalEmail,
    modalMotivation, modalNotes, modalRating,
    photoName, modalCustomAnswers, modalApplicantPhoto, modalApplicantAvatar,
    rememberMyForm, loadMyForms, startEditingMyForm, loadClubs,
    loadUniversityContentInBackground, getClubCardImageUrl, loadApplications, renderClubGrid,
    getAllEvents, parseEventDate, startOfLocalDay, formatHomeTime,
    eventIsOver, escapeHtml, getClubStatusLabel, getClubActionLabel,
    getOrderedClubs,
  });
  Object.defineProperties(window, {
    clubsLoaded: { configurable: true, get: () => clubsLoaded },
    clubsLoadPromise: { configurable: true, get: () => clubsLoadPromise }
  });
}
