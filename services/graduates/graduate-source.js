// The other way round: this site asks the university's system who graduated, every hour. Two kinds of source, each on only
// when its settings are there (docs/graduates-sync.md): an address that answers with JSON (GRADUATES_SOURCE_URL), or a
// view in their SQL Server (GRADUATES_SQL_*). Both are only read, never written.
const { fieldsOf, listOf } = require('./graduate-records');

const HOUR = 3600000,
  FIRST = 60000,
  WAIT = 30000;
const VIEW = /^\w+(\.\w+){0,2}$/;

async function fromAddress(env, request = fetch) {
  const url = new URL(env.GRADUATES_SOURCE_URL),
    key = env.GRADUATES_SOURCE_KEY;
  if (url.protocol !== 'https:' && env.NODE_ENV === 'production') throw new Error('GRADUATES_SOURCE_URL must start with https://');
  const header = env.GRADUATES_SOURCE_HEADER || 'Authorization';
  const response = await request(url, {
    headers: { Accept: 'application/json', ...(key && { [header]: header.toLowerCase() === 'authorization' ? `Bearer ${key}` : key }) },
    redirect: 'error',
    signal: AbortSignal.timeout(WAIT)
  });
  if (!response.ok) throw new Error(`the address answered ${response.status}`);
  const list = listOf(await response.json());
  if (!list) throw new Error('no list of students was found in the answer');
  return list;
}

async function fromView(env, sql = require('mssql')) {
  const view = env.GRADUATES_SQL_VIEW || 'activities.vw_Student';
  if (!VIEW.test(view)) throw new Error('GRADUATES_SQL_VIEW must be a name like activities.vw_Student');
  const name = view
    .split('.')
    .map(part => `[${part}]`)
    .join('.');
  const pool = await new sql.ConnectionPool({
    server: env.GRADUATES_SQL_HOST,
    port: Number(env.GRADUATES_SQL_PORT) || 1433,
    database: env.GRADUATES_SQL_DATABASE,
    user: env.GRADUATES_SQL_USER,
    password: env.GRADUATES_SQL_PASSWORD,
    connectionTimeout: 8000,
    requestTimeout: WAIT,
    pool: { max: 1, min: 0 },
    options: { encrypt: true, trustServerCertificate: env.GRADUATES_SQL_ACCEPT_UNVERIFIED_CERTIFICATE === 'true', readOnlyIntent: true }
  }).connect();
  try {
    // Only the columns that are needed: no names, grades or anything else leaves their database.
    const columns = Object.values(fieldsOf(Object.keys((await pool.request().query(`SELECT TOP 0 * FROM ${name};`)).recordset.columns)));
    if (!columns.length) throw new Error('no email or student code was found in the view');
    return (await pool.request().query(`SELECT ${columns.map(column => `[${column.replace(/]/g, ']]')}]`).join(', ')} FROM ${name};`))
      .recordset;
  } finally {
    await pool.close();
  }
}

const sourceOf = env => (env.GRADUATES_SOURCE_URL ? fromAddress : env.GRADUATES_SQL_HOST ? fromView : null);

// apply(list, options) graduates them, see graduate-sync.js.
function startGraduateSource({ apply, databaseReady, env = process.env, log = console }) {
  const read = sourceOf(env);
  if (!read) return null;
  let running = false;
  const run = async () => {
    if (running || !databaseReady()) return;
    running = true;
    try {
      const results = await apply(await read(env), { onlyGraduates: env.GRADUATES_SOURCE_ONLY_GRADUATES === 'true' });
      const count = result => results.filter(item => item.result === result).length;
      if (count('graduated') || count('failed'))
        log.log(`Graduates from the university's system: ${count('graduated')} graduated, ${count('failed')} failed.`);
    } catch (error) {
      log.error("Graduates could not be read from the university's system:", error.message);
    } finally {
      running = false;
    }
  };
  setTimeout(run, FIRST).unref();
  setInterval(run, HOUR).unref();
  return run;
}

module.exports = { fromAddress, fromView, startGraduateSource };
