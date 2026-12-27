// Club committees from the members sheet: one name per committee in each club, so every member's badge
// ("PR · Member", "Media · Co-Head of Media") reads the same. Used by the members Excel import (excel-autofix).
// - Spellings of one committee are merged: "Pr", "PR member", "Member of PR Committee", "Public Relations" -> PR.
// - Board members with no committee get one from their board position ("Head of PR" -> PR); top officers -> Board.
// - Positions keep their words; only "co head" spellings become "Co-Head".
const { distance } = require('../../public/assets/js/club-names');

// Known committee names: key -> how it is written on the site.
const LABELS = new Map([
  ['pr', 'PR'],
  ['hr', 'HR'],
  ['it', 'IT'],
  ['oc', 'OC'],
  ['ac', 'AC'],
  ['dvp', 'DVP'],
  ['r&d', 'R&D'],
  ['c&d', 'C&D'],
  ['event planning', 'Event Planning'],
  ['operations', 'Operations'],
  ['ushering', 'Ushering'],
  ['coordination', 'Coordination'],
  ['workshop', 'Workshop'],
  ['vocalist', 'Vocalist'],
  ['media', 'Media'],
  ['board', 'Board'],
  ['general', 'General']
]);
// Words that say "this is a committee" rather than naming one.
const FILLER = /\b(members? of|committees?|committe|commitee|comittee|coumtiee|department|dept|team|members?|in the|the|of)\b/g;
// Spellings of the same committee (checked on each part of a compound name such as "PR & EP").
const SYNONYMS = [
  [/^(public relations?|pr)$/, 'pr'],
  [/^(human resources?|hr)$/, 'hr'],
  [/^(information technology|it)$/, 'it'],
  [/^(events? planning|event planner|ev|ep|events? planing)$/, 'event planning'],
  [/^(operations?|op)$/, 'operations'],
  [/^(ush?err?(ing)?|ashering|usher)$/, 'ushering'],
  [/^(co ?ordinations?)$/, 'coordination'],
  [/^(work ?shops?)$/, 'workshop'],
  [/^(vocalists?|vocalise)$/, 'vocalist'],
  [/^(research (and|&) development|r ?& ?d|r and d)$/, 'r&d'],
  [/^(c ?& ?d|c and d|cnd|c,? ?d|cd|candd|coordination (and|&) decoration)$/, 'c&d'],
  [/^(organizing|organising)$/, 'oc']
];
const TOP_OFFICER = /\b(president|vice[\s-]*president|secretary|treasurer|director general|secretariat)\b/i;
const UNCLEAR = /^(undeclared|none|n\/?a|-+|\.+)\b/i;

function partKey(part) {
  const value = part.trim();
  for (const [pattern, key] of SYNONYMS) if (pattern.test(value)) return key;
  return value;
}

// "PR (Public Relations) committee" -> "pr"; "Marketing & Media" and "Media and Marketing" -> one key.
function committeeKey(raw) {
  let value = String(raw || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/\([^)]*\)/g, ' ');
  if (!value.trim() || UNCLEAR.test(value.trim())) return '';
  if (TOP_OFFICER.test(value)) return 'board';
  // c&d style names keep their ampersand; other separators split a compound committee.
  value = value
    .replace(/\bcoordination\s*(&|and)\s*decoration\b/g, 'c&d')
    .replace(/\bresearch\s*(&|and)\s*development\b/g, 'r&d')
    .replace(/\bc\s*(&|and|,)\s*d\b/g, 'c&d')
    .replace(/\br\s*(&|and)\s*d\b/g, 'r&d')
    .replace(FILLER, ' ')
    .replace(/[^a-z0-9&/,+\s]/g, ' ');
  const parts = value
    .split(/\s*(?:\/|,|\+|&(?!d\b)|\band\b)\s*/)
    .map(part => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .map(partKey);
  if (!parts.length) return '';
  return [...new Set(parts)].sort().join(' & ');
}

// A committee from a board position: "Co-Head of Media" -> "media", "Head of PR & EP" -> "ep & pr".
function committeeFromPosition(position) {
  const value = String(position || '');
  if (!value.trim()) return '';
  if (TOP_OFFICER.test(value)) return 'board';
  return committeeKey(
    value.toLowerCase().replace(/\b(co[\s-]*head|co|head|of|director|instructor|moderator|team leader|leader|assistant|associate)\b/g, ' ')
  );
}

const titleCase = value => value.replace(/\b([a-z])([a-z]*)/g, (m, first, rest) => first.toUpperCase() + rest);
// Positions: one spelling of Co-Head, committee short names in capitals (PR, HR…), "Head of" not "Head Of".
const tidyPosition = value =>
  String(value || '')
    .replace(/\bco[\s-]*head\b/gi, 'Co-Head')
    .replace(/\b(pr|hr|it|oc|ac|dvp|cnd|bd|ep|r&d|c&d)\b/gi, match => match.toUpperCase())
    .replace(/\bOf\b/g, 'of')
    .replace(/^[a-z]/, letter => letter.toUpperCase())
    .replace(/\s+/g, ' ')
    .trim();

// rows: [{ rowNumber, clubName, committee, boardPosition, role }]. Returns changes in the autofix format.
function normalizeCommittees(rows, labels = { committee: 'Member Committee', boardPosition: 'Board Position' }) {
  const changes = [];
  const byClub = new Map();
  for (const row of rows) {
    const club = String(row.clubName || '').toLowerCase();
    if (!byClub.has(club)) byClub.set(club, []);
    byClub.get(club).push(row);
  }
  for (const clubRows of byClub.values()) {
    // Each club's committees: key -> how members wrote it (most common spelling wins when no known label).
    const spellings = new Map();
    for (const row of clubRows) {
      const key = committeeKey(row.committee);
      if (!key) continue;
      if (!spellings.has(key)) spellings.set(key, new Map());
      const written = String(row.committee)
        .replace(/\([^)]*\)/g, ' ')
        .replace(FILLER, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      spellings.get(key).set(written, (spellings.get(key).get(written) || 0) + 1);
    }
    // A typo ("evwnt planning") joins the club's more common committee when exactly one is that close.
    const count = key => [...spellings.get(key).values()].reduce((sum, n) => sum + n, 0);
    const keys = [...spellings.keys()].sort((a, b) => count(b) - count(a));
    const merged = new Map(keys.map(key => [key, key]));
    for (const key of keys) {
      if (LABELS.has(key) || key.length < 6) continue;
      const close = keys.filter(other => other !== key && count(other) > count(key) && other.length >= 6 && distance(other, key) <= 2);
      if (close.length === 1) merged.set(key, close[0]);
    }
    const label = key => {
      const target = merged.get(key) || key;
      if (LABELS.has(target)) return LABELS.get(target);
      if (target.includes(' & '))
        return target
          .split(' & ')
          .map(part => LABELS.get(part) || titleCase(part))
          .join(' & ');
      const best = [...(spellings.get(target) || new Map()).entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || target;
      return best === best.toLowerCase() || (best === best.toUpperCase() && best.length > 3) ? titleCase(best.toLowerCase()) : best;
    };
    for (const row of clubRows) {
      const position = tidyPosition(row.boardPosition);
      if (position !== String(row.boardPosition || '').trim() && row.boardPosition) {
        changes.push({
          rowNumber: row.rowNumber,
          column: labels.boardPosition,
          before: String(row.boardPosition),
          after: position,
          why: 'Same spelling for Co-Head'
        });
        row.boardPosition = position;
      }
      const before = String(row.committee || '');
      let key = committeeKey(before),
        why = 'Same committee name across the club';
      // Board: President, Vice President and Secretariat sit on the Board; a head's position names their
      // committee when the club has that committee (or the committee column is empty).
      const fromPosition = committeeFromPosition(row.boardPosition);
      const known = candidate => spellings.has(candidate) || LABELS.has(candidate);
      if (fromPosition === 'board') {
        if (key !== 'board') why = 'President and Vice President are on the Board';
        key = 'board';
      } else if (fromPosition && fromPosition !== key && (!key || known(fromPosition))) {
        key = fromPosition;
        why = 'Committee taken from the board position';
      }
      // "Undeclared…" or just the word "Committee" names no committee: General, the site's default.
      const namesNothing =
        before.trim() &&
        (UNCLEAR.test(before.trim()) ||
          !before
            .toLowerCase()
            .replace(FILLER, ' ')
            .replace(/[^a-z0-9]/g, ''));
      const after = key ? label(key) : namesNothing ? 'General' : before.trim();
      if (!after && !before) continue;
      if (after !== before.trim()) {
        changes.push({
          rowNumber: row.rowNumber,
          column: labels.committee,
          before,
          after,
          why: !key && after === 'General' ? 'No committee given' : why
        });
        row.committee = after;
      }
    }
  }
  return changes;
}

module.exports = { normalizeCommittees, committeeKey, committeeFromPosition };
