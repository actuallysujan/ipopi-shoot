const mongoose = require('mongoose');
const env = require('../config/env');
const { ALL_DESIGNATIONS, DESIGNATIONS } = require('../constants/roles');
const {
  ALL_EXPENSE_CATEGORIES,
  EXPENSE_CATEGORIES,
  ALL_EXPENSE_STATUSES,
  EXPENSE_STATUSES,
} = require('../constants/expense');

const formatTimestampParts = (dateVal, timezone = env.defaultTimezone) => {
  if (!dateVal) return null;
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return null;

  try {
    const dateStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);

    const timeStr = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);

    const formatted = new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone,
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);

    return { date: dateStr, time: timeStr, formatted, timezone };
  } catch (_err) {
    const iso = d.toISOString();
    return {
      date: iso.slice(0, 10),
      time: iso.slice(11, 19),
      formatted: iso,
      timezone: 'UTC',
    };
  }
};

const billAttachmentSubSchema = new mongoose.Schema(
  {
    url: {
      type: String,
      required: true,
    },
    storagePath: {
      type: String,
      required: true,
    },
    fileName: {
      type: String,
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    sizeBytes: {
      type: Number,
      required: true,
    },
    uploadedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const expenseSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    userDesignation: {
      type: String,
      enum: ALL_DESIGNATIONS,
      default: DESIGNATIONS.OTHER,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Expense title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
      default: '',
    },
    category: {
      type: String,
      enum: ALL_EXPENSE_CATEGORIES,
      default: EXPENSE_CATEGORIES.OTHER,
      index: true,
    },
    amount: {
      type: Number,
      required: [true, 'Expense amount is required'],
      min: [0.01, 'Amount must be greater than 0'],
    },
    currency: {
      type: String,
      trim: true,
      uppercase: true,
      default: () => env.expenses.defaultCurrency,
    },
    expenseDate: {
      type: Date,
      required: [true, 'Expense date and time is required'],
      index: true,
    },
    timezone: {
      type: String,
      trim: true,
      default: () => env.defaultTimezone,
    },
    shootEvent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CalendarEvent',
      default: null,
      index: true,
    },
    bills: {
      type: [billAttachmentSubSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length >= 1,
        message: 'At least one bill photograph is required to submit an expense.',
      },
    },
    status: {
      type: String,
      enum: ALL_EXPENSE_STATUSES,
      default: EXPENSE_STATUSES.PENDING,
      index: true,
    },
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewComment: {
      type: String,
      trim: true,
      maxlength: [1000, 'Review comment cannot exceed 1000 characters'],
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        const tz = ret.timezone || env.defaultTimezone;
        ret.expenseDateTime = formatTimestampParts(ret.expenseDate, tz);
        ret.submittedDateTime = formatTimestampParts(ret.submittedAt, tz);
        ret.reviewedDateTime = ret.reviewedAt
          ? formatTimestampParts(ret.reviewedAt, tz)
          : null;
        return ret;
      },
    },
  }
);

expenseSchema.index({ user: 1, status: 1, expenseDate: -1 });
expenseSchema.index({ userDesignation: 1, status: 1, expenseDate: -1 });
expenseSchema.index({ status: 1, submittedAt: -1 });

const Expense = mongoose.model('Expense', expenseSchema);

module.exports = Expense;
