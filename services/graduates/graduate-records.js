// Reads a student as another system writes them. Names of fields differ from one system to the next, so the usual ones
// are all understood: "Email", "student_email", "UniversityEmail", "StudentCode", "AcademicStatus", "isGraduated"…
const { displayMiuId } = require('../../public/assets/js/student-fields');

const plain = name =>
  String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
const NAMES = {
  email: ['email', 'universityemail', 'studentemail', 'miuemail', 'emailaddress', 'mail', 'upn', 'userprincipalname'],
  universityId: ['universityid', 'studentid', 'studentcode', 'miuid', 'studentnumber', 'studentno', 'code'],
  status: ['status', 'academicstatus', 'studentstatus', 'enrollmentstatus', 'isgraduated', 'graduated', 'isalumni'],
  graduationDate: ['graduationdate', 'graduatedat', 'graduatedon', 'dateofgraduation']
};
// Whole words only: "Graduating" or "Not graduated" is not a graduate.
const GRADUATED = new Set(['graduated', 'graduate', 'alumni', 'alumnus', 'alumna', 'true', '1', 'yes', 'خريج', 'خريجة', 'متخرج', 'متخرجة']);

// The name of each field in this system, for the fields it has.
function fieldsOf(names) {
  return Object.fromEntries(
    Object.entries(NAMES)
      .map(([field, known]) => [field, known.map(want => names.find(name => plain(name) === want)).find(Boolean)])
      .filter(([, name]) => name)
  );
}
// graduated: true or false, or null when the record says nothing about it.
function readRecord(record) {
  if (typeof record === 'string') record = { email: record };
  const source = record && typeof record === 'object' ? record : {},
    fields = fieldsOf(Object.keys(source)),
    text = field => String(source[fields[field]] ?? '').trim();
  return {
    email: text('email').toLowerCase(),
    universityId: text('universityId'),
    graduationDate: source[fields.graduationDate] ?? null,
    graduated: fields.status ? GRADUATED.has(text('status').toLowerCase()) : null
  };
}
// The students in an answer: a list, a list inside an object ({ data: [...] }, { data: { items: [...] } }), or one student.
function listOf(body, depth = 0) {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object' || depth > 3) return null;
  const { email, universityId } = fieldsOf(Object.keys(body));
  if (email || universityId) return [body];
  for (const value of Object.values(body)) {
    const found = value && typeof value === 'object' && listOf(value, depth + 1);
    if (found) return found;
  }
  return null;
}
// Finds the person on this site: by email, or else by an MIU ID that only one person has.
function finder(people) {
  const emails = new Set(people.map(person => person.email)),
    ids = new Map();
  for (const { email, universityId } of people) {
    const id = displayMiuId(universityId, email);
    if (id) ids.set(id, ids.has(id) && ids.get(id) !== email ? '' : email);
  }
  return ({ email, universityId }) => (emails.has(email) ? email : ids.get(displayMiuId(universityId, email)) || '');
}

module.exports = { fieldsOf, readRecord, listOf, finder };
