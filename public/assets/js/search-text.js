// One search rule everywhere (browser lists and server queries).
// Case-insensitive, extra spaces ignored, every word of the query must appear somewhere in the
// record (in any order, partial words allowed), and Arabic spelling variants match each other:
// أ/إ/آ/ٱ = ا, ة = ه, ى = ي, ؤ = و, ئ = ي, diacritics and tatweel ignored, Arabic digits = 0-9.
(function (root) {
  'use strict';
  const MAX_TERMS = 12;

  function normalizeSearch(value) {
    return String(value ?? '')
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
      .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function searchTerms(query) {
    return [...new Set(normalizeSearch(query).split(' ').filter(Boolean))].slice(0, MAX_TERMS);
  }

  // matchesSearch('ahmed it', name, email, committee) -> true when every word is found.
  function matchesSearch(query, ...values) {
    const terms = Array.isArray(query) ? query : searchTerms(query);
    if (!terms.length) return true;
    const haystack = normalizeSearch(
      values
        .flat(Infinity)
        .filter(value => value !== null && value !== undefined)
        .join(' ')
    );
    return terms.every(term => haystack.includes(term));
  }

  const api = Object.freeze({ normalizeSearch, searchTerms, matchesSearch });
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MiuSearch = api;
})(typeof window !== 'undefined' ? window : null);
