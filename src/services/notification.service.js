const User = require('../models/User');
const Notification = require('../models/Notification');
const { getFirebaseMessaging } = require('../config/firebase');

const MAX_TOKENS_PER_USER = 10;

const STALE_TOKEN_ERROR_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

const registerFcmToken = async (
  userId,
  { token, platform = 'web', deviceId = null, deviceName = null }
) => {
  // Ensure this exact FCM token is not attached to a previous user on the same device
  await User.updateMany(
    { _id: { $ne: userId }, 'fcmTokens.token': token },
    { $pull: { fcmTokens: { token } } }
  );

  const user = await User.findById(userId);
  const now = new Date();

  const existingIndex = user.fcmTokens.findIndex(
    (item) =>
      item.token === token ||
      (deviceId && item.deviceId && item.deviceId === deviceId)
  );

  if (existingIndex >= 0) {
    user.fcmTokens[existingIndex] = {
      token,
      platform,
      deviceId: deviceId || user.fcmTokens[existingIndex].deviceId || null,
      deviceName: deviceName || user.fcmTokens[existingIndex].deviceName || null,
      updatedAt: now,
    };
  } else {
    user.fcmTokens.push({
      token,
      platform,
      deviceId: deviceId || null,
      deviceName: deviceName || null,
      updatedAt: now,
    });
  }

  // Keep only the most recent devices per user
  if (user.fcmTokens.length > MAX_TOKENS_PER_USER) {
    user.fcmTokens.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
    user.fcmTokens = user.fcmTokens.slice(0, MAX_TOKENS_PER_USER);
  }

  await user.save();

  return {
    tokenCount: user.fcmTokens.length,
    devices: user.fcmTokens.map((d) => ({
      platform: d.platform,
      deviceId: d.deviceId,
      deviceName: d.deviceName,
      updatedAt: d.updatedAt,
    })),
  };
};

const removeFcmToken = async (userId, token) => {
  await User.updateOne(
    { _id: userId },
    { $pull: { fcmTokens: { token } } }
  );
};

const stringifyDataPayload = (obj = {}) => {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined && value !== null) {
      result[key] = typeof value === 'string' ? value : JSON.stringify(value);
    }
  }
  return result;
};

const sendNotificationToUsers = async (
  userIds,
  {
    title,
    body,
    type = 'event_reminder',
    eventId = null,
    expenseId = null,
    data = {},
  }
) => {
  const uniqueIds = [
    ...new Set(
      (userIds || []).filter(Boolean).map((id) => id.toString())
    ),
  ];

  if (uniqueIds.length === 0) {
    return { recipientCount: 0, pushSentCount: 0 };
  }

  const users = await User.find({
    _id: { $in: uniqueIds },
    isActive: true,
  }).select('_id fcmTokens');

  if (users.length === 0) {
    return { recipientCount: 0, pushSentCount: 0 };
  }

  // Persist in-app notifications for all active recipients
  const notificationDocs = await Notification.insertMany(
    users.map((u) => ({
      recipient: u._id,
      title,
      body,
      type,
      event: eventId || null,
      expense: expenseId || null,
      data,
      pushDelivered: false,
    }))
  );

  // Collect all unique FCM tokens
  const allTokens = [
    ...new Set(
      users.flatMap((u) => (u.fcmTokens || []).map((t) => t.token)).filter(Boolean)
    ),
  ];

  const messaging = getFirebaseMessaging();
  if (!messaging || allTokens.length === 0) {
    return {
      recipientCount: users.length,
      tokenCount: allTokens.length,
      pushSentCount: 0,
      firebaseConfigured: Boolean(messaging),
    };
  }

  const stringData = stringifyDataPayload({
    type,
    ...(eventId ? { eventId: eventId.toString() } : {}),
    ...(expenseId ? { expenseId: expenseId.toString() } : {}),
    ...data,
  });

  let pushSentCount = 0;
  const staleTokens = [];

  // FCM multicast accepts up to 500 tokens per batch
  for (let i = 0; i < allTokens.length; i += 500) {
    const chunk = allTokens.slice(i, i + 500);
    try {
      const response = await messaging.sendEachForMulticast({
        tokens: chunk,
        notification: { title, body },
        data: stringData,
      });

      pushSentCount += response.successCount;

      response.responses.forEach((res, idx) => {
        if (!res.success && res.error && STALE_TOKEN_ERROR_CODES.has(res.error.code)) {
          staleTokens.push(chunk[idx]);
        }
      });
    } catch (error) {
      console.error('[FCM] Multicast send failed:', error.message);
    }
  }

  if (pushSentCount > 0 && notificationDocs.length > 0) {
    await Notification.updateMany(
      { _id: { $in: notificationDocs.map((d) => d._id) } },
      { $set: { pushDelivered: true } }
    );
  }

  // Prune dead/unregistered tokens automatically
  if (staleTokens.length > 0) {
    await User.updateMany(
      { 'fcmTokens.token': { $in: staleTokens } },
      { $pull: { fcmTokens: { token: { $in: staleTokens } } } }
    );
  }

  return {
    recipientCount: users.length,
    tokenCount: allTokens.length,
    pushSentCount,
    firebaseConfigured: true,
  };
};

module.exports = {
  registerFcmToken,
  removeFcmToken,
  sendNotificationToUsers,
};
