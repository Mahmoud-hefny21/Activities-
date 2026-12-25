// A graduate cannot come back into a club: no application, membership or club role. Every place that gives one asks
// here first. Staff roles outside the clubs are not affected, and the Admin, PR and Dean can undo a graduation.
const norm = value => String(value || '').trim().toLowerCase();

async function graduatedAmong(Graduate, emails, session) {
  const list = [...new Set(emails.map(norm).filter(Boolean))];
  if (!list.length) return new Set();
  const query = Graduate.find({ email: { $in: list } }).select('email undoneAt');
  if (session) query.session(session);
  return new Set((await query.lean()).filter(graduate => !graduate.undoneAt).map(graduate => graduate.email));
}

const graduateMessage = email => `${email} is marked as graduated, so they cannot be in a club or have a club role. The Admin, Public Relations or Dean of Student Life can undo the graduation in Graduate Students.`;

async function refuseGraduates(Graduate, emails, session) {
  const [email] = await graduatedAmong(Graduate, emails, session);
  if (email) throw Object.assign(new Error(graduateMessage(email)), { status: 409 });
}

module.exports = { graduatedAmong, graduateMessage, refuseGraduates };
