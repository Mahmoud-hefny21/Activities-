// Requests and readable words for the admin dashboard (client/components/admin-*.jsx).
import { dateTime, shortDate, timeAgo } from './helpers.js';
import ROLE_NAMES from '../../services/staff/role-names.json' with { type: 'json' };
export async function request(url, options = {}) {
  const send = () =>
    fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers }
    });
  let response = await send();
  // A busy database can answer 503 once; reads (never writes) retry once before showing an error.
  if (response.status === 503 && (!options.method || options.method === 'GET')) {
    await new Promise(resolve => setTimeout(resolve, 900));
    response = await send();
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(
      response.status === 401 || response.status === 403
        ? 'Your admin session has expired or access is unavailable. Sign in again to continue.'
        : data.message || 'Could not load this information. Please try again.'
    );
    error.status = response.status;
    error.commitUncertain = data.commitUncertain === true;
    throw error;
  }
  return data;
}
// Saves without the site-wide "Saved" message: the dashboard says exactly what changed instead.
export const send = (method, url, body) =>
  request(url, { method, headers: { 'X-Miu-Silent': '1' }, body: body === undefined ? undefined : JSON.stringify(body) });
// One line, or { title, undoLabel, onUndo… }.
export const toast = (title, options = {}) => window.showSavedToast?.(typeof title === 'string' ? { title, ...options } : title);
export const toastError = error => toast(error?.message || 'Could not save this change.', { variant: 'error' });
// { title, message, confirm, danger } or one plain sentence. Answers true or false.
export const confirmAction = options => window.miuConfirmAction(options);
// One change for several rows, one after another. Says how it ended and returns the rows that failed.
export async function runAll(rows, work, done) {
  const failed = [];
  let reason;
  for (const row of rows) {
    try {
      await work(row);
    } catch (error) {
      failed.push(row);
      reason ||= error.message;
    }
  }
  if (!failed.length) {
    if (done) toast(done);
  } else toast(rows.length === 1 ? reason : `${rows.length - failed.length} of ${rows.length} saved. ${reason}`, { variant: 'error' });
  return failed;
}
// Works in the dashboard of another role; the administrator's own session stays open.
export async function openDashboard({ role, clubId, committee }) {
  const { redirect } = await send('POST', '/api/club-auth/switch-dashboard', { role, clubId, committee });
  const target = new URL(redirect, location.origin);
  if (target.origin !== location.origin) throw new Error('This dashboard link is not valid.');
  location.assign(target.pathname + target.search + target.hash);
}
export const matches = (query, ...values) => window.MiuSearch.matchesSearch(query, ...values);

export const count = (value, one, many = one + 's') => `${Number(value || 0).toLocaleString('en-US')} ${Number(value) === 1 ? one : many}`;
export const number = value => Number(value || 0).toLocaleString('en-US');
export const plain = value =>
  (
    window.MiuUI?.plainWords ||
    (text =>
      String(text ?? '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' '))
  )(value);
export { shortDate, dateTime, timeAgo };
// Event dates are stored as YYYY-MM-DD; read them at local noon so time zones never shift the day.
export const eventDay = value => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || '').trim());
  return match ? new Date(+match[1], +match[2] - 1, +match[3], 12) : null;
};
const isoDate = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
// Any saved value in plain words: Yes/No instead of true/false, dates instead of raw timestamps.
export const valueText = value =>
  value == null || value === ''
    ? '—'
    : typeof value === 'boolean'
      ? value
        ? 'Yes'
        : 'No'
      : typeof value === 'string' && isoDate.test(value)
        ? dateTime(value) || value
        : Array.isArray(value)
          ? value.map(valueText).join(', ')
          : typeof value === 'object'
            ? Object.entries(value)
                .map(([key, item]) => `${plain(key)}: ${valueText(item)}`)
                .join(', ')
            : String(value);
export const safeUrl = value => (/^(https?:\/\/|\/(?!\/)|data:image\/(?:png|jpeg|webp);base64,)/i.test(String(value || '')) ? value : '');
export const safeDocument = value =>
  /^(?:https:\/\/|\/(?!\/)|data:application\/(?:pdf|msword|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.(?:wordprocessingml\.document|presentationml\.presentation));base64,)/i.test(
    String(value || '')
  )
    ? value
    : '';
export const smallImage = (url, width) => (window.miuImage || String)(url, width);

export const ROLE_LABELS = { ...ROLE_NAMES, student: 'Student' };
// `names` holds the custom roles, so a record shows "Media team" and never "custom_ctekxmlepzvdhdfa".
export function roleLabel(role, names = {}) {
  const key = String(role || '');
  if (key.startsWith('admin:')) return `${ROLE_NAMES.admin} acting as ${roleLabel(key.slice(6), names)}`;
  return ROLE_LABELS[key.toLowerCase()] || names[key] || (key.startsWith('custom_') ? 'Custom role' : plain(key) || 'Staff');
}

// What an activity-log entry did, in plain words.
const sent = (changes, field) => changes.find(change => change?.field === field)?.value;
// What people do for themselves: it is in the log, but it changes nothing on the website.
const OWN = [
  [/\/login$|student-auth\/google/, () => 'Signed in'],
  [/\/logout$/, () => 'Signed out'],
  [/\/session(?:\/|$)/, () => 'Checked a sign-in'],
  [/switch-dashboard/, changes => `Opened the ${roleLabel(sent(changes, 'role'))} dashboard`],
  [/\/like$/, changes => (sent(changes, 'liked') === false ? 'Removed a like' : 'Liked a post')],
  [/\/comments(?:\/|$)/, (changes, method) => (method === 'DELETE' ? 'Removed a comment' : 'Commented on a post')],
  [/\/api\/saved/, changes => (sent(changes, 'saved') === false ? 'Removed a saved post' : 'Saved a post')],
  [/student-auth\/profile/, () => 'Edited their student profile'],
  [/attendance_scanned/, () => 'Checked in a student']
];
const EVENTS = {
  signed_in: 'Signed in',
  signed_out: 'Signed out',
  event_capacity_updated: 'Edited event capacity',
  custom_staff_role_saved: 'Saved a dashboard role',
  custom_staff_role_deleted: 'Removed a dashboard role',
  workflow_submitted: 'Sent a request for approval',
  workflow_resubmitted: 'Sent a request again',
  workflow_approve: 'Approved a request',
  workflow_reject: 'Rejected a request',
  workflow_restarted_review: 'Restarted the review of a request',
  workflow_sent_back: 'Sent a request back',
  workflow_return_asked: 'Asked to return a request',
  workflow_return_declined: 'Declined to return a request',
  graduation_undone: 'Undid a graduation',
  reviewer_availability_updated: 'Found reviewers for a request'
};
const TOPICS = [
  [/graduates\/(?:templates|images)/, 'the certificate template'],
  [/graduates\/[^/]+\/certificates/, 'a graduate certificate'],
  [/graduates/, 'a graduate student'],
  [/\/clubs\/import/, 'clubs from Excel'],
  [/committee-availability/, 'committee registration'],
  [/published-content/, 'published club content'],
  [/custom-roles/, 'a dashboard role'],
  [/staff-accounts/, 'a staff account'],
  [/club-heads|club\/heads/, 'a committee head'],
  [/club\/committees/, 'a club committee'],
  [/supervisors/, 'a Faculty Advisor'],
  [/workflows\/messages/, 'a workflow message'],
  [/workflows/, 'an approval workflow'],
  [/application-form/, 'application questions'],
  [/interview-slots/, 'interview times'],
  [/applications/, 'an application'],
  [/homepage/, 'the home page text'],
  [/club\/status/, 'club registration'],
  [/university-content|miu-events/, 'an MIU event or announcement'],
  [/club\/content|content-requests|committee\/requests/, 'a club content request'],
  [/speaker/, 'a speaker request'],
  [/members/, 'club members'],
  [/attendance/, 'event attendance'],
  [/account-photo/, 'an account photo'],
  [/admin\/setup/, 'an account password'],
  [/post-event-reports|event-reports/, 'an event report'],
  [/chats/, 'a message'],
  [/feedback/, 'student feedback'],
  [/year-plan/, 'a year plan'],
  [/uploads/, 'a file'],
  [/notifications/, 'notification settings']
];
export function actionName(action, changes = []) {
  const [, method = '', address] = /^(GET|POST|PUT|PATCH|DELETE)\s+(.+)$/.exec(String(action || '')) || [],
    route = (address || String(action || '')).toLowerCase();
  const own = OWN.find(([pattern]) => pattern.test(route));
  if (own) return own[1](changes, method);
  if (EVENTS[route]) return EVENTS[route];
  if (!method)
    return route.startsWith('workflow_')
      ? `Request: ${plain(route.slice(9)).toLowerCase()}`
      : plain(action).replace(/^./, letter => letter.toUpperCase()) || 'Earlier change';
  if (/\/clubs(?:\/|$)/.test(route) && !/import|committee-availability|attendance/.test(route)) {
    if (/\/archive(?:\/|$)/.test(route)) return 'Archived a club';
    if (/\/restore(?:\/|$)/.test(route)) return 'Restored a club';
    if (/\/order(?:\/|$)/.test(route)) return 'Changed club display order';
    return method === 'POST' ? 'Added a club' : 'Edited club information';
  }
  if (/\/members\/import/.test(route)) return 'Imported club members';
  if (/\/applications$/.test(route) && method === 'POST') return 'Sent an application';
  if (/\/applications\/[^/]+\/status/.test(route)) return 'Decided an application';
  if (/security\/audit/.test(route)) return 'Cleared the activity log';
  const subject = TOPICS.find(([pattern]) => pattern.test(route))?.[1];
  if (/\/clubs\/import/.test(route)) return /undo/.test(route) ? 'Undid a club import' : 'Imported clubs from Excel';
  if (!subject) {
    const fields = changes
      .filter(change => change?.field !== 'expectedTitle')
      .slice(0, 3)
      .map(change => plain(change.field).toLowerCase())
      .filter(Boolean)
      .join(', ');
    return fields ? `Updated ${fields}` : 'Earlier change (details unavailable)';
  }
  if (method === 'DELETE') return `Removed ${subject}`;
  return /\/(?:club-heads|club\/heads|club\/committees|university-content|custom-roles|graduates|graduates\/[^/]+\/certificates)$/.test(
    route
  ) && method === 'POST'
    ? `Added ${subject}`
    : `Edited ${subject}`;
}
// A student who edits their profile or comments did change something; signing in or a like did not.
export const isChange = entry => {
  const action = String(entry.action || '').toLowerCase();
  return /student-auth\/profile|\/comments(?:\/[^/]+)?$/.test(action) || !OWN.some(([pattern]) => pattern.test(action));
};
const HOW = { added: 'Added ', removed: 'Removed ' };
// An audit row with its details read once.
export function readLog(entry) {
  let details = {};
  try {
    details = JSON.parse(entry.details || '{}') || {};
  } catch {
    /* Older rows hold plain text. */
  }
  const changes = Array.isArray(details.changes) ? details.changes : null;
  const failed = details.outcome && details.outcome !== 'success';
  // A service's own row ("workflow_approve") is written together with the change, so it was saved.
  const service = !/^(?:GET|POST|PUT|PATCH|DELETE)\s/.test(entry.action || '');
  const title = actionName(details.own?.action || entry.action, changes || []);
  return {
    ...entry,
    changes,
    failed,
    edits: details.edits,
    more: details.more,
    own: details.own?.id,
    title: HOW[details.edits?.[0]?.how] ? title.replace(/^Edited /, HOW[details.edits[0].how]) : title,
    result: !details.outcome
      ? service
        ? 'Saved'
        : 'Not recorded'
      : !failed
        ? 'Saved'
        : details.status === 403
          ? 'Not saved: no permission'
          : details.status === 401
            ? 'Not saved: signed out'
            : details.status >= 500
              ? 'Not saved: server error'
              : 'Not saved: rejected'
  };
}

export const isSign = entry => /^signed_/.test(entry.action);
// The rows of the log: edits, and coming in and going out; and an action that wrote two rows is shown once.
export function readChanges(logs) {
  const rows = logs.filter(isChange).map(readLog),
    twice = new Set(rows.map(row => row.own).filter(Boolean));
  return rows.filter(
    row => !twice.has(row.id) && !(row.edits && !row.edits.length && !row.own && !/security\/audit|^signed_/.test(row.action))
  );
}

// The home page shows open clubs first (pinned ones on top), then opening soon, full and closed.
const RANK = { open: 0, 'opening-soon': 1, full: 2, closed: 3 };
export const isPinned = club => club.status === 'open' && club.pinned === true;
export const orderGroup = club => (RANK[club.status] ?? 3) * 2 + (isPinned(club) ? 0 : 1);
export const homeOrder = clubs => [...clubs].sort((a, b) => orderGroup(a) - orderGroup(b) || (a.sortOrder ?? a.id) - (b.sortOrder ?? b.id));
// Saving a club replaces all its details, so the latest ones are read first and only the change is new.
export async function saveClub(id, change) {
  const { image, imagePublicId, imageUrl, applicants, members, seats, ...latest } = await request(
    `/api/admin/dashboard-clubs/${encodeURIComponent(id)}`
  );
  return send('PATCH', `/api/admin/clubs/${encodeURIComponent(id)}`, { ...latest, ...change });
}
// Opening registration tells every student and staff member and starts a new round of applications.
export async function mayOpen(clubs) {
  if (!clubs.length) return true;
  return confirmAction({
    title: clubs.length === 1 ? `Open registration for ${clubs[0].name}?` : `Open registration for ${clubs.length} clubs?`,
    message: 'Every student and staff member gets a notification, and a new round of applications starts.',
    list: clubs.length > 1 ? clubs.map(club => club.name) : undefined,
    confirm: 'Open registration'
  });
}

// What a club still misses: the overview counts it and the club list filters by it.
export const CLUB_GAPS = { president: 'No President', advisor: 'No Faculty Advisor', members: 'No members', logo: 'No logo' };
export function clubGaps(accounts = []) {
  const clubsWith = role =>
    new Set(
      accounts
        .flatMap(account =>
          (account.assignments || []).filter(item => item.role === role).flatMap(item => [item.clubId, ...(item.assignedClubIds || [])])
        )
        .map(Number)
    );
  const presidents = clubsWith('president'),
    advisors = clubsWith('supervisor');
  return {
    president: club => !presidents.has(Number(club.id)),
    advisor: club => !advisors.has(Number(club.id)),
    members: club => !Number(club.members),
    logo: club => !club.image
  };
}
// Who leads each club: { clubId: { president: [emails], vice_president: [emails], supervisor: [emails] } }.
// A President, Vice President or committee head is a student with a role in a club, not staff.
export const isClubRole = role => ['president', 'vice_president', 'head'].includes(role);
export const isStaff = account => (account.assignments || []).some(item => !isClubRole(item.role));
// Club leaders are the President and the Vice President; heads have their own list, Committee heads.
export const isLeaderRole = role => ['president', 'vice_president'].includes(role);
export const isLeader = account => (account.assignments || []).some(item => isLeaderRole(item.role));
export function clubLeaders(accounts = []) {
  const leaders = {};
  for (const account of accounts)
    for (const item of account.assignments || []) {
      if (!['president', 'vice_president', 'supervisor'].includes(item.role)) continue;
      for (const id of new Set([item.clubId, ...(item.assignedClubIds || [])].map(Number).filter(Boolean)))
        ((leaders[id] ||= {})[item.role] ||= []).push(account.email);
    }
  return leaders;
}
// "alaa.hamdy@…" reads as Alaa Hamdy; student emails end with an ID and stay as they are.
export const mailName = email => {
  const name = String(email || '').split('@')[0];
  return /^[a-z]+([._-][a-z]+)+$/i.test(name)
    ? name
        .split(/[._-]/)
        .map(part => part[0].toUpperCase() + part.slice(1))
        .join(' ')
    : name;
};
// Staff lists hold emails only; the club rosters know most people's names.
export const peopleNames = (directory = []) =>
  new Map(
    directory.flatMap(club =>
      (club.members || []).filter(member => member.email).map(member => [member.email.toLowerCase(), member.name || member.studentName])
    )
  );
