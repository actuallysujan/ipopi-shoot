const { z } = require('zod');
const env = require('../config/env');
const {
  ALL_EVENT_TYPES,
  ALL_EVENT_STATUSES,
  ALL_EVENT_PRIORITIES,
  ALL_USER_PRESENCE_STATUSES,
} = require('../constants/calendar');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const hexColorRegex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

const isoDateField = (fieldName) =>
  z
    .string({ error: `${fieldName} is required` })
    .refine((val) => !Number.isNaN(Date.parse(val)), {
      message: `${fieldName} must be a valid ISO 8601 date/time string`,
    });

// Accept reminders either as numbers `[1440, 60]` or objects `[{ minutesBefore: 1440 }]`
const reminderInputItem = z.union([
  z.number().int().min(0).max(43200),
  z
    .object({
      minutesBefore: z.number().int().min(0).max(43200),
    })
    .transform((obj) => obj.minutesBefore),
]);

const createEventSchema = z.object({
  body: z
    .object({
      title: z
        .string({ error: 'Title is required' })
        .trim()
        .min(1, 'Title is required')
        .max(200, 'Title cannot exceed 200 characters'),
      description: z.string().trim().max(2000).optional().default(''),
      eventType: z.enum(ALL_EVENT_TYPES).optional().default('shoot'),
      status: z.enum(ALL_EVENT_STATUSES).optional().default('scheduled'),
      priority: z.enum(ALL_EVENT_PRIORITIES).optional().default('medium'),
      startAt: isoDateField('startAt'),
      endAt: isoDateField('endAt').optional(),
      isAllDay: z.boolean().optional().default(false),
      timezone: z.string().trim().max(100).optional().default(env.defaultTimezone),
      location: z.string().trim().max(500).nullable().optional(),
      color: z
        .string()
        .trim()
        .regex(hexColorRegex, 'Color must be a valid hex code (e.g. #4285F4)')
        .optional()
        .default('#4285F4'),
      clientName: z.string().trim().max(150).nullable().optional(),
      clientPhone: z.string().trim().max(30).nullable().optional(),
      assignees: z
        .array(z.string().regex(objectIdRegex, 'Invalid assignee user ID'))
        .optional(),
      reminders: z.array(reminderInputItem).max(10).optional(),
    })
    .refine(
      (data) => {
        if (!data.endAt) return true;
        return new Date(data.endAt) >= new Date(data.startAt);
      },
      {
        message: 'endAt must be greater than or equal to startAt',
        path: ['endAt'],
      }
    ),
});

const updateEventSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid event ID format'),
  }),
  body: z.object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    eventType: z.enum(ALL_EVENT_TYPES).optional(),
    status: z.enum(ALL_EVENT_STATUSES).optional(),
    priority: z.enum(ALL_EVENT_PRIORITIES).optional(),
    startAt: isoDateField('startAt').optional(),
    endAt: isoDateField('endAt').optional(),
    isAllDay: z.boolean().optional(),
    timezone: z.string().trim().max(100).optional(),
    location: z.string().trim().max(500).nullable().optional(),
    color: z
      .string()
      .trim()
      .regex(hexColorRegex, 'Color must be a valid hex code (e.g. #4285F4)')
      .optional(),
    clientName: z.string().trim().max(150).nullable().optional(),
    clientPhone: z.string().trim().max(30).nullable().optional(),
    assignees: z
      .array(z.string().regex(objectIdRegex, 'Invalid assignee user ID'))
      .optional(),
    reminders: z.array(reminderInputItem).max(10).optional(),
  }),
});

const updateEventStatusSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid event ID format'),
  }),
  body: z.object({
    status: z.enum(ALL_EVENT_STATUSES, {
      error: `Status must be one of: ${ALL_EVENT_STATUSES.join(', ')}`,
    }),
  }),
});

const eventIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid event ID format'),
  }),
});

const listEventsQuerySchema = z.object({
  query: z.object({
    from: z
      .string()
      .refine((val) => !Number.isNaN(Date.parse(val)), {
        message: 'from must be a valid ISO date',
      })
      .optional(),
    to: z
      .string()
      .refine((val) => !Number.isNaN(Date.parse(val)), {
        message: 'to must be a valid ISO date',
      })
      .optional(),
    eventType: z.enum(ALL_EVENT_TYPES).optional(),
    status: z.enum(ALL_EVENT_STATUSES).optional(),
    priority: z.enum(ALL_EVENT_PRIORITIES).optional(),
    assigneeId: z.string().regex(objectIdRegex, 'Invalid assigneeId').optional(),
    search: z.string().trim().max(100).optional(),
  }),
});

const siteCheckInSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid event ID format'),
  }),
  body: z
    .object({
      locationName: z.string().trim().min(1).max(500).optional(),
      location: z.string().trim().min(1).max(500).optional(),
      address: z.string().trim().min(1).max(500).optional(),
      latitude: z.coerce.number().min(-90).max(90).optional(),
      longitude: z.coerce.number().min(-180).max(180).optional(),
      status: z.enum(ALL_USER_PRESENCE_STATUSES).optional().default('on_site'),
      notes: z.string().trim().max(1000).optional().default(''),
    })
    .refine(
      (data) => Boolean(data.locationName || data.location || data.address),
      {
        message:
          'Shoot site location is required (send `locationName`, `location`, or `address`).',
        path: ['locationName'],
      }
    ),
});

module.exports = {
  createEventSchema,
  updateEventSchema,
  updateEventStatusSchema,
  siteCheckInSchema,
  eventIdParamSchema,
  listEventsQuerySchema,
};
