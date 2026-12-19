const { z } = require('zod');
const env = require('../config/env');
const {
  ALL_DESIGNATIONS,
  normalizeDesignation,
} = require('../constants/roles');
const {
  ALL_EXPENSE_CATEGORIES,
  ALL_EXPENSE_STATUSES,
} = require('../constants/expense');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;
const dateOnlyRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeOnlyRegex = /^\d{2}:\d{2}(:\d{2})?$/;

const designationField = z.preprocess(
  normalizeDesignation,
  z.enum(ALL_DESIGNATIONS, {
    error: `designation must be one of: ${ALL_DESIGNATIONS.join(', ')}`,
  })
);

const createExpenseSchema = z.object({
  body: z.object({
    title: z
      .string({ error: 'Title is required' })
      .trim()
      .min(2, 'Title must be at least 2 characters')
      .max(200, 'Title cannot exceed 200 characters'),
    description: z.string().trim().max(2000).optional().default(''),
    category: z.enum(ALL_EXPENSE_CATEGORIES).optional().default('other'),
    amount: z.coerce
      .number({ error: 'Valid numeric amount is required' })
      .positive('Amount must be greater than 0'),
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .min(3)
      .max(5)
      .optional()
      .default(env.expenses.defaultCurrency),
    expenseDate: z
      .string()
      .trim()
      .refine((val) => !Number.isNaN(Date.parse(val)), {
        message: 'expenseDate must be a valid ISO 8601 date/time string',
      })
      .optional(),
    date: z
      .string()
      .trim()
      .regex(dateOnlyRegex, 'date must be in YYYY-MM-DD format')
      .optional(),
    time: z
      .string()
      .trim()
      .regex(timeOnlyRegex, 'time must be in HH:MM or HH:MM:SS (24h) format')
      .optional(),
    timezone: z
      .string()
      .trim()
      .max(100)
      .optional()
      .default(env.defaultTimezone),
    shootEventId: z
      .string()
      .trim()
      .regex(objectIdRegex, 'Invalid shootEventId format')
      .optional(),
    designation: designationField.optional(),
  }),
});

const updateExpenseSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid expense ID format'),
  }),
  body: z.object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(2000).optional(),
    category: z.enum(ALL_EXPENSE_CATEGORIES).optional(),
    amount: z.coerce.number().positive('Amount must be greater than 0').optional(),
    currency: z.string().trim().toUpperCase().min(3).max(5).optional(),
    expenseDate: z
      .string()
      .trim()
      .refine((val) => !Number.isNaN(Date.parse(val)), {
        message: 'expenseDate must be a valid ISO 8601 date/time string',
      })
      .optional(),
    date: z
      .string()
      .trim()
      .regex(dateOnlyRegex, 'date must be in YYYY-MM-DD format')
      .optional(),
    time: z
      .string()
      .trim()
      .regex(timeOnlyRegex, 'time must be in HH:MM or HH:MM:SS (24h) format')
      .optional(),
    timezone: z.string().trim().max(100).optional(),
    shootEventId: z
      .string()
      .trim()
      .regex(objectIdRegex, 'Invalid shootEventId format')
      .nullable()
      .optional(),
    replaceBills: z.enum(['true', 'false']).optional(),
  }),
});

const approveExpenseSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid expense ID format'),
  }),
  body: z
    .object({
      comment: z.string().trim().max(1000).optional(),
    })
    .optional()
    .default({}),
});

const rejectExpenseSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid expense ID format'),
  }),
  body: z
    .object({
      reason: z.string().trim().min(2).max(1000).optional(),
      comment: z.string().trim().min(2).max(1000).optional(),
    })
    .refine((data) => Boolean(data.reason || data.comment), {
      message: 'Please provide a rejection `reason` (or `comment`).',
      path: ['reason'],
    }),
});

const expenseIdParamSchema = z.object({
  params: z.object({
    id: z.string().regex(objectIdRegex, 'Invalid expense ID format'),
  }),
});

const userExpenseParamSchema = z.object({
  params: z.object({
    userId: z.string().regex(objectIdRegex, 'Invalid userId format'),
  }),
  query: z.object({
    status: z.enum(ALL_EXPENSE_STATUSES).optional(),
    category: z.enum(ALL_EXPENSE_CATEGORIES).optional(),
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
  }),
});

const listExpensesQuerySchema = z.object({
  query: z.object({
    status: z.enum(ALL_EXPENSE_STATUSES).optional(),
    category: z.enum(ALL_EXPENSE_CATEGORIES).optional(),
    designation: designationField.optional(),
    userId: z.string().regex(objectIdRegex, 'Invalid userId format').optional(),
    shootEventId: z
      .string()
      .regex(objectIdRegex, 'Invalid shootEventId format')
      .optional(),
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
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(30),
  }),
});

module.exports = {
  createExpenseSchema,
  updateExpenseSchema,
  approveExpenseSchema,
  rejectExpenseSchema,
  expenseIdParamSchema,
  userExpenseParamSchema,
  listExpensesQuerySchema,
};
