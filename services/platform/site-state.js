// What the running site keeps in memory: the clubs, accounts and applications read from the database, and whether the database answers.
// Modules read and change it as state.clubs, state.dbReady…, so everyone sees the same values.
const httpSecurity = require('../security/http-security');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
// Shown only while there is neither a database nor a saved club list.
const defaultClubs = require('../clubs/default-clubs.json');

const site = {};
const root = path.join(__dirname, '..', '..');
// Compress HTML, CSS, JavaScript and JSON for every route. The middleware
// negotiates Accept-Encoding and leaves images/small responses alone.
// Lets the SQL background job stay quiet while nobody uses the site, so a
// serverless Azure SQL database can auto-pause.
site.lastHttpActivityAt = Date.now();

const dataDirectory = process.env.LOCAL_DATA_DIRECTORY
  ? path.resolve(process.env.LOCAL_DATA_DIRECTORY)
  : process.env.VERCEL
    ? path.join(require('node:os').tmpdir(), 'miu-clubs-data')
    : path.join(root, 'data');
const clubsFile = path.join(dataDirectory, 'clubs.json');
const homepageFile = path.join(dataDirectory, 'homepage.json');
const adminCredentialsFile = path.join(dataDirectory, 'admin.json');
const clubAccountsFile = path.join(dataDirectory, 'club-accounts.json');
const picsDirectory = path.join(root, 'public', 'assets', 'img', 'pics');

fs.mkdirSync(dataDirectory, { recursive: true });
// Images are stored on Cloudinary only; no image folder is created inside the code.

function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error(`Could not read ${path.basename(filePath)}:`, error.message);
    }
    return fallback;
  }
}

function writeJsonFile(filePath, data) {
  const temporaryFile = `${filePath}.tmp`;
  fs.writeFileSync(temporaryFile, JSON.stringify(data, null, 2));
  fs.renameSync(temporaryFile, filePath);
}

site.clubs = readJsonFile(clubsFile, defaultClubs).map((club, index) => ({
  ...club,
  sortOrder: Number.isFinite(Number(club.sortOrder)) ? Number(club.sortOrder) : index + 1,
  pinned: club.pinned === true && club.status === 'open'
}));
site.clubAccounts = readJsonFile(clubAccountsFile, []).map(account => ({
  ...account,
  role: ['vice_president', 'head', 'pr', 'english', 'security', 'sso', 'dean', 'supervisor', 'miu_events', 'software_development'].includes(
    account.role
  )
    ? account.role
    : 'president',
  committee: typeof account.committee === 'string' ? account.committee : ''
}));

function writePrivateClubAccountsFile() {
  // Passwords are never stored in plaintext — only the scrypt salt and hash.
  const privateAccounts = site.clubAccounts.map(account => {
    const { password, ...rest } = account;
    return rest;
  });
  try {
    writeJsonFile(clubAccountsFile, privateAccounts);
  } catch (error) {
    // The SQL database is the source of truth; cache failure must not turn a confirmed
    // database write into a misleading failure response.
    console.error('Club credential cache update failed:', error.name);
  }
}

site.dbReady = false;
site.homepageSettings = readJsonFile(homepageFile, {
  title: 'University Clubs',
  subtitle: 'Explore all clubs and apply to the ones that match your interests.'
});
site.adminCredentials = readJsonFile(adminCredentialsFile, null);
let sessionSecret = process.env.ADMIN_SESSION_SECRET || site.adminCredentials?.sessionSecret || crypto.randomBytes(32).toString('hex');
if (httpSecurity.production(process.env) && (!process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET.length < 32)) {
  throw new Error('Production requires an explicit ADMIN_SESSION_SECRET of at least 32 characters. Configure it before deploying.');
}
site.adminAuthState = null;

// In-memory sample records only (never written to the database); the values are deliberately fake.
site.applications = [
  {
    id: 1,
    studentName: 'Sample Applicant One',
    email: 'applicant1@example.test',
    universityId: '00-00001',
    major: 'Electronics and Communication Engineering',
    phone: '01000000001',
    slot: 'Saturday 1:00 PM - 1:10 PM',
    clubId: 1,
    committee: 'Innovation and Technology Committee',
    motivation: 'I want to learn more about tech projects and work with creative teams.',
    notes: 'Strong interest in technology and innovation.',
    rating: 4,
    status: 'pending',
    photo: ''
  },
  {
    id: 2,
    studentName: 'Sample Applicant Two',
    email: 'applicant2@example.test',
    universityId: '00-00002',
    major: 'Computer Science',
    phone: '01000000002',
    slot: 'Sunday 2:30 PM - 2:40 PM',
    clubId: 1,
    committee: 'Innovation and Technology Committee',
    motivation: 'I would like to gain experience in product thinking and team collaborations.',
    notes: 'Good technical background and communication skills.',
    rating: 4,
    status: 'accepted',
    photo: ''
  },
  {
    id: 3,
    studentName: 'Sample Applicant Three',
    email: 'applicant3@example.test',
    universityId: '00-00003',
    major: 'Computer Science',
    phone: '01000000003',
    slot: 'Tuesday 11:00 AM - 11:10 AM',
    clubId: 1,
    committee: 'Innovation and Technology Committee',
    motivation: 'I want to contribute to coding projects and improve my problem-solving skills.',
    notes: 'Promising candidate with strong curiosity.',
    rating: 3,
    status: 'pending',
    photo: ''
  },
  {
    id: 4,
    studentName: 'Sample Applicant Four',
    email: 'applicant4@example.test',
    universityId: '00-00004',
    major: 'Marketing',
    phone: '01000000004',
    slot: 'Wednesday 9:00 AM - 9:15 AM',
    clubId: 4,
    committee: 'PR Committee',
    motivation: 'I am passionate about communication and public engagement.',
    notes: 'Excellent presentation and media handling skills.',
    rating: 5,
    status: 'pending',
    photo: ''
  }
];

module.exports = { site, sessionSecret, picsDirectory, writePrivateClubAccountsFile, writeJsonFile, adminCredentialsFile };
