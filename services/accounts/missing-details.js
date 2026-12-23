// "Complete your profile": what a signed-in student, president, vice president or head still has empty in their own
// record, and the profile photo (reviewers are asked only for that). It only fills blanks, so a staff account signed in with a password cannot change what a student saved.
const { hydrateStudentProfileFromRosters, isPlaceholderName } = require('./student-profile-sync');
const { fixPhone, personNameCase } = require('../clubs/excel-autofix');
const { facultyName, normalizeMiuId, miuIdFromEmail, MIU_ID_HINT } = require('../../public/assets/js/student-fields');

const CLUB_ROLES = ['president', 'vice_president', 'head'];
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
// Each answer in the form the site saves it, or the reason it is refused.
const READ = {
  name: value => { const name = personNameCase(text(value, 160)); return name.length > 2 ? { value: name } : { error: 'Enter your full name.' }; },
  universityId: value => { const id = normalizeMiuId(text(value, 40)); return id ? { value: id } : { error: MIU_ID_HINT }; },
  major: value => { const major = facultyName(text(value, 120)); return major ? { value: major } : { error: 'Choose your major from the list.' }; },
  phone: value => { const phone = fixPhone(text(value, 40)); return /^\+?\d{10,15}$/.test(phone) ? { value: phone } : { error: 'Enter a phone number like 01012345678.' }; }
};
const missingOf = account => Object.keys(READ).filter(key => (key === 'name' ? isPlaceholderName(account.name, account.email)
  : key === 'universityId' ? !text(account.universityId, 40) && !miuIdFromEmail(account.email) : !text(account[key], 160)));

function registerMissingDetails(app, { Club, Application, StudentAccount, AccountPhoto, getStaff, getStudent, ready, sameOrigin, afterSave }) {
  // The person's own record ({ email } when they have none yet), or null for visitors and an acting administrator.
  async function person(req, res) {
    if (!/(?:^|;\s*)miu_(?:student|club)=[^;]+/.test(req.headers.cookie || '')) return null;
    const staff = await getStaff(req, res);
    if (staff?.adminActing) return null;
    const email = String(staff?.email || '').toLowerCase();
    if (staff && !CLUB_ROLES.includes(staff.role)) return { email, reviewer: true };
    const account = staff ? await StudentAccount.findOne({ email }).lean() || { email } : await getStudent(req, res);
    return account?._id ? hydrateStudentProfileFromRosters(Club, StudentAccount, account, Application) : account;
  }
  // Asked once: saving without a photo, or "Later" when only the photo is missing, sets promptDismissed.
  // wanted: the reminder notification opens the page to add the photo after all.
  async function photoMissing(email, wanted) {
    const photo = await AccountPhoto.findOne({ email }).lean();
    return !photo?.url && (wanted || !photo?.promptDismissed);
  }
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
  app.get('/api/my-details/missing', route(async (req, res, account) => res.json({
    missing: [...(account.reviewer ? [] : missingOf(account)), ...(await photoMissing(account.email, req.query.photo === '1') ? ['photo'] : [])] })));
  app.put('/api/my-details/missing', route(async (req, res, account) => {
    if (!sameOrigin(req)) return res.status(403).json({ message: 'Reload the page and try again.' });
    const values = {};
    for (const key of account.reviewer ? [] : missingOf(account)) {
      const { value, error } = READ[key](req.body?.[key]);
      if (error) return res.status(422).json({ message: error });
      values[key] = value;
    }
    if (!Object.keys(values).length) return res.json({ missing: [] });
    const saved = await StudentAccount.findOneAndUpdate({ email: account.email }, account._id ? { $set: values }
      : { $set: values, $setOnInsert: { email: account.email } }, { new: true, runValidators: true, upsert: !account._id }).lean();
    if (!saved || Object.keys(values).some(key => saved[key] !== values[key])) return res.status(503).json({ message: 'Your profile was not saved. Please try again.' });
    await afterSave(account, saved);
    return res.json({ missing: missingOf(saved) });
  }));
}

module.exports = { registerMissingDetails, missingOf };
