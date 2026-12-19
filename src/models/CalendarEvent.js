const mongoose = require('mongoose');
const env = require('../config/env');
const {
  ALL_EVENT_TYPES,
  EVENT_TYPES,
  ALL_EVENT_STATUSES,
  EVENT_STATUSES,
  ALL_EVENT_PRIORITIES,
  EVENT_PRIORITIES,
  ALL_USER_PRESENCE_STATUSES,
  USER_PRESENCE_STATUSES,
} = require('../constants/calendar');

const sitePhotoSubSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    storagePath: { type: String, required: true },
    fileName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const siteCheckInSubSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    locationName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 500,
    },
    latitude: {
      type: Number,
      min: -90,
      max: 90,
      default: null,
    },
    longitude: {
      type: Number,
      min: -180,
      max: 180,
      default: null,
    },
    mapsUrl: {
      type: String,
      default: null,
    },
    status: {
      type: String,
      enum: ALL_USER_PRESENCE_STATUSES,
      default: USER_PRESENCE_STATUSES.ON_SITE,
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    photos: {
      type: [sitePhotoSubSchema],
      default: [],
    },
    checkedInAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const reminderSubSchema = new mongoose.Schema(
  {
    minutesBefore: {
      type: Number,
      required: true,
      min: 0,
    },
    triggerAt: {
      type: Date,
      required: true,
    },
    sent: {
      type: Boolean,
      default: false,
    },
    sentAt: {
      type: Date,
      default: null,
    },
  },
  { _id: true }
);

const calendarEventSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Event title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
      default: '',
    },
    eventType: {
      type: String,
      enum: ALL_EVENT_TYPES,
      default: EVENT_TYPES.SHOOT,
      index: true,
    },
    status: {
      type: String,
      enum: ALL_EVENT_STATUSES,
      default: EVENT_STATUSES.SCHEDULED,
      index: true,
    },
    priority: {
      type: String,
      enum: ALL_EVENT_PRIORITIES,
      default: EVENT_PRIORITIES.MEDIUM,
    },
    startAt: {
      type: Date,
      required: [true, 'Event start date/time (startAt) is required'],
      index: true,
    },
    endAt: {
      type: Date,
      required: [true, 'Event end date/time (endAt) is required'],
      index: true,
    },
    isAllDay: {
      type: Boolean,
      default: false,
    },
    timezone: {
      type: String,
      trim: true,
      default: () => env.defaultTimezone,
    },
    location: {
      type: String,
      trim: true,
      maxlength: [500, 'Location cannot exceed 500 characters'],
      default: null,
    },
    color: {
      type: String,
      trim: true,
      default: '#4285F4',
    },
    clientName: {
      type: String,
      trim: true,
      maxlength: [150, 'Client name cannot exceed 150 characters'],
      default: null,
    },
    clientPhone: {
      type: String,
      trim: true,
      maxlength: [30, 'Client phone cannot exceed 30 characters'],
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    assignees: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    reminders: {
      type: [reminderSubSchema],
      default: [],
    },
    siteCheckIns: {
      type: [siteCheckInSubSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

// Compound indexes for calendar date-range views and background reminder polling
calendarEventSchema.index({ startAt: 1, endAt: 1 });
calendarEventSchema.index({ assignees: 1, startAt: 1 });
calendarEventSchema.index({
  status: 1,
  'reminders.sent': 1,
  'reminders.triggerAt': 1,
});

const CalendarEvent = mongoose.model('CalendarEvent', calendarEventSchema);

module.exports = CalendarEvent;
