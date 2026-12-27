// "Complete your profile": what a signed-in student, president, vice president or head still has empty in their own
// record, a Faculty Advisor's name and phone in the clubs they advise, and everyone's profile photo (the other reviewers
// are asked only for that). "Later" asks once more after a week; a second "Later" is the last time.
// It only fills blanks, so a staff account signed in with a password cannot change what a student saved.
const { hydrateStudentProfileFromRosters, isPlaceholderName } = require('./student-profile-sync');
const { fixPhone, personNameCase } = require('../clubs/excel-autofix');
const { facultyAdvisorName } = require('../clubs/club-import-details');
const { facultyName, normalizeMiuId, miuIdFromEmail, MIU_ID_HINT } = require('../../public/assets/js/student-fields');

const CLUB_ROLES = ['president', 'vice_president', 'head'];
const WEEK = 7 * 24 * 60 * 60 * 1000;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
// Each answer in the form the site saves it, or the reason it is refused.
const READ = {
  name: value => {
    const name = personNameCase(text(value, 160));
    return name.length > 2 ? { value: name } : { error: 'Enter your full name.' };
  },
  universityId: value => {
    const id = normalizeMiuId(text(value, 40));
    return id ? { value: id } : { error: MIU_ID_HINT };
  },
  major: value => {
    const major = facultyName(text(value, 120));
    return major ? { value: major } : { error: 'Choose your major from the list.' };
  },
  phone: value => {
    const phone = fixPhone(text(value, 40));
    return /^\+?\d{10,15}$/.test(phone) ? { value: phone } : { error: 'Enter a phone number like 01012345678.' };
  }
};
const missingOf = account =>
  Object.keys(READ).filter(key =>
    key === 'name'
      ? isPlaceholderName(account.name, account.email)
      : key === 'universityId'
        ? !text(account.universityId, 40) && !miuIdFromEmail(account.email)
        : !text(account[key], 160)
  );
const mayAsk = photo => {
  const later = photo?.detailsLater || [];
  return !later.length || (later.length === 1 && Date.now() - new Date(later[0]) >= WEEK);
};
// A club can have several advisors: the first contact is officers.supervisor, the others are in officers.otherSupervisors.
// An advisor's contact is the one with their email, else the first when it is nobody's yet, else a new one beside it.
const sameEmail = email => contact => text(contact?.email, 254).toLowerCase() === email;
function contactOf(club, email) {
  const first = club.officers?.supervisor || {},
    others = club.officers?.otherSupervisors || [],
    other = others.find(sameEmail(email));
  if (sameEmail(email)(first) || (!other && !text(first.email, 254) && !text(first.name, 120)))
    return { contact: first, put: saved => ({ supervisor: saved }) };
  return { contact: other || {}, put: saved => ({ otherSupervisors: [...others.filter(item => item !== other), saved] }) };
}

function registerMissingDetails(
  app,
  { Club, Application, StudentAccount, AccountPhoto, persistence, getStaff, getStudent, ready, sameOrigin, afterSave }
) {
  const advised = staff => Club.find({ id: { $in: staff.assignedClubIds || [] }, archivedAt: null });
  async function advisor(staff, email) {
    const contacts = (await advised(staff).select('id officers').lean()).map(club => contactOf(club, email).contact);
    return {
      email,
      advisor: staff,
      missing: contacts.length ? ['name', 'phone'].filter(key => !contacts.some(contact => text(contact[key], 120))) : []
    };
  }
  // Fills the blanks in every club they advise.
  async function saveAdvisor({ email, advisor: staff }, values) {
    for (const { id } of await advised(staff).select('id').lean()) {
      const session = await persistence.startSession();
      try {
        await session.withTransaction(async () => {
          const club = await Club.findOne({ id }).select('officers').session(session),
            { contact, put } = club ? contactOf(club, email) : {};
          const blank = contact && Object.fromEntries(Object.entries(values).filter(([key]) => !text(contact[key], 120)));
          if (!blank || !Object.keys(blank).length) return;
          club.officers = { ...club.officers, ...put({ ...contact, ...blank, email }) };
          await club.save({ session });
        });
      } finally {
        await session.endSession();
      }
    }
  }
  // The person's own record ({ email } when they have none yet), or null for visitors and an acting administrator.
  async function person(req, res) {
    if (!/(?:^|;\s*)miu_(?:student|club)=[^;]+/.test(req.headers.cookie || '')) return null;
    const staff = await getStaff(req, res);
    if (staff?.adminActing) return null;
    const email = String(staff?.email || '').toLowerCase();
    if (staff?.role === 'supervisor') return advisor(staff, email);
    if (staff && !CLUB_ROLES.includes(staff.role)) return { email, missing: [] };
    const account = staff ? (await StudentAccount.findOne({ email }).lean()) || { email } : await getStudent(req, res);
    return account?._id ? hydrateStudentProfileFromRosters(Club, StudentAccount, account, Application) : account;
  }
  const missingFor = account => account.missing || missingOf(account);
  const route = work => async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      if (!ready()) return res.status(503).json({ message: 'Your profile is unavailable right now. Please try again.' });
      const account = await person(req, res);
      return account ? await work(req, res, account) : res.status(204).end();
    } catch (error) {
      console.error('Missing profile details failed:', error.name);
      return res.status(503).json({ message: 'Your profile was not saved. Please try again.' });
    }
  };
  app.get(
    '/api/my-details/missing',
    route(async (req, res, account) => {
      // photo=1: the reminder notification opens the page to add the photo after all.
      const photo = await AccountPhoto.findOne({ email: account.email }).lean(),
        wanted = req.query.photo === '1';
      if (!wanted && !mayAsk(photo)) return res.json({ missing: [] });
      return res.json({ missing: [...missingFor(account), ...(!photo?.url && (wanted || !photo?.promptDismissed) ? ['photo'] : [])] });
    })
  );
  app.post(
    '/api/my-details/later',
    route(async (req, res, account) => {
      if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
      const photo = await AccountPhoto.findOne({ email: account.email }).lean();
      // Pressed again within the week (a second tab, the reminder link) is still the same "Later".
      if (!mayAsk(photo)) return res.json({ last: false });
      const detailsLater = [...(photo?.detailsLater || []), new Date()];
      await AccountPhoto.findOneAndUpdate(
        { email: account.email },
        { $set: { detailsLater } },
        { upsert: true, new: true, runValidators: true }
      ).lean();
      return res.json({ last: detailsLater.length > 1 });
    })
  );
  app.put(
    '/api/my-details/missing',
    route(async (req, res, account) => {
      if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
      const values = {};
      for (const key of missingFor(account)) {
        const { value, error } = READ[key](req.body?.[key]);
        if (error) return res.status(422).json({ message: error });
        values[key] = value;
      }
      if (!Object.keys(values).length) return res.json({ missing: [] });
      if (account.advisor) {
        if (values.name) values.name = facultyAdvisorName(req.body.name);
        await saveAdvisor(account, values);
        return res.json({ missing: (await advisor(account.advisor, account.email)).missing });
      }
      const saved = await StudentAccount.findOneAndUpdate(
        { email: account.email },
        account._id ? { $set: values } : { $set: values, $setOnInsert: { email: account.email } },
        { new: true, runValidators: true, upsert: !account._id }
      ).lean();
      if (!saved || Object.keys(values).some(key => saved[key] !== values[key]))
        return res.status(503).json({ message: 'Your profile was not saved. Please try again.' });
      await afterSave(account, saved);
      return res.json({ missing: missingOf(saved) });
    })
  );
}

module.exports = { registerMissingDetails, missingOf };
