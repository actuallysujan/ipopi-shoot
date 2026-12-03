const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const sanitizeMongoUri = (rawUri) => {
  if (!rawUri) return '';
  let cleaned = rawUri.trim();
  // Strip accidental `MONGO_URI=` prefix if pasted into hosting dashboard value box
  if (cleaned.startsWith('MONGO_URI=')) {
    cleaned = cleaned.slice('MONGO_URI='.length).trim();
  }
  // Strip accidental surrounding single or double quotes
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  mongoUri: sanitizeMongoUri(process.env.MONGO_URI),
  mongoDbName: (process.env.MONGO_DB_NAME || 'ipopi_shoot').trim(),
  dnsServers: (process.env.DNS_SERVERS || '8.8.8.8,1.1.1.1')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: process.env.JWT_SECRET || 'dev_fallback_secret_change_in_env',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  superAdmin: {
    name: process.env.SUPER_ADMIN_NAME || 'Super Admin',
    email: process.env.SUPER_ADMIN_EMAIL || 'admin@ipopi.com',
    password: process.env.SUPER_ADMIN_PASSWORD || 'Admin@123456',
  },
};

module.exports = env;
