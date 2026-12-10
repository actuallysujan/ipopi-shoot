const CalendarEvent = require('../models/CalendarEvent');
const { EVENT_STATUSES, DEFAULT_REMINDER_MINUTES } = require('../constants/calendar');
const { sendNotificationToUsers } = require('./notification.service');
const env = require('../config/env');

let intervalHandle = null;
let isProcessing = false;

const buildReminders = (reminderMinutes, startAt) => {
  const minutesList = Array.isArray(reminderMinutes)
    ? reminderMinutes
    : DEFAULT_REMINDER_MINUTES;

  const uniqueSorted = [...new Set(minutesList.map((m) => Number(m)))]
    .filter((m) => Number.isFinite(m) && m >= 0)
    .sort((a, b) => b - a);

  const now = new Date();
  const graceCutoff = new Date(now.getTime() - 5 * 60 * 1000);

  return uniqueSorted.map((minutesBefore) => {
    const triggerAt = new Date(startAt.getTime() - minutesBefore * 60 * 1000);
    // Mark already-passed reminder thresholds as skipped so newly created short-notice events don't spam old thresholds
    const alreadyPassed = startAt <= now || triggerAt < graceCutoff;

    return {
      minutesBefore,
      triggerAt,
      sent: alreadyPassed,
      sentAt: alreadyPassed ? now : null,
    };
  });
};

const formatLeadLabel = (minutesBefore) => {
  if (minutesBefore === 0) return 'starting now';
  if (minutesBefore < 60) {
    return `in ${minutesBefore} minute${minutesBefore === 1 ? '' : 's'}`;
  }
  if (minutesBefore < 1440) {
    const hours = Math.round(minutesBefore / 60);
    return `in ${hours} hour${hours === 1 ? '' : 's'}`;
  }
  if (minutesBefore === 1440) {
    return 'tomorrow';
  }
  const days = Math.round(minutesBefore / 1440);
  return `in ${days} day${days === 1 ? '' : 's'}`;
};

const formatEventDateTime = (date, isAllDay = false, timezone = env.defaultTimezone) => {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: timezone || env.defaultTimezone,
      dateStyle: 'medium',
      ...(isAllDay ? {} : { timeStyle: 'short' }),
    }).format(new Date(date));
  } catch (_err) {
    return new Date(date).toISOString();
  }
};

const processDueReminders = async () => {
  if (isProcessing) return;
  isProcessing = true;

  try {
    const now = new Date();

    const dueEvents = await CalendarEvent.find({
      status: { $in: [EVENT_STATUSES.SCHEDULED, EVENT_STATUSES.IN_PROGRESS] },
      endAt: { $gt: now },
      reminders: {
        $elemMatch: {
          sent: false,
          triggerAt: { $lte: now },
        },
      },
    }).limit(100);

    for (const event of dueEvents) {
      const dueReminders = event.reminders.filter(
        (r) => !r.sent && new Date(r.triggerAt) <= now
      );

      for (const rem of dueReminders) {
        // Atomically claim this reminder so concurrent instances never double-send
        const claimed = await CalendarEvent.findOneAndUpdate(
          {
            _id: event._id,
            'reminders._id': rem._id,
            'reminders.sent': false,
          },
          {
            $set: {
              'reminders.$.sent': true,
              'reminders.$.sentAt': now,
            },
          },
          { new: true }
        );

        if (!claimed) continue;

        const recipients =
          event.assignees && event.assignees.length > 0
            ? event.assignees
            : [event.createdBy];

        const leadLabel = formatLeadLabel(rem.minutesBefore);
        const typeLabel =
          event.eventType.charAt(0).toUpperCase() + event.eventType.slice(1);
        const formattedWhen = formatEventDateTime(
          event.startAt,
          event.isAllDay,
          event.timezone
        );

        const title =
          rem.minutesBefore === 1440
            ? `Upcoming ${typeLabel} Tomorrow: ${event.title}`
            : `Reminder: ${event.title} (${leadLabel})`;

        const locationSuffix = event.location ? ` at ${event.location}` : '';
        const body = `${typeLabel} scheduled for ${formattedWhen}${locationSuffix}.`;

        await sendNotificationToUsers(recipients, {
          title,
          body,
          type: 'event_reminder',
          eventId: event._id,
          data: {
            eventType: event.eventType,
            startAt: event.startAt.toISOString(),
            minutesBefore: String(rem.minutesBefore),
          },
        });
      }
    }
  } catch (error) {
    console.error('[ReminderScheduler] Error processing reminders:', error.message);
  } finally {
    isProcessing = false;
  }
};

const startReminderScheduler = () => {
  if (intervalHandle) return;

  // Run an initial check shortly after server startup, then poll on interval
  setTimeout(() => {
    processDueReminders();
  }, 5000).unref();

  intervalHandle = setInterval(() => {
    processDueReminders();
  }, env.reminderPollIntervalMs);

  console.log(
    `[ReminderScheduler] Active (polling every ${Math.round(
      env.reminderPollIntervalMs / 1000
    )}s)`
  );
};

const stopReminderScheduler = () => {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
};

module.exports = {
  buildReminders,
  formatEventDateTime,
  processDueReminders,
  startReminderScheduler,
  stopReminderScheduler,
};
