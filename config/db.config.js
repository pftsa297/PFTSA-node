const net = require('node:net');
const { Sequelize } = require('@sequelize/core');
const { MsSqlDialect } = require('@sequelize/mssql');
require('dotenv').config();

function getEnvValue(env, name, legacyName) {
  const value = env[name] ?? (legacyName ? env[legacyName] : undefined);
  return typeof value === 'string' ? value.trim() : value;
}

function requireEnvValue(env, name, legacyName) {
  const value = getEnvValue(env, name, legacyName);
  if (!value) {
    const legacyHint = legacyName ? ` or ${legacyName}` : '';
    throw new Error(`Missing required environment variable ${name}${legacyHint}.`);
  }
  return value;
}

function parseBoolean(env, name, defaultValue) {
  const value = env[name];
  if (value === undefined || value === '') return defaultValue;
  if (typeof value === 'boolean') return value;

  switch (String(value).trim().toLowerCase()) {
    case 'true':
      return true;
    case 'false':
      return false;
    default:
      throw new Error(`${name} must be either "true" or "false".`);
  }
}

function parsePositiveInteger(env, name, defaultValue) {
  const value = env[name];
  if (value === undefined || value === '') return defaultValue;

  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new Error(`${name} must be a positive integer.`);
  }
  return parsed;
}

function isDnsHostname(value) {
  if (typeof value !== 'string' || value.length > 253) return false;

  const hostname = value.endsWith('.') ? value.slice(0, -1) : value;
  if (!hostname || net.isIP(hostname)) return false;

  return hostname.split('.').every(
    (label) =>
      label.length > 0 &&
      label.length <= 63 &&
      /^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(label)
  );
}

function buildBaseConfig(database, env = process.env) {
  const server = requireEnvValue(env, 'DB_HOST', 'DB_SERVER');
  const port = parsePositiveInteger(env, 'DB_PORT', 1433);
  const userName = requireEnvValue(env, 'DB_USER');
  const password = requireEnvValue(env, 'DB_PASSWORD');
  const encrypt = parseBoolean(env, 'DB_ENCRYPT', true);
  const trustServerCertificate = parseBoolean(
    env,
    'DB_TRUST_SERVER_CERTIFICATE',
    false
  );

  if (!encrypt) {
    throw new Error('DB_ENCRYPT must be true for SQL Server connections.');
  }

  if (
    trustServerCertificate &&
    String(env.NODE_ENV || '').toLowerCase() === 'production'
  ) {
    throw new Error(
      'DB_TRUST_SERVER_CERTIFICATE must be false in production.'
    );
  }

  const configuredTlsServerName = getEnvValue(env, 'DB_TLS_SERVERNAME');
  const isIpAddress = net.isIP(server) !== 0;
  const serverName = configuredTlsServerName || (isIpAddress ? undefined : server);

  if (serverName && !isDnsHostname(serverName)) {
    throw new Error('DB_TLS_SERVERNAME must be a valid DNS hostname.');
  }

  return {
    dialect: MsSqlDialect,
    database,
    server,
    port,
    serverName,
    authentication: {
      type: 'default',
      options: { userName, password }
    },
    encrypt: true,
    trustServerCertificate,
    connectTimeout: parsePositiveInteger(
      env,
      'DB_CONNECT_TIMEOUT_MS',
      15000
    ),
    requestTimeout: parsePositiveInteger(
      env,
      'DB_REQUEST_TIMEOUT_MS',
      60000
    ),
    cancelTimeout: parsePositiveInteger(env, 'DB_CANCEL_TIMEOUT_MS', 60000),
    maxRetriesOnTransientErrors: parsePositiveInteger(
      env,
      'DB_DRIVER_RETRIES',
      3
    ),
    connectionRetryInterval: parsePositiveInteger(
      env,
      'DB_DRIVER_RETRY_INTERVAL_MS',
      1000
    ),
    enableArithAbort: true,
    isolationLevel: 'READ COMMITTED',
    pool: {
      max: 2,
      min: 0,
      acquire: parsePositiveInteger(env, 'DB_POOL_ACQUIRE_TIMEOUT_MS', 60000),
      idle: 10000,
      evict: 30000,
      validateConnection: true
    },
    retry: {
      max: parsePositiveInteger(env, 'DB_QUERY_RETRIES', 3),
      backoffBase: 500,
      backoffExponent: 1.2,
      timeout: parsePositiveInteger(env, 'DB_QUERY_RETRY_TIMEOUT_MS', 60000)
    },
    logging: false
  };
}

function getDriverErrorCode(error) {
  const candidates = [error, error?.original, error?.parent, error?.cause];
  return candidates.find((candidate) => candidate?.code)?.code;
}

function describeConnectionError(code) {
  const descriptions = {
    ENOTFOUND: 'SQL Server hostname could not be resolved',
    EAI_AGAIN: 'temporary DNS lookup failure for SQL Server',
    ETIMEDOUT: 'SQL Server connection timed out',
    ESOCKET: 'SQL Server socket or TLS handshake failed',
    ECONNREFUSED: 'SQL Server refused the connection',
    ELOGIN: 'SQL Server authentication failed',
    ER_ACCESS_DENIED_ERROR: 'SQL Server authentication failed',
    ERR_INVALID_ARG_VALUE: 'invalid SQL Server TLS configuration',
    DEPTH_ZERO_SELF_SIGNED_CERT: 'SQL Server certificate is not trusted',
    SELF_SIGNED_CERT_IN_CHAIN: 'SQL Server certificate chain is not trusted',
    CERT_HAS_EXPIRED: 'SQL Server certificate has expired',
    ERR_TLS_CERT_ALTNAME_INVALID: 'SQL Server certificate hostname did not match'
  };

  return descriptions[code] || 'SQL Server connection failed';
}

function logDatabaseError(context, error) {
  const code = getDriverErrorCode(error);
  const detail = code ? ` (${code})` : '';
  console.error(`${context}: ${describeConnectionError(code)}${detail}.`);
}

async function authenticateWithRetry(sequelize, label, connectionConfig) {
  if (net.isIP(connectionConfig.server) && !connectionConfig.serverName) {
    const message =
      'DB_HOST is an IP address; set DB_HOST to the SQL Server DNS name or configure DB_TLS_SERVERNAME to the DNS name on its certificate.';
    console.error(`${label} SQL Server connection unavailable: ${message}`);
    throw new Error(message);
  }

  const maxAttempts = parsePositiveInteger(process.env, 'DB_CONNECT_ATTEMPTS', 3);
  let lastError;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await sequelize.authenticate();
      console.info(`${label} SQL Server connection authenticated.`);
      return sequelize;
    } catch (error) {
      lastError = error;
      const code = getDriverErrorCode(error);
      const detail = code ? ` (${code})` : '';
      console.error(
        `${label} SQL Server connection attempt ${attempt}/${maxAttempts} failed: ${describeConnectionError(code)}${detail}.`
      );

      if (attempt < maxAttempts) {
        const delayMs = Math.min(1000 * 2 ** (attempt - 1), 5000);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError;
}

function createUnavailableDatabase(error) {
  return {
    authenticate: () => Promise.reject(error),
    query: () => Promise.reject(error),
    transaction: () => Promise.reject(error)
  };
}

function getSafeConfigurationError(error) {
  const message = error?.message || '';
  const safePatterns = [
    /^Missing required environment variable [A-Z0-9_]+(?: or [A-Z0-9_]+)?\.$/,
    /^[A-Z0-9_]+ must be (?:either "true" or "false"|a positive integer|true for SQL Server connections|false in production)\.$/,
    /^DB_TLS_SERVERNAME must be a valid DNS hostname\.$/
  ];

  const safeMessage = safePatterns.find((pattern) => pattern.test(message))
    ? message
    : 'SQL Server connection configuration is invalid.';
  return new Error(safeMessage);
}

let baseConfig;
let sequelize;
let sequelize_cms;
let sequelize_web;
let configurationError;

try {
  const primaryDatabase = requireEnvValue(
    process.env,
    'DB_NAME',
    'DB_DATABASE'
  );
  const cmsDatabase = requireEnvValue(
    process.env,
    'DB_NAME_CMS',
    'DB_DATABASE_CMS'
  );
  const webDatabase = requireEnvValue(
    process.env,
    'DB_NAME_WEB',
    'DB_DATABASE_WEB'
  );

  baseConfig = buildBaseConfig(primaryDatabase);
  sequelize = new Sequelize(baseConfig);
  sequelize_cms = new Sequelize({ ...baseConfig, database: cmsDatabase });
  sequelize_web = new Sequelize({ ...baseConfig, database: webDatabase });
} catch (error) {
  configurationError = getSafeConfigurationError(error);
  console.error(`SQL Server database unavailable: ${configurationError.message}`);
  sequelize = createUnavailableDatabase(configurationError);
  sequelize_cms = createUnavailableDatabase(configurationError);
  sequelize_web = createUnavailableDatabase(configurationError);
}

const connectDB = async () => {
  if (configurationError) throw configurationError;
  await authenticateWithRetry(sequelize, 'Primary', baseConfig);
};

const connectDB_cms = () => {
  if (configurationError) return Promise.reject(configurationError);
  return authenticateWithRetry(sequelize_cms, 'CMS', baseConfig);
};
const connectDB_web = () => {
  if (configurationError) return Promise.reject(configurationError);
  return authenticateWithRetry(sequelize_web, 'Web', baseConfig);
};

module.exports = {
  sequelize,
  connectDB,
  connectDB_cms,
  sequelize_cms,
  connectDB_web,
  sequelize_web,
  buildBaseConfig,
  logDatabaseError
};
