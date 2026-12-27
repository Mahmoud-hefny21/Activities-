// MIU ID and age in one standard format everywhere (forms, server checks, exports).
// MIU ID: entry year / 5-digit number, e.g. "2024/06700". Age: a whole number of years, e.g. "20".
(function (root) {
  'use strict';
  const faculties = Object.freeze(
    [
      { key: 'alsun', name: 'Faculty of Al-Alsun' },
      { key: 'business', name: 'Faculty of Business Administration and International Trade' },
      { key: 'business-intelligence', name: 'Department of Business Intelligence' },
      { key: 'mass-communication', name: 'Faculty of Mass Communication' },
      { key: 'visual-communication-design', name: 'Department of Visual Communication Design' },
      { key: 'computer-science', name: 'Faculty of Computer Science' },
      { key: 'engineering', name: 'Faculty of Engineering Sciences & Arts' },
      { key: 'electronics-and-communication-engineering', name: 'Faculty of Electronics and Communication Engineering' },
      { key: 'computer-engineering', name: 'Faculty of Computer Engineering' },
      { key: 'pharmacy', name: 'Faculty of Pharmacy' },
      { key: 'dentistry', name: 'Faculty of Oral and Dental Medicine' }
    ].map(Object.freeze)
  );
  const formerFacultyNames = new Map([
    ['faculty of al-alsun (languages)', 'alsun'],
    ['al-alsun (applied linguistics)', 'alsun'],
    ['faculty of business intelligence', 'business-intelligence'],
    ['architecture', 'engineering'],
    ['faculty of engineering sciences and arts', 'engineering'],
    ['media and communication', 'mass-communication'],
    ['business administration', 'business']
  ]);
  function facultyName(value) {
    const name = String(value ?? '')
      .trim()
      .toLowerCase();
    const key = formerFacultyNames.get(name);
    return (
      faculties.find(
        faculty =>
          faculty.key === name ||
          faculty.key === key ||
          faculty.name.toLowerCase().replace(/^(faculty of|department of) /, '') === name ||
          faculty.name.toLowerCase() === name
      )?.name || ''
    );
  }

  const AGE_MIN = 16;
  const AGE_MAX = 100;
  const MIU_ID_HINT = 'Enter the MIU ID like 2024/06700 (entry year / 5-digit number).';
  const AGE_HINT = `Enter the age as a whole number from ${AGE_MIN} to ${AGE_MAX}, like 20.`;

  const validYear = year => year >= 2000 && year <= new Date().getFullYear() + 1;

  // "2024/06700", "2024-06700", "24/06700", "2406700", "202406700" -> "2024/06700".
  // Returns '' for an empty value and null when the text cannot be an MIU ID.
  function normalizeMiuId(value) {
    const text = String(value ?? '')
      .trim()
      .replace(/\s+/g, '');
    if (!text) return '';
    const match = text.match(/^(\d{4}|\d{2})[/\\\-._]?(\d{5})$/);
    if (!match) return null;
    const year = match[1].length === 2 ? 2000 + Number(match[1]) : Number(match[1]);
    return validYear(year) ? `${year}/${match[2]}` : null;
  }

  // MIU emails end with the ID: "mahmoud2406700@miuegypt.edu.eg" -> "2024/06700".
  function miuIdFromEmail(email) {
    const match = String(email || '')
      .trim()
      .toLowerCase()
      .match(/(\d{2})(\d{5})@miuegypt\.edu\.eg$/);
    if (!match) return '';
    const year = 2000 + Number(match[1]);
    return validYear(year) ? `${year}/${match[2]}` : '';
  }

  // "20", " 20 ", "20 years" -> "20". Returns '' for an empty value and null when it is not a valid age.
  function normalizeAge(value) {
    const text = String(value ?? '').trim();
    if (!text) return '';
    const match = text.match(/^(\d{1,3})(?:\.0+)?(?:\s*(?:years?(?:\s*old)?|yrs?))?$/i);
    if (!match) return null;
    const age = Number(match[1]);
    return age >= AGE_MIN && age <= AGE_MAX ? String(age) : null;
  }

  // The ID to save: the one in the MIU email always wins over the typed or stored one.
  // Without an MIU email it is normalizeMiuId(value): '' when empty, null when invalid.
  function resolveMiuId(value, email) {
    return miuIdFromEmail(email) || normalizeMiuId(value);
  }

  // For showing stored records: resolveMiuId, else the stored text unchanged (so nothing is hidden).
  function displayMiuId(value, email) {
    return resolveMiuId(value, email) || String(value ?? '').trim();
  }

  // Dentistry and pharmacy take five years, and so does engineering for who entered before 2024; the rest take four.
  const FIVE_YEARS = /engineering|pharmacy|dental/i;
  // Senior: in the last year of study, or past it and not graduated yet. The study year starts in September.
  // An unknown major counts as four years; without an MIU ID nobody is a senior.
  function isSenior({ universityId, email, major } = {}, today = new Date()) {
    const entered = Number(/^(\d{4})\/\d{5}$/.exec(displayMiuId(universityId, email))?.[1]);
    const name = facultyName(major) || String(major ?? '');
    const years = FIVE_YEARS.test(name) && !(/engineering/i.test(name) && entered >= 2024) ? 5 : 4;
    const graduationYear = today.getFullYear() + (today.getMonth() >= 8 ? 1 : 0);
    return entered + years <= graduationYear;
  }

  function displayAge(value) {
    const normalized = normalizeAge(value);
    return normalized === null ? String(value ?? '').trim() : normalized;
  }

  const api = {
    faculties,
    facultyName,
    AGE_MIN,
    AGE_MAX,
    MIU_ID_HINT,
    AGE_HINT,
    normalizeMiuId,
    miuIdFromEmail,
    resolveMiuId,
    normalizeAge,
    displayMiuId,
    isSenior,
    displayAge
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MiuStudentFields = api;
})(typeof window === 'undefined' ? globalThis : window);
