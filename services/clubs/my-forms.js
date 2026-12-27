// A student's own applications, opened with the account or with the form's code.
const studentFields = require('../../public/assets/js/student-fields');
const { personNameCase } = require('./excel-autofix');
const persistence = require('../../database');
const crypto = require('crypto');
const { getVisitorIpAddress } = require('../security/visitor-network');
const { allowAttempt } = require('../security/attempt-limit');
const { cleanText } = require('../platform/helpers');
const { Club, Application, ClubAccount, StudentAccount } = require('../../database/app-models');
const { Graduate } = require('../graduates/graduate-models');
const { syncStudentToClubs } = require('../accounts/profile-sync');
const { getStudentAccountFromRequest, requireStudentAuth } = require('../accounts/student-session');
const { getManagedCommittees, getCommitteeApplicationStatus } = require('./club-committee-list');
const { getApplicantPhoto, removeApplicantPhoto } = require('../platform/images');
const { requireLiveDatabase, toApiRecord } = require('../platform/live-database');
const { requestCookie } = require('../platform/request');
const { site } = require('../platform/site-state');

const MY_FORM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MY_FORM_CODE_PATTERN = /^[A-HJ-NP-Z2-9]{12}$/i;
const myFormAccessAttempts = new Map();

function normalizeMyFormToken(token) {
  const value = String(token || '').trim();
  return MY_FORM_CODE_PATTERN.test(value) ? value.toUpperCase() : value;
}

function hashMyFormToken(token) {
  return crypto.createHash('sha256').update(normalizeMyFormToken(token)).digest('hex');
}

function generateMyFormCode() {
  return Array.from(crypto.randomBytes(12), byte => MY_FORM_CODE_ALPHABET[byte & 31]).join('');
}

async function limitMyFormAccessAttempts(req, res, next) {
  const token = getMyFormToken(req);
  if (site.applications.some(application => canManageMyForm(application, token))) return next();
  if (requestCookie(req, 'miu_student')) {
    try {
      const studentAccount = await getStudentAccountFromRequest(req, res);
      if (studentAccount) {
        req.studentAccount = studentAccount;
        return next();
      }
    } catch {
      // Fall through to the existing code-attempt rate limit if sign-in cannot be checked.
    }
  }

  if (!allowAttempt(myFormAccessAttempts, getVisitorIpAddress(req) || 'unknown', 30, 15 * 60 * 1000)) {
    return res.status(429).json({ message: 'Too many My Forms attempts. Try again in 15 minutes.' });
  }
  next();
}

function getMyFormToken(req) {
  const authorization = req.get('authorization') || '';
  const bearer = authorization.match(/^Bearer\s+([A-HJ-NP-Z2-9]{12}|[A-Za-z0-9_-]{32,})$/i);
  const bodyToken = typeof req.body?.managementToken === 'string' ? req.body.managementToken : '';
  const token = bearer?.[1] || bodyToken;
  return MY_FORM_CODE_PATTERN.test(token) || /^[A-Za-z0-9_-]{32,}$/.test(token) ? normalizeMyFormToken(token) : '';
}

function canManageMyForm(application, token) {
  if (!application || typeof token !== 'string' || (!MY_FORM_CODE_PATTERN.test(token) && !/^[A-Za-z0-9_-]{32,}$/.test(token))) return false;
  const storedHash = application.managementTokenHash || '';
  if (!/^[a-f0-9]{64}$/.test(storedHash)) return false;
  const candidateHash = hashMyFormToken(token);
  return crypto.timingSafeEqual(Buffer.from(storedHash, 'hex'), Buffer.from(candidateHash, 'hex'));
}

function studentApplicationOwnerFilter(account) {
  return {
    $or: [
      { studentAccountId: account._id },
      {
        email: String(account.email || '')
          .trim()
          .toLowerCase()
      }
    ]
  };
}

// My Forms code access (BL-10). The code is looked up in the database together with the application id,
// so it opens only the application it was issued for (on every server instance, not only the one that
// created it). When the application belongs to a student account, the code also needs that same account
// to be signed in; applications sent without signing in are opened by their code alone.
async function findMyFormByToken(req, res, token, id = null) {
  if (!site.dbReady) return { status: 503, message: 'This form is temporarily unavailable.' };
  const application = await Application.findOne({ managementTokenHash: hashMyFormToken(token), ...(id === null ? {} : { id }) }).lean();
  if (!application || !canManageMyForm(application, token))
    return { status: 404, message: id === null ? 'That My Forms code was not found.' : 'This form could not be found.' };
  if (application.studentAccountId) {
    let student = req.studentAccount || null;
    if (!student) {
      try {
        student = await getStudentAccountFromRequest(req, res);
      } catch {
        return { status: 503, message: 'Your sign-in could not be checked. Please try again.' };
      }
    }
    if (!student || String(student._id) !== String(application.studentAccountId)) {
      return { status: 403, message: 'Sign in with the MIU account that submitted this application to open it.' };
    }
  }
  return { application };
}

// The form in the address, opened with its code or by the student who sent it; answers the request itself when there is none.
async function requireMyForm(req, res) {
  const token = getMyFormToken(req);
  const account = token ? null : req.studentAccount;
  let application;
  if (token) {
    let found;
    try {
      found = await findMyFormByToken(req, res, token, Number(req.params.id));
    } catch (error) {
      console.error('My Forms code lookup failed:', error.name);
      res.status(503).json({ message: 'This form is temporarily unavailable.' });
      return null;
    }
    if (!found.application) {
      res.status(found.status).json({ message: found.message });
      return null;
    }
    application = found.application;
  } else if (account) {
    try {
      application = await Application.findOne({ id: Number(req.params.id), ...studentApplicationOwnerFilter(account) }).lean();
    } catch (error) {
      console.error('Student form lookup failed:', error.name);
      res.status(503).json({ message: 'This form is temporarily unavailable.' });
      return null;
    }
  }
  if (!application) {
    res.status(404).json({ message: 'This form could not be found.' });
    return null;
  }
  return { token, account, application };
}

function registerMyForms(app) {
  app.get('/api/student/my-forms', requireStudentAuth, async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const records = await Application.find(studentApplicationOwnerFilter(req.studentAccount)).sort({ createdAt: -1 }).lean();
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        forms: records.map(record => {
          const application = toApiRecord(record);
          delete application.studentAccountId;
          return {
            id: record.id,
            application,
            canEdit: !record.interviewed && record.status === 'pending',
            studentOwned: true
          };
        })
      });
    } catch (error) {
      console.error('Student forms lookup failed:', error.name);
      res.status(503).json({ message: 'Your applications are temporarily unavailable.' });
    }
  });

  app.post('/api/my-forms/access', limitMyFormAccessAttempts, async (req, res) => {
    const token = getMyFormToken(req);
    if (!token) return res.status(404).json({ message: 'That My Forms code was not found.' });
    let found;
    try {
      found = await findMyFormByToken(req, res, token);
    } catch (error) {
      console.error('My Forms code lookup failed:', error.name);
      return res.status(503).json({ message: 'This form is temporarily unavailable.' });
    }
    if (!found.application) return res.status(found.status).json({ message: found.message });
    const { application } = found;
    res.json({ application: toApiRecord(application), canEdit: !application.interviewed && application.status === 'pending' });
  });

  app.get('/api/my-forms/:id', limitMyFormAccessAttempts, async (req, res) => {
    const form = await requireMyForm(req, res);
    if (!form) return;
    const { application } = form;
    res.json({ application: toApiRecord(application), canEdit: !application.interviewed && application.status === 'pending' });
  });

  app.patch('/api/my-forms/:id', limitMyFormAccessAttempts, async (req, res) => {
    const form = await requireMyForm(req, res);
    if (!form) return;
    const { token, account, application } = form;
    if (application.interviewed || application.status !== 'pending') {
      return res.status(409).json({ message: 'Interviews started, so this form cannot be edited.' });
    }

    let selectedClub;
    try {
      selectedClub = site.dbReady
        ? await Club.findOne({ id: application.clubId, archivedAt: null })
            .select('id applicationFields committeeAvailability interviewSlots')
            .lean()
        : site.clubs.find(club => club.id === application.clubId && !club.archivedAt);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      return res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
    const updates = {};
    if (account && !application.studentAccountId) updates.studentAccountId = account._id;
    const textFields = [
      ['studentName', 160],
      ['email', 254],
      ['universityId', 80],
      ['major', 120],
      ['phone', 40],
      ['motivation', 2000],
      ['notes', 2000]
    ];
    for (const [field, maxLength] of textFields) {
      if (req.body[field] !== undefined) updates[field] = cleanText(req.body[field], maxLength);
    }
    if (updates.studentName !== undefined) updates.studentName = personNameCase(updates.studentName);
    if (updates.universityId !== undefined) {
      updates.universityId = studentFields.resolveMiuId(updates.universityId, account?.email || updates.email || application.email);
      if (!updates.universityId) return res.status(400).json({ message: studentFields.MIU_ID_HINT });
    }
    // The interview time can change only to another of the club's slots with a free seat (never free text).
    if (
      req.body.interviewSlotId !== undefined &&
      selectedClub &&
      String(req.body.interviewSlotId || '') !== String(application.interviewSlotId || '')
    ) {
      try {
        const booking = await require('./interview-slots').resolveBooking({
          Application,
          club: selectedClub,
          slotId: String(req.body.interviewSlotId || ''),
          ownSlotId: application.interviewSlotId || ''
        });
        updates.slot = booking.slot;
        updates.interviewSlotId = booking.interviewSlotId;
      } catch (error) {
        if (!error.status) console.error('Interview slot check failed:', error.name);
        return res
          .status(error.status || 503)
          .json({ message: error.status ? error.message : 'Interview times could not be checked. Please try again.' });
      }
    }
    if (req.body.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email || '')) {
      return res.status(400).json({ message: 'Enter a valid university email.' });
    }
    if (account && updates.email !== undefined) {
      const email = String(account.email || '')
        .trim()
        .toLowerCase();
      if (updates.email.toLowerCase() !== email)
        return res.status(400).json({ message: 'Use the email on your signed-in student account.' });
      updates.email = email;
    }
    // A form opened with its code may get another email, but not that of a member or of someone who applied already.
    if (!account && updates.email !== undefined && updates.email.toLowerCase() !== String(application.email || '').toLowerCase()) {
      try {
        const conflict = await require('./club-membership-check').findApplicationConflict({
          Club,
          ClubAccount,
          Application,
          Graduate,
          clubId: application.clubId,
          email: updates.email.toLowerCase(),
          excludeId: application.id
        });
        if (conflict) return res.status(409).json({ message: conflict });
      } catch (error) {
        console.error('Duplicate application check failed:', error.name);
        return res.status(503).json({ message: 'We could not verify your previous applications. Please try again.' });
      }
    }
    if (req.body.committee !== undefined) {
      const committee = cleanText(req.body.committee, 100);
      if (!committee || !getManagedCommittees(application.clubId).includes(committee)) {
        return res.status(409).json({ message: 'This committee is not accepting applications anymore.' });
      }
      const committeeStatus = getCommitteeApplicationStatus(selectedClub, committee);
      if (committee !== application.committee && committeeStatus !== 'open') {
        return res
          .status(409)
          .json({
            message:
              committeeStatus === 'full'
                ? 'This committee is full and cannot be selected.'
                : 'This committee is closed and cannot be selected.'
          });
      }
      updates.committee = committee;
    }
    if (req.body.answers !== undefined) {
      try {
        const { applicationQuestions, validateAnswers } = require('./club-questions');
        const active = validateAnswers(applicationQuestions(selectedClub, updates.committee ?? application.committee), req.body.answers);
        const keys = new Set(active.map(answer => answer.key));
        updates.answers = [...active, ...(application.answers || []).filter(answer => !keys.has(answer.key))];
        updates.answerHistory = [...(application.answerHistory || []), { savedAt: new Date(), answers: application.answers || [] }];
      } catch (error) {
        return res.status(400).json({ message: error.message });
      }
    }
    if (req.body.photo !== undefined) {
      const applicantPhoto = await getApplicantPhoto(req.body);
      if (!applicantPhoto) return res.status(400).json({ message: 'Choose a valid PNG, JPG, or WebP photo up to 10 MB.' });
      updates.photo = applicantPhoto.url;
      updates.photoPublicId = applicantPhoto.publicId;
    }

    try {
      if (!requireLiveDatabase(res)) return;
      const ownerFilter = token ? { managementTokenHash: hashMyFormToken(token) } : studentApplicationOwnerFilter(account);
      const profile = {};
      if (account) {
        if (updates.studentName && updates.studentName !== application.studentName) profile.name = updates.studentName;
        for (const key of ['universityId', 'major', 'phone']) {
          if (updates[key] && updates[key] !== application[key]) profile[key] = updates[key];
        }
        if (profile.universityId) {
          profile.universityId = studentFields.miuIdFromEmail(account.email) || profile.universityId;
          updates.universityId = profile.universityId;
        }
      }
      const saveUpdates = async session => {
        const query = Application.findOneAndUpdate(
          { id: application.id, ...ownerFilter, interviewed: { $ne: true }, status: 'pending' },
          { $set: updates },
          { new: true, ...(session ? { session } : {}) }
        );
        const saved = await query.lean();
        if (saved && account && Object.keys(profile).length) {
          await require('../accounts/student-profile-sync').saveApplicationProfile(StudentAccount, account, profile, session);
        }
        return saved;
      };
      // A new interview time is booked under the club lock, so two students cannot both take its last seat.
      const newSlotId = updates.interviewSlotId;
      let updated;
      if (newSlotId) {
        updated = await require('./interview-slots').bookWithLock({
          database: persistence,
          Application,
          clubId: application.clubId,
          slotId: newSlotId,
          capacity: Number((selectedClub.interviewSlots || []).find(slot => slot?.id === newSlotId)?.capacity) || 0,
          excludeId: application.id,
          write: async (session, seatFree) => {
            if (!seatFree) throw Object.assign(new Error('This interview time is full. Choose another time.'), { status: 409 });
            return saveUpdates(session);
          }
        });
      } else if (Object.keys(profile).length) {
        const session = await persistence.startSession();
        try {
          await session.withTransaction(async () => {
            updated = await saveUpdates(session);
          });
        } finally {
          await session.endSession();
        }
      } else {
        updated = await saveUpdates(null);
      }
      if (!updated) return res.status(409).json({ message: 'Interviews started, so this form cannot be edited.' });
      if (updates.photoPublicId && updates.photoPublicId !== application.photoPublicId) {
        await removeApplicantPhoto(application.photoPublicId);
      }
      Object.assign(application, updates);
      const cached = site.applications.find(item => item.id === application.id);
      if (cached && cached !== application) Object.assign(cached, updates);
      if (account && Object.keys(profile).length) await syncStudentToClubs(account, profile);
      return res.json(toApiRecord(updated));
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.delete('/api/my-forms/:id', limitMyFormAccessAttempts, async (req, res) => {
    const form = await requireMyForm(req, res);
    if (!form) return;
    const { token, account, application } = form;
    if (application.interviewed || application.status !== 'pending') {
      return res.status(409).json({ message: 'Interviews started, so this form cannot be removed.' });
    }
    try {
      if (!requireLiveDatabase(res)) return;
      const ownerFilter = token ? { managementTokenHash: hashMyFormToken(token) } : studentApplicationOwnerFilter(account);
      const result = await Application.deleteOne({
        id: application.id,
        ...ownerFilter,
        interviewed: { $ne: true },
        status: 'pending'
      });
      if (!result.deletedCount) return res.status(409).json({ message: 'Interviews started, so this form cannot be removed.' });
      await removeApplicantPhoto(application.photoPublicId);
      const applicationIndex = site.applications.findIndex(item => item.id === application.id);
      if (applicationIndex >= 0) site.applications.splice(applicationIndex, 1);
      res.status(204).end();
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });
}

module.exports = { generateMyFormCode, hashMyFormToken, registerMyForms };
