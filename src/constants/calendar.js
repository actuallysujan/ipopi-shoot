const EVENT_TYPES = Object.freeze({
  SHOOT: 'shoot',
  MEETING: 'meeting',
  EDITING: 'editing',
  DELIVERY: 'delivery',
  DEADLINE: 'deadline',
  REMINDER: 'reminder',
  OTHER: 'other',
});

const ALL_EVENT_TYPES = Object.freeze(Object.values(EVENT_TYPES));

const EVENT_STATUSES = Object.freeze({
  SCHEDULED: 'scheduled',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

const ALL_EVENT_STATUSES = Object.freeze(Object.values(EVENT_STATUSES));

const EVENT_PRIORITIES = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
  URGENT: 'urgent',
});

const ALL_EVENT_PRIORITIES = Object.freeze(Object.values(EVENT_PRIORITIES));

const USER_PRESENCE_STATUSES = Object.freeze({
  AVAILABLE: 'available',
  EN_ROUTE: 'en_route',
  ON_SITE: 'on_site',
  ON_BREAK: 'on_break',
  COMPLETED: 'completed',
  OFF_DUTY: 'off_duty',
});

const ALL_USER_PRESENCE_STATUSES = Object.freeze(
  Object.values(USER_PRESENCE_STATUSES)
);

const DEVICE_PLATFORMS = Object.freeze(['web', 'android', 'ios', 'other']);

// Default reminders: 1440 mins (1 day before) and 60 mins (1 hour before)
const DEFAULT_REMINDER_MINUTES = Object.freeze([1440, 60]);

module.exports = {
  EVENT_TYPES,
  ALL_EVENT_TYPES,
  EVENT_STATUSES,
  ALL_EVENT_STATUSES,
  EVENT_PRIORITIES,
  ALL_EVENT_PRIORITIES,
  USER_PRESENCE_STATUSES,
  ALL_USER_PRESENCE_STATUSES,
  DEVICE_PLATFORMS,
  DEFAULT_REMINDER_MINUTES,
};
