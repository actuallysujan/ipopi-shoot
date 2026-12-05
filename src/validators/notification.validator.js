const { z } = require('zod');
const { DEVICE_PLATFORMS } = require('../constants/calendar');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const saveFcmTokenSchema = z.object({
  body: z
    .object({
      token: z.string().trim().min(10, 'Invalid FCM token').optional(),
      fcmToken: z.string().trim().min(10, 'Invalid FCM token').optional(),
      platform: z.enum(DEVICE_PLATFORMS).optional().default('web'),
      deviceId: z.string().trim().max(200).optional(),
      deviceName: z.string().trim().max(200).optional(),
    })
    .refine((data) => Boolean(data.token || data.fcmToken), {
      message: 'Please provide `fcmToken` (or `token`) in the request body.',
      path: ['fcmToken'],
    }),
});

const removeFcmTokenSchema = z.object({
  body: z
    .object({
      token: z.string().trim().min(1, 'Token is required').optional(),
      fcmToken: z.string().trim().min(1, 'Token is required').optional(),
    })
    .refine((data) => Boolean(data.token || data.fcmToken), {
      message: 'Please provide `fcmToken` (or `token`) to remove.',
      path: ['fcmToken'],
    }),
});

const listNotificationsSchema = z.object({
  query: z.object({
    unreadOnly: z.enum(['true', 'false']).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(30),
  }),
});

const notificationIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid notification ID format'),
  }),
});

module.exports = {
  saveFcmTokenSchema,
  removeFcmTokenSchema,
  listNotificationsSchema,
  notificationIdParamSchema,
};
