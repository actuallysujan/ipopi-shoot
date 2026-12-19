const { z } = require('zod');
const {
  ALL_ROLES,
  ALL_DESIGNATIONS,
  normalizeDesignation,
} = require('../constants/roles');
const { ALL_USER_PRESENCE_STATUSES } = require('../constants/calendar');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const designationField = z.preprocess(
  normalizeDesignation,
  z.enum(ALL_DESIGNATIONS, {
    error: `designation must be one of: ${ALL_DESIGNATIONS.join(', ')}`,
  })
);

const baseCreateUserBody = {
  name: z
    .string({ error: 'Name is required' })
    .trim()
    .min(2, 'Name must be at least 2 characters')
    .max(100, 'Name cannot exceed 100 characters'),
  email: z
    .string({ error: 'Email is required' })
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address'),
  password: z
    .string({ error: 'Password is required' })
    .min(6, 'Password must be at least 6 characters')
    .max(128, 'Password cannot exceed 128 characters'),
  phone: z
    .string()
    .trim()
    .min(7, 'Phone number must be at least 7 characters')
    .max(20, 'Phone number cannot exceed 20 characters')
    .optional(),
  designation: designationField.optional(),
};

const createHrSchema = z.object({
  body: z.object(baseCreateUserBody),
});

const createTeamLeaderSchema = z.object({
  body: z.object(baseCreateUserBody),
});

const createTeamMemberSchema = z.object({
  body: z.object({
    ...baseCreateUserBody,
    teamLeaderId: z
      .string()
      .trim()
      .regex(objectIdRegex, 'Invalid teamLeaderId format')
      .optional(),
  }),
});

const updateDesignationSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid user ID format'),
  }),
  body: z.object({
    designation: designationField,
  }),
});

const updateMyLocationSchema = z.object({
  body: z
    .object({
      locationName: z.string().trim().min(1).max(500).optional(),
      address: z.string().trim().min(1).max(500).optional(),
      latitude: z.coerce.number().min(-90).max(90).optional(),
      longitude: z.coerce.number().min(-180).max(180).optional(),
      status: z.enum(ALL_USER_PRESENCE_STATUSES).optional(),
      shootEventId: z
        .string()
        .trim()
        .regex(objectIdRegex, 'Invalid shootEventId format')
        .optional(),
    })
    .refine(
      (data) =>
        Boolean(
          data.locationName ||
            data.address ||
            data.status ||
            (data.latitude !== undefined && data.longitude !== undefined)
        ),
      {
        message:
          'Provide at least one of locationName (or address), latitude & longitude, or status.',
      }
    ),
});

const trackLocationsQuerySchema = z.object({
  query: z.object({
    role: z.enum(ALL_ROLES).optional(),
    designation: designationField.optional(),
    presenceStatus: z.enum(ALL_USER_PRESENCE_STATUSES).optional(),
    shootEventId: z
      .string()
      .regex(objectIdRegex, 'Invalid shootEventId format')
      .optional(),
  }),
});

const userIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid user ID format'),
  }),
});

const listUsersQuerySchema = z.object({
  query: z.object({
    role: z.enum(ALL_ROLES).optional(),
    designation: designationField.optional(),
    presenceStatus: z.enum(ALL_USER_PRESENCE_STATUSES).optional(),
    isActive: z.enum(['true', 'false']).optional(),
    teamLeaderId: z
      .string()
      .regex(objectIdRegex, 'Invalid teamLeaderId format')
      .optional(),
  }),
});

module.exports = {
  createHrSchema,
  createTeamLeaderSchema,
  createTeamMemberSchema,
  updateDesignationSchema,
  updateMyLocationSchema,
  trackLocationsQuerySchema,
  userIdParamSchema,
  listUsersQuerySchema,
};
