const express = require('express');
const notificationController = require('../controllers/notification.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const validate = require('../middlewares/validate.middleware');
const {
  saveFcmTokenSchema,
  removeFcmTokenSchema,
  listNotificationsSchema,
  notificationIdParamSchema,
} = require('../validators/notification.validator');

const router = express.Router();

// All notification & FCM token routes require authentication (all 3 roles allowed)
router.use(authenticate);

// Save or update frontend FCM token
router.post(
  '/fcm-token',
  validate(saveFcmTokenSchema),
  notificationController.saveFcmToken
);

// Remove FCM token (e.g. on logout)
router.delete(
  '/fcm-token',
  validate(removeFcmTokenSchema),
  notificationController.deleteFcmToken
);

// List registered push devices for logged-in user
router.get('/devices', notificationController.listRegisteredDevices);

// Trigger a test push notification to logged-in user
router.post('/test-push', notificationController.sendTestPush);

// List logged-in user's notifications
router.get(
  '/',
  validate(listNotificationsSchema),
  notificationController.listMyNotifications
);

// Mark all notifications as read
router.patch('/read-all', notificationController.markAllNotificationsRead);

// Mark a single notification as read
router.patch(
  '/:id/read',
  validate(notificationIdParamSchema),
  notificationController.markNotificationRead
);

module.exports = router;
