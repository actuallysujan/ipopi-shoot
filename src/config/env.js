const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const sanitizeMongoUri = (rawUri) => {
  if (!rawUri) return '';
  let cleaned = rawUri.trim();
  if (cleaned.startsWith('MONGO_URI=')) {
    cleaned = cleaned.slice('MONGO_URI='.length).trim();
  }
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
};

// Also read Render Secret File `/etc/secrets/JWT_SECRET` if configured there
const resolveJwtSecret = () => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim()) {
    return process.env.JWT_SECRET.trim();
  }
  try {
    if (fs.existsSync('/etc/secrets/JWT_SECRET')) {
      const secretFromFile = fs.readFileSync('/etc/secrets/JWT_SECRET', 'utf8').trim();
      if (secretFromFile) return secretFromFile;
    }
  } catch (_err) {
    // Ignore filesystem errors
  }
  return 'dev_fallback_secret_change_in_env';
};

// Normalize SUPABASE_URL to origin only (strips accidental `/rest/v1/` or trailing paths)
const sanitizeSupabaseUrl = (rawUrl) => {
  if (!rawUrl) return '';
  let cleaned = rawUrl.trim().replace(/^["']|["']$/g, '');
  if (!cleaned) return '';
  try {
    return new URL(cleaned).origin;
  } catch (_err) {
    return cleaned.replace(/\/+$/, '');
  }
};

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  bodyLimit: '1mb',
  defaultTimezone: 'Asia/Kolkata',
  mongoUri: sanitizeMongoUri(process.env.MONGO_URI),
  mongoDbName: (process.env.MONGO_DB_NAME || 'ipopi_shoot').trim(),
  dnsServers: (process.env.DNS_SERVERS || '8.8.8.8,1.1.1.1')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  bcryptSaltRounds: 12,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  apiRateLimitWindowMs: 15 * 60 * 1000,
  apiRateLimitMax: 300,
  loginRateLimitWindowMs: 15 * 60 * 1000,
  loginRateLimitMax: 20,
  superAdmin: {
    name: process.env.SUPER_ADMIN_NAME || 'Super Admin',
    email: process.env.SUPER_ADMIN_EMAIL || 'admin@ipopi.com',
    password: process.env.SUPER_ADMIN_PASSWORD || 'Admin@123456',
  },
  firebase: {
    serviceAccountJson: (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim(),
    projectId: (process.env.FIREBASE_PROJECT_ID || '').trim(),
    clientEmail: (process.env.FIREBASE_CLIENT_EMAIL || '').trim(),
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '')
      .replace(/^["']|["']$/g, '')
      .replace(/\\n/g, '\n')
      .trim(),
  },
  reminderPollIntervalMs: Number(process.env.REMINDER_POLL_INTERVAL_MS) || 60000,
  supabase: {
    url: sanitizeSupabaseUrl(process.env.SUPABASE_URL),
    serviceRoleKey: (process.env.SUPABASE_SERVICE_ROLE_KEY || '')
      .trim()
      .replace(/^["']|["']$/g, ''),
    expenseBucket: (process.env.SUPABASE_EXPENSE_BUCKET || 'expense-bills').trim(),
    bucketPublic: true,
    signedUrlExpiresIn: 3600,
  },
  expenses: {
    maxBillFileSizeMb: 10,
    maxBillsPerExpense: 5,
    defaultCurrency: 'INR',
  },
};

module.exports = env;
