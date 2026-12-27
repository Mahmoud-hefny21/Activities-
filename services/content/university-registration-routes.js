// Registering for an MIU event.
const persistence = require('../../database');
const { Club, Application, UniversityContent, EventRegistration } = require('../../database/app-models');
const { hydrateStudentProfile } = require('../accounts/profile-sync');
const { requireStudentAuth, getStudentAccountFromRequest } = require('../accounts/student-session');
const { requireLiveDatabase } = require('../platform/live-database');
const { isSameOriginRequest } = require('../platform/request');

// All MIU event registrations require a signed-in student identity so name, email and ID
// come directly from the student's verified profile without manual form entry.
async function requireMiuMemberRegistrationAuth(req, res, next) {
  const eventId = Number(req.params.id);
  if (!Number.isSafeInteger(eventId) || eventId < 1) return next();
  try {
    if (!requireLiveDatabase(res)) return;
    return requireStudentAuth(req, res, next);
  } catch {
    res.status(503).json({ message: 'This event registration is temporarily unavailable.' });
  }
}
async function handleUniversityEventRegistration(req, res) {
  if (!requireLiveDatabase(res)) return;
  try {
    if (!req.studentAccount) req.studentAccount = await getStudentAccountFromRequest(req, res);
  } catch {
    return res.status(503).json({ message: 'Registration identity could not be confirmed. Please retry.' });
  }
  return require('./university-event-registration').handleUniversityRegistration(req, res, {
    Club,
    UniversityContent,
    Application,
    EventRegistration,
    database: persistence,
    sameOrigin: isSameOriginRequest,
    hydrateStudent: hydrateStudentProfile
  });
}

function registerUniversityRegistrations(app) {
  app.get(
    '/api/university-content/:id/registrations',
    require('../accounts/signed-out-status').allowSignedOutStatus(requireMiuMemberRegistrationAuth),
    handleUniversityEventRegistration
  );

  app.post('/api/university-content/:id/registrations', requireMiuMemberRegistrationAuth, handleUniversityEventRegistration);

  app.delete('/api/university-content/:id/registrations', requireStudentAuth, handleUniversityEventRegistration);
}

module.exports = { registerUniversityRegistrations };
