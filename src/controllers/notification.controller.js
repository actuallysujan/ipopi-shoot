const Notification = require('../models/Notification');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const {
  registerFcmToken,
  removeFcmToken,
  sendNotificationToUsers,
} = require('../services/notification.service');

const saveFcmToken = async (req, res) => {
  const resolvedToken = req.body.fcmToken || req.body.token;
  const { platform, deviceId, deviceName } = req.body;

  const result = await registerFcmToken(req.user._id, {
    token: resolvedToken,
    platform,
    deviceId,
    deviceName,
  });

  res.status(200).json({
    success: true,
    message: 'FCM token saved successfully',
    data: result,
  });
};

const deleteFcmToken = async (req, res) => {
  const resolvedToken = req.body.fcmToken || req.body.token;

  await removeFcmToken(req.user._id, resolvedToken);

  res.status(200).json({
    success: true,
    message: 'FCM token removed successfully',
  });
};

const listRegisteredDevices = async (req, res) => {
  const user = await User.findById(req.user._id).select('fcmTokens');
  const devices = (user?.fcmTokens || []).map((item) => ({
    platform: item.platform,
    deviceId: item.deviceId,
    deviceName: item.deviceName,
    tokenPreview:
      item.token.length > 16
        ? `${item.token.slice(0, 8)}...${item.token.slice(-6)}`
        : '***',
    updatedAt: item.updatedAt,
  }));

  res.status(200).json({
    success: true,
    count: devices.length,
    data: { devices },
  });
};

const sendTestPush = async (req, res) => {
  const result = await sendNotificationToUsers([req.user._id], {
    title: 'IPOPI Shoot Test Notification',
    body: `Hello ${req.user.name}, push notifications are connected for your account!`,
    type: 'test',
    data: { timestamp: new Date().toISOString() },
  });

  res.status(200).json({
    success: true,
    message: result.firebaseConfigured
      ? 'Test notification processed'
      : 'In-app notification saved (Firebase service account credentials not configured on server yet)',
    data: result,
  });
};

const listMyNotifications = async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 30;
  const skip = (page - 1) * limit;

  const filter = { recipient: req.user._id };
  if (query.unreadOnly === 'true') {
    filter.isRead = false;
  }

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(filter)
      .populate('event', 'title eventType startAt endAt location status color')
      .populate('expense', 'title amount currency status category expenseDate')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipient: req.user._id, isRead: false }),
  ]);

  res.status(200).json({
    success: true,
    data: {
      notifications,
      unreadCount,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
};

const markNotificationRead = async (req, res) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { $set: { isRead: true, readAt: new Date() } },
    { new: true }
  );

  if (!notification) {
    throw new ApiError(404, 'Notification not found.');
  }

  res.status(200).json({
    success: true,
    message: 'Notification marked as read',
    data: { notification },
  });
};

const markAllNotificationsRead = async (req, res) => {
  const result = await Notification.updateMany(
    { recipient: req.user._id, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );

  res.status(200).json({
    success: true,
    message: 'All notifications marked as read',
    data: { updatedCount: result.modifiedCount },
  });
};

module.exports = {
  saveFcmToken,
  deleteFcmToken,
  listRegisteredDevices,
  sendTestPush,
  listMyNotifications,
  markNotificationRead,
  markAllNotificationsRead,
};
