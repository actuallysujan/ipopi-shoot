const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const env = require('../config/env');
const {
  ALL_ROLES,
  ROLES,
  ALL_DESIGNATIONS,
  DESIGNATIONS,
} = require('../constants/roles');
const {
  DEVICE_PLATFORMS,
  ALL_USER_PRESENCE_STATUSES,
  USER_PRESENCE_STATUSES,
} = require('../constants/calendar');

const fcmTokenSubSchema = new mongoose.Schema(
  {
    token: {
      type: String,
      required: true,
      trim: true,
    },
    platform: {
      type: String,
      enum: DEVICE_PLATFORMS,
      default: 'web',
    },
    deviceId: {
      type: String,
      trim: true,
      default: null,
    },
    deviceName: {
      type: String,
      trim: true,
      default: null,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
      default: null,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [6, 'Password must be at least 6 characters'],
      select: false,
    },
    role: {
      type: String,
      enum: {
        values: ALL_ROLES,
        message: '{VALUE} is not a valid role',
      },
      default: ROLES.TEAM_MEMBER,
      required: true,
      index: true,
    },
    designation: {
      type: String,
      enum: {
        values: ALL_DESIGNATIONS,
        message: '{VALUE} is not a valid designation',
      },
      default: null,
      index: true,
    },
    teamLeader: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    deactivatedAt: {
      type: Date,
      default: null,
    },
    deactivatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
    presenceStatus: {
      type: String,
      enum: ALL_USER_PRESENCE_STATUSES,
      default: USER_PRESENCE_STATUSES.OFF_DUTY,
      index: true,
    },
    lastKnownLocation: {
      locationName: { type: String, trim: true, default: null },
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
      mapsUrl: { type: String, default: null },
      sitePhotoUrl: { type: String, default: null },
      shootEvent: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CalendarEvent',
        default: null,
      },
      updatedAt: { type: Date, default: null },
    },
    fcmTokens: {
      type: [fcmTokenSubSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.fcmTokens;
        delete ret.__v;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        delete ret.password;
        delete ret.fcmTokens;
        delete ret.__v;
        return ret;
      },
    },
  }
);

userSchema.index({ 'fcmTokens.token': 1 });

userSchema.pre('save', async function () {
  if (!this.isModified('password')) {
    return;
  }
  const salt = await bcrypt.genSalt(env.bcryptSaltRounds);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(candidatePassword, this.password);
};

const User = mongoose.model('User', userSchema);

module.exports = User;
