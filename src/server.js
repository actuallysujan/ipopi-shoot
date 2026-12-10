const app = require('./app');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { initFirebase } = require('./config/firebase');
const {
  startReminderScheduler,
  stopReminderScheduler,
} = require('./services/reminder.scheduler');

let server;

const startServer = async () => {
  try {
    env.validateRequiredEnv();
    await connectDB();
    initFirebase();
    startReminderScheduler();

    server = app.listen(env.port, () => {
      console.log(
        `[Server] Running in ${env.nodeEnv} mode on http://localhost:${env.port}`
      );
    });
  } catch (error) {
    console.error('[Server] Startup failed:', error.message);
    process.exit(1);
  }
};

const gracefulShutdown = async (signal) => {
  console.log(`\n[Server] ${signal} received. Shutting down gracefully...`);
  stopReminderScheduler();
  if (server) {
    server.close(async () => {
      await disconnectDB();
      console.log('[Server] Closed all connections.');
      process.exit(0);
    });
  } else {
    await disconnectDB();
    process.exit(0);
  }
};

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('unhandledRejection', (err) => {
  console.error('[Server] Unhandled Rejection:', err);
  gracefulShutdown('unhandledRejection');
});

startServer();
