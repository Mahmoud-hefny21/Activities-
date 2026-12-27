// Applying to a club, and the club's answer.
const studentFields = require('../../public/assets/js/student-fields');
const { personNameCase } = require('./excel-autofix');
const persistence = require('../../database');
const { cleanText } = require('../platform/helpers');
const { Club, Application, ClubAccount, StudentAccount } = require('../../database/app-models');
const headPermissions = require('./head-permissions');
const { sameCommittee } = require('./committee-match');
const { Graduate } = require('../graduates/graduate-models');
const { refuseGraduates } = require('../graduates/graduate-check');
const { requireAdmin } = require('../accounts/admin-guards');
const { requireClubAuth } = require('../accounts/club-session');
const { syncStudentToClubs } = require('../accounts/profile-sync');
const { requireStudentAuth, getStudentAccountFromRequest } = require('../accounts/student-session');
const { accountCanReviewApplication, reviewableApplicationFilter } = require('./club-access');
const { refreshClubCommittees, getManagedCommittees, getCommitteeApplicationStatus } = require('./club-committee-list');
const { buildClubMemberListing } = require('./club-member-list');
const { getInterviewFormScope, getInterviewFormSections } = require('./interview-forms');
const { generateMyFormCode, hashMyFormToken } = require('./my-forms');
const { getApplicantPhoto, removeApplicantPhoto } = require('../platform/images');
const { requireLiveDatabase, toApiRecord } = require('../platform/live-database');
const { dispatchAcceptedApplicationPush } = require('../platform/notifications');
const { site } = require('../platform/site-state');

async function findStudentClubMemberships(account) {
  const email = String(account.email || '')
    .trim()
    .toLowerCase();
  if (!email) return [];
  const [clubs, accepted] = await Promise.all([
    Club.find({ archivedAt: null }).select('id name image category memberRoster').lean(),
    Application.find({ email, status: 'accepted' })
      .select('id clubId studentName email universityId major committee memberPosition updatedAt')
      .lean()
  ]);
  return clubs.flatMap(club => {
    const member = buildClubMemberListing(
      club,
      accepted.filter(item => Number(item.clubId) === club.id)
    ).members.find(
      entry =>
        String(entry.email || '')
          .trim()
          .toLowerCase() === email
    );
    return member ? [{ club, member }] : [];
  });
}

// The application as saved in the database (it may have been sent to another server instance), also refreshed in memory.
async function findReviewedApplication(id, res) {
  if (!requireLiveDatabase(res)) return null;
  let record;
  try {
    record = await Application.findOne({ id }).lean();
  } catch (error) {
    console.error('Application lookup failed:', error.name);
    res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    return null;
  }
  record = record && toApiRecord(record);
  const index = site.applications.findIndex(item => item.id === id);
  if (!record) {
    if (index >= 0) site.applications.splice(index, 1);
    return null;
  }
  if (index < 0) {
    site.applications.push(record);
    return record;
  }
  return Object.assign(site.applications[index], record);
}

function registerApplications(app) {
  app.get('/api/club/applications', requireClubAuth, async (req, res) => {
    const clubId = req.clubAccount.clubId;
    try {
      if (!requireLiveDatabase(res)) return;
      const allClubRecords = (await Application.find({ clubId }).sort({ id: 1 }).lean()).map(toApiRecord);
      const records = headPermissions.ownCommitteeOnly(req.clubAccount, 'recruitment')
        ? allClubRecords.filter(record => sameCommittee(record.committee, req.clubAccount.committee))
        : allClubRecords;
      res.json(records);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.get('/api/club/:id/applications', requireClubAuth, async (req, res) => {
    const clubId = Number(req.params.id);
    if (clubId !== req.clubAccount.clubId) return res.status(403).json({ message: 'This club account cannot access another club.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const allClubRecords = (await Application.find({ clubId }).sort({ id: 1 }).lean()).map(toApiRecord);
      const filtered = headPermissions.ownCommitteeOnly(req.clubAccount, 'recruitment')
        ? allClubRecords.filter(record => sameCommittee(record.committee, req.clubAccount.committee))
        : allClubRecords;
      res.json(filtered);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.get('/api/applications', requireAdmin, async (req, res) => {
    try {
      if (!requireLiveDatabase(res)) return;
      const records = (await Application.find().sort({ id: 1 }).lean()).map(toApiRecord);
      res.json(records);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  // Asked by the application form before it opens: is the signed-in student already in this club?
  app.get('/api/student/club-membership/:clubId', requireStudentAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const clubId = Number(req.params.clubId);
    if (!Number.isSafeInteger(clubId) || clubId <= 0) return res.status(400).json({ message: 'Choose a club.' });
    try {
      if (!requireLiveDatabase(res)) return;
      const clubMembership = require('./club-membership-check');
      const reason = await clubMembership.findClubMembership({
        Club,
        ClubAccount,
        Application,
        Graduate,
        clubId,
        emails: [req.studentAccount.email]
      });
      res.json(reason ? { member: true, reason, message: clubMembership.MESSAGES[reason] } : { member: false });
    } catch (error) {
      console.error('Club membership check failed:', error.name);
      res.status(503).json({ message: 'We could not check your clubs. Please try again.' });
    }
  });

  app.post('/api/applications', async (req, res) => {
    const payload = req.body;
    const clubId = Number(payload.clubId);
    const applicantUniversityId = studentFields.resolveMiuId(payload.universityId, cleanText(payload.email, 254));
    if (!applicantUniversityId) return res.status(400).json({ message: studentFields.MIU_ID_HINT });
    payload.universityId = applicantUniversityId;
    let selectedClub;
    try {
      if (!requireLiveDatabase(res)) return;
      selectedClub = await Club.findOne({ id: clubId, archivedAt: null }).lean();
      if (selectedClub) await refreshClubCommittees(clubId);
    } catch (error) {
      console.error('Database operation failed:', error.name);
      return res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }

    if (!selectedClub) {
      return res.status(404).json({ message: 'Club not found or no longer accepting applications.' });
    }
    if (selectedClub.status !== 'open') {
      return res.status(409).json({ message: 'Applications are not open for this club.' });
    }
    const committee = cleanText(payload.committee, 100);
    if (!committee || !getManagedCommittees(clubId).includes(committee)) {
      return res.status(409).json({ message: 'This committee is not accepting applications yet.' });
    }
    const committeeStatus = getCommitteeApplicationStatus(selectedClub, committee);
    if (committeeStatus !== 'open') {
      return res
        .status(409)
        .json({
          message:
            committeeStatus === 'full'
              ? 'This committee is full and is not accepting applications.'
              : 'This committee is closed and is not accepting applications.'
        });
    }

    const applicantEmail = cleanText(payload.email, 254).toLowerCase();
    let signedInStudent = null;
    try {
      signedInStudent = await getStudentAccountFromRequest(req, res);
      if (
        signedInStudent &&
        applicantEmail !==
          String(signedInStudent.email || '')
            .trim()
            .toLowerCase()
      ) {
        return res.status(400).json({ message: 'Use the email on your signed-in student account.' });
      }
      const conflict = await require('./club-membership-check').findApplicationConflict({
        Club,
        ClubAccount,
        Application,
        Graduate,
        clubId,
        club: selectedClub,
        email: applicantEmail,
        student: signedInStudent
      });
      if (conflict) return res.status(409).json({ message: conflict });
    } catch (error) {
      console.error('Duplicate application check failed:', error.name);
      return res.status(503).json({ message: 'We could not verify your previous applications. Please try again.' });
    }

    const applicantPhoto = await getApplicantPhoto(payload);
    if (!applicantPhoto) {
      const photoNeedsRefresh = Boolean(payload.photoPublicId) && !(payload.photoUploadSignature && payload.photoVersion);
      return res
        .status(400)
        .json({
          message: photoNeedsRefresh
            ? 'This form page is out of date. Refresh the page, reopen the application, choose the photo again, and submit.'
            : 'A PNG, JPG, or WebP applicant photo is required.'
        });
    }

    let answers;
    try {
      const { applicationQuestions, validateAnswers } = require('./club-questions');
      answers = validateAnswers(applicationQuestions(selectedClub, committee), payload.answers ?? []);
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }

    // Interview time: only one of the club's own slots, checked for seats and date (services/clubs/interview-slots.js).
    const interviewSlots = require('./interview-slots');
    let booking;
    try {
      booking = await interviewSlots.resolveBooking({
        Application,
        club: selectedClub,
        slotId: typeof payload.interviewSlotId === 'string' ? payload.interviewSlotId : ''
      });
    } catch (error) {
      if (!error.status) console.error('Interview slot check failed:', error.name);
      return res
        .status(error.status || 503)
        .json({ message: error.status ? error.message : 'Interview times could not be checked. Please try again.' });
    }

    const newApplication = {
      id: Date.now(),
      studentName: personNameCase(cleanText(payload.studentName, 160)),
      email: applicantEmail,
      universityId: payload.universityId,
      major: cleanText(payload.major, 120),
      phone: cleanText(payload.phone, 40),
      slot: booking.slot,
      interviewSlotId: booking.interviewSlotId,
      clubId,
      committee,
      motivation: cleanText(payload.motivation, 2000),
      notes: cleanText(payload.notes, 2000),
      rating: 0, // only a reviewer rates
      interviewed: false,
      status: 'pending',
      photo: applicantPhoto.url,
      photoPublicId: applicantPhoto.publicId,
      answers
    };

    const managementToken = generateMyFormCode();
    newApplication.managementTokenHash = hashMyFormToken(managementToken);

    try {
      if (!requireLiveDatabase(res)) return;
      if (signedInStudent) {
        newApplication.studentAccountId = signedInStudent._id;
        newApplication.studentClubKey = `${signedInStudent._id}:${clubId}`;
      }
      const saveSubmission = async session => {
        if (signedInStudent) {
          const profile = {
            name: personNameCase(cleanText(payload.studentName, 160)) || signedInStudent.name,
            universityId: applicantUniversityId,
            major: cleanText(payload.major, 120) || signedInStudent.major || '',
            phone: cleanText(payload.phone, 40) || signedInStudent.phone || ''
          };
          await require('../accounts/student-profile-sync').saveApplicationProfile(StudentAccount, signedInStudent, profile, session);
          Object.assign(newApplication, {
            studentName: profile.name,
            universityId: profile.universityId,
            major: profile.major,
            phone: profile.phone
          });
          // Removed applications retain their history but no longer reserve the account and club key.
          await Application.updateMany(
            { studentClubKey: newApplication.studentClubKey, status: 'removed' },
            { $unset: { studentClubKey: 1 } },
            { session }
          );
        }
        if (session) await Application.create([newApplication], { session });
        else await Application.create(newApplication);
      };
      // Two students can take the last seat at the same moment: the seat count and the save happen together
      // under a club lock, so the slot is never overbooked. If it filled up, the application is still saved without a time.
      let slotNotice = '';
      if (newApplication.interviewSlotId) {
        const bookedSlot = { slot: newApplication.slot, interviewSlotId: newApplication.interviewSlotId };
        const capacity = Number((selectedClub.interviewSlots || []).find(slot => slot?.id === bookedSlot.interviewSlotId)?.capacity) || 0;
        await interviewSlots.bookWithLock({
          database: persistence,
          Application,
          clubId,
          slotId: bookedSlot.interviewSlotId,
          capacity,
          write: async (session, seatFree) => {
            Object.assign(newApplication, seatFree ? bookedSlot : { slot: '', interviewSlotId: '' });
            slotNotice = seatFree
              ? ''
              : 'That interview time filled up a moment ago. Your application was saved; choose another interview time from My Forms.';
            await saveSubmission(session);
          }
        });
      } else if (signedInStudent) {
        const session = await persistence.startSession();
        try {
          await session.withTransaction(() => saveSubmission(session));
        } finally {
          await session.endSession();
        }
      } else {
        await saveSubmission(null);
      }
      site.applications.unshift(newApplication);
      if (signedInStudent)
        await syncStudentToClubs(signedInStudent, {
          name: newApplication.studentName,
          major: newApplication.major,
          phone: newApplication.phone
        });
      res.status(201).json({ application: toApiRecord(newApplication), managementToken, ...(slotNotice ? { slotNotice } : {}) });
    } catch (error) {
      if (error.code === 11000 && (error.keyPattern?.studentClubKey || error.keyValue?.studentClubKey)) {
        return res.status(409).json({ message: 'You already applied to this club. See My Forms.' });
      }
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  // Clubs the signed-in student belongs to (matched by MIU email on each club's roster and its accepted applications).
  app.get('/api/student/my-clubs', requireStudentAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!requireLiveDatabase(res)) return;
      const memberships = await findStudentClubMemberships(req.studentAccount);
      res.json({
        clubs: memberships.map(({ club, member }) => ({
          id: club.id,
          name: club.name,
          image: club.image || '',
          category: club.category || '',
          committee: member.committee || '',
          position: member.position || '',
          memberType: member.memberType || '',
          joinedAt: member.createdAt || null
        }))
      });
    } catch (error) {
      console.error('Student clubs lookup failed:', error.name);
      res.status(503).json({ message: 'Your clubs are temporarily unavailable.' });
    }
  });

  app.patch('/api/applications/:id/status', requireClubAuth, async (req, res) => {
    const appId = Number(req.params.id);
    const { status, notes, rating } = req.body;
    const app = await findReviewedApplication(appId, res);
    if (res.headersSent) return;
    if (!app) {
      return res.status(404).json({ message: 'Application not found' });
    }
    if (!accountCanReviewApplication(req.clubAccount, app)) {
      return res.status(403).json({ message: 'This account cannot access applications for another committee.' });
    }

    const updates = {};
    if (['pending', 'accepted', 'rejected'].includes(status)) updates.status = status;
    if (notes !== undefined) updates.notes = String(notes).slice(0, 2000);
    if (rating !== undefined) updates.rating = Math.max(0, Math.min(5, Number(rating) || 0));
    if (req.body.photo !== undefined) {
      const applicantPhoto = await getApplicantPhoto(req.body);
      if (!applicantPhoto) return res.status(400).json({ message: 'Choose a valid PNG, JPG, or WebP photo up to 10 MB.' });
      updates.photo = applicantPhoto.url;
      updates.photoPublicId = applicantPhoto.publicId;
    }
    try {
      if (Array.isArray(req.body.interviewAnswers)) {
        const club = site.dbReady
          ? await Club.findOne({ id: req.clubAccount.clubId }).select('interviewForms').lean()
          : site.clubs.find(item => item.id === req.clubAccount.clubId);
        const scope = getInterviewFormScope(req.clubAccount, app.committee);
        const questions = getInterviewFormSections(club?.interviewForms, scope).flatMap(section => section.questions || []);
        let interviewAnswers;
        try {
          interviewAnswers = require('./club-questions').validateAnswers(questions, req.body.interviewAnswers);
        } catch (error) {
          return res.status(400).json({ message: error.message });
        }
        const priorEvaluation = (app.interviewEvaluations || []).find(entry => entry.scope === scope);
        const activeKeys = new Set(questions.map(question => question.key));
        const archivedAnswers = (priorEvaluation?.answers || []).filter(answer => !activeKeys.has(answer.key));
        const evaluations = (app.interviewEvaluations || []).filter(entry => entry.scope !== scope);
        evaluations.push({
          scope,
          answers: [...interviewAnswers, ...archivedAnswers],
          history: [
            ...(priorEvaluation?.history || []),
            ...(priorEvaluation ? [{ savedAt: new Date(), answers: priorEvaluation.answers || [] }] : [])
          ]
        });
        updates.interviewEvaluations = evaluations;
      }
      if (
        notes !== undefined ||
        rating !== undefined ||
        Array.isArray(req.body.interviewAnswers) ||
        status === 'accepted' ||
        status === 'rejected'
      ) {
        updates.interviewed = true;
      }
      if (!requireLiveDatabase(res)) return;
      const scope = reviewableApplicationFilter(req.clubAccount, app);
      const previousApplication = await Application.findOne(scope).select('status email').lean();
      if (!previousApplication) return res.status(404).json({ message: 'Application not found.' });
      if (['pending', 'accepted'].includes(status) && previousApplication.status !== status)
        await refuseGraduates(Graduate, [previousApplication.email]);
      const updatedApplication = await Application.findOneAndUpdate(scope, { $set: updates }, { new: true }).lean();
      if (!updatedApplication) return res.status(404).json({ message: 'Application not found.' });
      if (updates.photoPublicId && updates.photoPublicId !== app.photoPublicId) {
        await removeApplicantPhoto(app.photoPublicId);
      }
      Object.assign(app, updates);
      if (status === 'accepted' && previousApplication.status !== 'accepted') {
        await dispatchAcceptedApplicationPush(updatedApplication);
      }
      return res.json(toApiRecord(updatedApplication));
    } catch (error) {
      if (error.status) return res.status(error.status).json({ message: error.message });
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });

  app.delete('/api/applications/:id', requireClubAuth, async (req, res) => {
    const appId = Number(req.params.id);
    const application = await findReviewedApplication(appId, res);
    if (res.headersSent) return;
    if (!application) return res.status(404).json({ message: 'Application not found.' });
    if (!accountCanReviewApplication(req.clubAccount, application)) {
      return res.status(403).json({ message: 'This account cannot access applications for another committee.' });
    }

    try {
      if (!requireLiveDatabase(res)) return;
      const result = await Application.deleteOne(reviewableApplicationFilter(req.clubAccount, application));
      if (!result.deletedCount) return res.status(404).json({ message: 'Application not found.' });
      await removeApplicantPhoto(application.photoPublicId);
      const currentIndex = site.applications.findIndex(item => item.id === appId);
      if (currentIndex >= 0) site.applications.splice(currentIndex, 1);
      res.status(204).end();
    } catch (error) {
      console.error('Database operation failed:', error.name);
      res.status(503).json({ message: 'The data store is temporarily unavailable.' });
    }
  });
}

module.exports = { findStudentClubMemberships, registerApplications };
