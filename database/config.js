const providers = ['sqlserver', 'azuresql'];
let warnedUnverified = false;

function loadEnvironment(env = process.env) {
  const local = {};
  require('dotenv').config({ processEnv: local, quiet: true });
  for (const [key, value] of Object.entries(local)) {
    if (env[key] === undefined) env[key] = value;
  }
  // A development watcher can inherit a retired provider from its parent.
  // The checked SQL choice in the local environment file lets it restart.
  if (env.NODE_ENV !== 'production' && !providers.includes(env.DATABASE_PROVIDER) && providers.includes(local.DATABASE_PROVIDER)) {
    env.DATABASE_PROVIDER = local.DATABASE_PROVIDER;
  }
}

function boolean(env, key, fallback) {
  if (env[key] === undefined || env[key] === '') return fallback;
  if (!['true', 'false'].includes(env[key])) throw new Error(`${key} must be true or false.`);
  return env[key] === 'true';
}
function integer(env, key, fallback, max) {
  const result = Number(env[key] || fallback);
  if (!Number.isInteger(result) || result < 1 || result > max) throw new Error(`${key} is out of range.`);
  return result;
}
function provider(env = process.env) {
  // SQL is the only supported database. Azure SQL is the default target.
  const name = env.DATABASE_PROVIDER || 'azuresql';
  if (!providers.includes(name)) throw new Error('DATABASE_PROVIDER must be sqlserver or azuresql.');
  return name;
}
function sqlConfig(env = process.env) {
  const prefix = sqlPrefix(env),
    azure = prefix === 'AZURE_SQL';
  const required = suffix => {
    const key = `${prefix}_${suffix}`;
    if (!env[key] || /YOUR_|REPLACE_|CHANGE_ME/i.test(env[key])) throw new Error(`${key} must be configured in the protected environment.`);
    return env[key];
  };
  const server = required('HOST'),
    database = required('DATABASE');
  if (!require('node:net').isIP(server) && /[/\\,:\s]/.test(server))
    throw new Error(`${prefix}_HOST must be a hostname or IP; set port/instance separately.`);
  const mode = env[`${prefix}_AUTH_MODE`] || 'sql';
  let authentication;
  if (mode === 'sql') authentication = { user: required('USER'), password: required('PASSWORD') };
  else if (azure && mode === 'entra-default')
    authentication = {
      authentication: {
        type: 'azure-active-directory-default',
        options: {
          ...(env.AZURE_SQL_CLIENT_ID ? { clientId: required('CLIENT_ID') } : {})
        }
      }
    };
  else if (azure && mode === 'entra-service-principal')
    authentication = {
      authentication: {
        type: 'azure-active-directory-service-principal-secret',
        options: {
          clientId: required('CLIENT_ID'),
          tenantId: required('TENANT_ID'),
          clientSecret: required('CLIENT_SECRET')
        }
      }
    };
  else throw new Error('Use SQL authentication, or for Azure SQL use entra-default or entra-service-principal.');
  const encrypt = boolean(env, `${prefix}_ENCRYPT`, true);
  // Stopgap for a SQL Server that only has its self-signed certificate: traffic stays encrypted,
  // but the server's identity is not checked. Remove once the server has a CA-issued certificate.
  const acceptUnverified = !azure && boolean(env, 'SQLSERVER_ACCEPT_UNVERIFIED_CERTIFICATE', false);
  if (acceptUnverified && !encrypt) throw new Error('SQLSERVER_ACCEPT_UNVERIFIED_CERTIFICATE requires SQLSERVER_ENCRYPT=true.');
  const trustServerCertificate = acceptUnverified || boolean(env, `${prefix}_TRUST_SERVER_CERTIFICATE`, false);
  if (azure && (!encrypt || trustServerCertificate)) throw new Error('Azure SQL connections require verified TLS.');
  if (env.NODE_ENV === 'production' && !acceptUnverified && (!encrypt || trustServerCertificate))
    throw new Error('Production SQL connections require verified TLS.');
  if (acceptUnverified && !warnedUnverified) {
    warnedUnverified = true;
    console.warn(
      'WARNING: SQL Server certificate is NOT verified (SQLSERVER_ACCEPT_UNVERIFIED_CERTIFICATE=true). Encrypted, but the server identity is not checked.'
    );
  }
  const instanceName = !azure && env.SQLSERVER_INSTANCE ? required('INSTANCE') : undefined;
  if (instanceName && env.SQLSERVER_PORT) throw new Error('Configure SQLSERVER_PORT or SQLSERVER_INSTANCE, not both.');
  return {
    server,
    ...(instanceName ? {} : { port: integer(env, `${prefix}_PORT`, 1433, 65535) }),
    database,
    ...authentication,
    connectionTimeout: integer(env, `${prefix}_CONNECTION_TIMEOUT_MS`, azure ? 30000 : 8000, 60000),
    requestTimeout: integer(env, `${prefix}_REQUEST_TIMEOUT_MS`, 15000, 120000),
    pool: { max: integer(env, `${prefix}_POOL_MAX`, 5, 50), min: 0, idleTimeoutMillis: 45000 },
    options: { encrypt, trustServerCertificate, useUTC: true, abortTransactionOnError: true, ...(instanceName ? { instanceName } : {}) }
  };
}
function isSqlProvider(name) {
  return providers.includes(name);
}
function sqlPrefix(env = process.env) {
  return provider(env) === 'azuresql' ? 'AZURE_SQL' : 'SQLSERVER';
}
module.exports = { loadEnvironment, provider, sqlConfig, isSqlProvider, sqlPrefix };
