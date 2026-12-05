const admin = require('firebase-admin');
const env = require('./env');

let messagingInstance = null;
let initialized = false;

const initFirebase = () => {
  if (initialized) {
    return messagingInstance;
  }
  initialized = true;

  try {
    let credentialConfig = null;

    if (env.firebase.serviceAccountJson) {
      const parsed = JSON.parse(env.firebase.serviceAccountJson);
      if (parsed.private_key) {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      credentialConfig = parsed;
    } else if (
      env.firebase.projectId &&
      env.firebase.clientEmail &&
      env.firebase.privateKey
    ) {
      credentialConfig = {
        projectId: env.firebase.projectId,
        clientEmail: env.firebase.clientEmail,
        privateKey: env.firebase.privateKey,
      };
    }

    if (!credentialConfig) {
      if (env.nodeEnv !== 'test') {
        console.log(
          '[Firebase] Service account credentials not configured yet. FCM tokens will be saved, and push delivery will activate once FIREBASE_* env vars are added.'
        );
      }
      return null;
    }

    const app = admin.apps.length
      ? admin.app()
      : admin.initializeApp({
          credential: admin.credential.cert(credentialConfig),
        });

    messagingInstance = app.messaging();
    console.log('[Firebase] Cloud Messaging initialized.');
    return messagingInstance;
  } catch (error) {
    console.error('[Firebase] Failed to initialize Firebase Admin:', error.message);
    return null;
  }
};

const getFirebaseMessaging = () => {
  return initFirebase();
};

module.exports = {
  initFirebase,
  getFirebaseMessaging,
};
