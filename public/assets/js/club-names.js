// Club name matching shared by the admin Excel imports (browser) and the member import (server).
// Finds the existing club a sheet's name refers to, so a spelling variant updates that club instead of
// creating a duplicate: same letters ignoring accents, spaces and symbols ("El Warsha" = "Elwarshä",
// "RAWI_راوي" = "Rawi"), a short name in brackets ("Ask for help (ASCC)" = "ASCC"), or a small spelling
// difference in a long name ("The Jewelry maker" = "The Jewellery makers"). A close match is only used
// when exactly one club is that close.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MiuClubNames = api;
})(typeof self !== 'undefined' ? self : this, () => {
  'use strict';
  const key = name =>
    String(name || '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '');
  const bracketed = name => (String(name || '').match(/\(([^)]+)\)/) || [])[1] || '';
  // Summary rows ("TOTAL", "Grand total") are not clubs.
  const isSummaryRow = name => /^(grand\s+)?totals?$/i.test(String(name || '').trim());

  function distance(a, b) {
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
      const current = [i];
      for (let j = 1; j <= b.length; j += 1)
        current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
    return previous[b.length];
  }

  function findClub(clubs, name, nameOf = club => club.name) {
    const wanted = key(name);
    if (!wanted) return null;
    const list = (clubs || []).map(club => ({ club, key: key(nameOf(club)) })).filter(item => item.key);
    const exact = list.find(item => item.key === wanted);
    if (exact) return exact.club;
    const inBrackets = key(bracketed(name));
    const bracketHit = inBrackets && list.find(item => item.key === inBrackets);
    if (bracketHit) return bracketHit.club;
    if (wanted.length < 8) return null;
    const close = list.filter(
      item => item.key.length >= 8 && distance(item.key, wanted) <= Math.floor(Math.max(item.key.length, wanted.length) * 0.2)
    );
    return close.length === 1 ? close[0].club : null;
  }

  return { key, findClub, isSummaryRow, distance };
});
