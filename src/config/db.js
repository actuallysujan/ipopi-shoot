const dns = require('dns');
const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

/**
 * On Windows, Node.js c-ares DNS resolver can default to 127.0.0.1 when only
 * IPv6/router stub resolvers are configured, causing `querySrv ECONNREFUSED`
 * on `mongodb+srv://` URIs. Fall back to public DNS resolvers when loopback is detected.
 */
const ensureSrvDnsResolution = (uri) => {
  if (!uri.startsWith('mongodb+srv://')) {
    return;
  }

  const currentServers = dns.getServers();
  const onlyLoopback =
    currentServers.length === 0 ||
    currentServers.every((srv) => srv === '127.0.0.1' || srv === '::1');

  if (onlyLoopback && env.dnsServers.length > 0) {
    dns.setServers(env.dnsServers);
  }
};

const hasExplicitDbInUri = (uri) => {
  const withoutScheme = uri.replace(/^mongodb(\+srv)?:\/\//, '');
  const slashIndex = withoutScheme.indexOf('/');
  if (slashIndex === -1) return false;
  const pathPart = withoutScheme.slice(slashIndex + 1).split('?')[0].trim();
  return pathPart.length > 0;
};

const connectDB = async () => {
  if (!env.mongoUri) {
    throw new Error(
      'MONGO_URI is not defined in your .env file. Please add your MongoDB connection string to .env and restart the server.'
    );
  }

  if (
    !env.mongoUri.startsWith('mongodb://') &&
    !env.mongoUri.startsWith('mongodb+srv://')
  ) {
    throw new Error(
      `MONGO_URI is invalid (received ${env.mongoUri.length} characters, does not start with "mongodb://" or "mongodb+srv://"). Check the MONGO_URI value in your hosting dashboard.`
    );
  }

  ensureSrvDnsResolution(env.mongoUri);

  mongoose.connection.on('connected', () => {
    console.log(
      `[MongoDB] Connected: ${mongoose.connection.host} (db: ${mongoose.connection.name})`
    );
  });

  mongoose.connection.on('error', (err) => {
    console.error('[MongoDB] Connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('[MongoDB] Disconnected');
  });

  const connectOptions = {
    autoIndex: env.nodeEnv !== 'production',
  };

  if (!hasExplicitDbInUri(env.mongoUri) && env.mongoDbName) {
    connectOptions.dbName = env.mongoDbName;
  }

  await mongoose.connect(env.mongoUri, connectOptions);
};

const disconnectDB = async () => {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
};

module.exports = { connectDB, disconnectDB };
