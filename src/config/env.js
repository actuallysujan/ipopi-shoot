const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env'), quiet: true });

const sanitizeEnvValue = (rawValue, keyPrefix = '') => {
  if (!rawValue) return '';
  let cleaned = rawValue.trim();
  if (keyPrefix && cleaned.startsWith(`${keyPrefix}=`)) {
    cleaned = cleaned.slice(keyPrefix.length + 1).trim();
  }
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
};

const env = {
  nodeEnv: (process.env.NODE_ENV || 'development').trim(),
  port: Number(process.env.PORT) || 5000,
  bodyLimit: (process.env.BODY_LIMIT || '1mb').trim(),
  defaultTimezone: (process.env.DEFAULT_TIMEZONE || 'Asia/Kolkata').trim(),

  // Database
  mongoUri: sanitizeEnvValue(process.env.MONGO_URI, 'MONGO_URI'),
  mongoDbName: sanitizeEnvValue(process.env.MONGO_DB_NAME, 'MONGO_DB_NAME') || 'ipopi_shoot',
  dnsServers: (process.env.DNS_SERVERS || '8.8.8.8,1.1.1.1')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),

  // Auth & Crypto (no hardcoded secret fallbacks in source code)
  jwtSecret: sanitizeEnvValue(process.env.JWT_SECRET, 'JWT_SECRET'),
  jwtExpiresIn: (process.env.JWT_EXPIRES_IN || '7d').trim(),
  bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS) || 12,

  // CORS & Rate Limits
  corsOrigin: (process.env.CORS_ORIGIN || '*').trim(),
  apiRateLimitWindowMs: Number(process.env.API_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  apiRateLimitMax: Number(process.env.API_RATE_LIMIT_MAX) || 300,
  loginRateLimitWindowMs: Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  loginRateLimitMax: Number(process.env.LOGIN_RATE_LIMIT_MAX) || 20,

  // Seed credentials (must come strictly from .env, never hardcoded in code)
  superAdmin: {
    name: (process.env.SUPER_ADMIN_NAME || 'Super Admin').trim(),
    email: (process.env.SUPER_ADMIN_EMAIL || '').trim(),
    password: process.env.SUPER_ADMIN_PASSWORD || '',
  },

  // Firebase Cloud Messaging
  firebase: {
    serviceAccountJson: (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim(),
    projectId: (process.env.FIREBASE_PROJECT_ID || '').trim(),
    clientEmail: (process.env.FIREBASE_CLIENT_EMAIL || '').trim(),
    privateKey: (process.env.FIREBASE_PRIVATE_KEY || '')
      .replace(/^["']|["']$/g, '')
      .replace(/\\n/g, '\n')
      .trim(),
  },

  // Scheduler
  reminderPollIntervalMs: Number(process.env.REMINDER_POLL_INTERVAL_MS) || 60000,

  // Supabase Storage (for Expense Bill Photographs)
  supabase: {
    url: sanitizeEnvValue(process.env.SUPABASE_URL, 'SUPABASE_URL'),
    serviceRoleKey: sanitizeEnvValue(
      process.env.SUPABASE_SERVICE_ROLE_KEY,
      'SUPABASE_SERVICE_ROLE_KEY'
    ),
    expenseBucket:
      sanitizeEnvValue(
        process.env.SUPABASE_EXPENSE_BUCKET,
        'SUPABASE_EXPENSE_BUCKET'
      ) || 'expense-bills',
    bucketPublic:
      (process.env.SUPABASE_BUCKET_PUBLIC || 'true').trim().toLowerCase() !==
      'false',
    signedUrlExpiresIn:
      Number(process.env.SUPABASE_SIGNED_URL_EXPIRES_IN) || 3600,
  },

  // Expense Settings
  expenses: {
    maxBillFileSizeMb: Number(process.env.MAX_BILL_FILE_SIZE_MB) || 10,
    maxBillsPerExpense: Number(process.env.MAX_BILLS_PER_EXPENSE) || 5,
    defaultCurrency: (process.env.DEFAULT_CURRENCY || 'INR').trim().toUpperCase(),
  },
};

const validateRequiredEnv = () => {
  const missing = [];
  if (!env.mongoUri) missing.push('MONGO_URI');
  if (!env.jwtSecret) missing.push('JWT_SECRET');

  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(', ')}. Configure them in .env or your hosting dashboard.`
    );
  }

  if (env.jwtSecret.length < 16) {
    throw new Error('JWT_SECRET must be at least 16 characters long.');
  }
};

module.exports = {
  ...env,
  validateRequiredEnv,
};
