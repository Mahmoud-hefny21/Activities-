// Connects to the database, loads what the site keeps in memory, and connects again after the connection is lost.
const persistence = require('../../database');
const { Club, Application, SiteSetting, ClubAccount, AdminAuthState } = require('../../database/app-models');
const { site } = require('./site-state');

// Important submissions must never be reported as saved unless they were
// actually persisted to the database. When the database is unavailable the client
// gets a clear error and keeps the user's entered data.
function requireLiveDatabase(res) {
  if (site.dbReady && persistence.connection.readyState === 1) return true;
  res.status(503).json({ message: 'This form was not saved. Please try again.' });
  return false;
}
function databaseErrorReason(error) {
  return require('../../database/diagnostics').sqlConnectionDiagnostic(error);
}
function isTransientDatabaseConnectivityError(error) {
  const codes = new Set([
    'DATABASE_UNAVAILABLE',
    'ETIMEOUT',
    'ESOCKET',
    'ECONNCLOSED',
    'ENOCONN',
    'ECONNRESET',
    'ECONNREFUSED',
    'ENOTFOUND',
    'EHOSTUNREACH',
    'ENOTOPEN',
    'EALREADYCONNECTED',
    'EINSTLOOKUP'
  ]);
  const pending = [error];
  const seen = new Set();
  while (pending.length) {
    const current = pending.shift();
    if (!current || typeof current !== 'object' || seen.has(current)) continue;
    seen.add(current);
    if (current.name === 'ConnectionError' || codes.has(current.code)) return true;
    pending.push(current.originalError, current.cause, ...(Array.isArray(current.precedingErrors) ? current.precedingErrors : []));
  }
  return false;
}

function toApiRecord(record) {
  const plainRecord = typeof record.toObject === 'function' ? record.toObject() : record;
  const { _id, __v, createdAt, updatedAt, managementTokenHash, age, ...apiRecord } = plainRecord;
  return apiRecord;
}

async function inTransaction(work) {
  const session = await persistence.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

const connectDatabase = async () => {
  try {
    await persistence.connect();
    // SQL DDL/import/validation are explicit CLI operations; startup only
    // loads caches from already validated tables.
    const [clubRecords, applicationRecords, accountRecords, homepageRecord, authState] = await Promise.all([
      Club.find().sort({ sortOrder: 1, id: 1 }).lean(),
      Application.find().sort({ id: 1 }).lean(),
      ClubAccount.find().sort({ clubId: 1, role: 1, committee: 1 }).lean(),
      SiteSetting.findOne({ key: 'homepage' }).lean(),
      AdminAuthState.findOne().lean()
    ]);
    ({
      clubs: site.clubs,
      applications: site.applications,
      clubAccounts: site.clubAccounts
    } = require('../../database/cache-snapshot').cacheSnapshot({ clubRecords, applicationRecords, accountRecords }, toApiRecord));
    if (homepageRecord) site.homepageSettings = { title: homepageRecord.title, subtitle: homepageRecord.subtitle };
    site.adminAuthState = authState;
    site.dbReady = true;
    console.log(`${persistence.providerName === 'azuresql' ? 'Azure SQL' : 'SQL Server'} connected; validated data loaded.`);
  } catch (error) {
    site.dbReady = false;
    await persistence.disconnect().catch(() => {});
    // Do not log the driver message: it can include host/login information.
    console.error('SQL Server unavailable; database-dependent requests remain unavailable:', error.code || error.name);
    console.error('SQL connection check:', require('../../database/diagnostics').sqlConnectionDiagnostic(error));
  }
};

let connectPromise = null;
let sqlRecoveryPromise = null;
let lastDatabaseConnectAttemptAt = 0;
const DATABASE_RETRY_COOLDOWN_MS = 5000;
function ensureReady() {
  if (site.dbReady && persistence.connection.readyState === 1) return Promise.resolve(true);
  if (connectPromise) return connectPromise;
  if (Date.now() - lastDatabaseConnectAttemptAt < DATABASE_RETRY_COOLDOWN_MS) return Promise.resolve(false);

  lastDatabaseConnectAttemptAt = Date.now();
  connectPromise = connectDatabase()
    .then(() => site.dbReady && persistence.connection.readyState === 1)
    .finally(() => {
      connectPromise = null;
    });
  return connectPromise;
}

function recoverSqlConnection() {
  if (sqlRecoveryPromise) return sqlRecoveryPromise;
  if (connectPromise) return connectPromise;
  site.dbReady = false;
  lastDatabaseConnectAttemptAt = 0;
  sqlRecoveryPromise = (async () => {
    await persistence.disconnect().catch(() => {});
    lastDatabaseConnectAttemptAt = 0;
    return ensureReady();
  })().finally(() => {
    sqlRecoveryPromise = null;
  });
  return sqlRecoveryPromise;
}

module.exports = {
  databaseErrorReason,
  ensureReady,
  toApiRecord,
  recoverSqlConnection,
  isTransientDatabaseConnectivityError,
  requireLiveDatabase,
  inTransaction,
  connectDatabase
};
