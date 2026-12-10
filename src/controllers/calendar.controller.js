const CalendarEvent = require('../models/CalendarEvent');
const User = require('../models/User');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { ROLES } = require('../constants/roles');
const {
  EVENT_STATUSES,
  DEFAULT_REMINDER_MINUTES,
} = require('../constants/calendar');
const {
  buildReminders,
  formatEventDateTime,
} = require('../services/reminder.scheduler');
const { sendNotificationToUsers } = require('../services/notification.service');

const getLeaderAllowedUserIds = async (leaderId) => {
  const members = await User.find({
    role: ROLES.TEAM_MEMBER,
    teamLeader: leaderId,
  }).select('_id');

  return [
    leaderId.toString(),
    ...members.map((m) => m._id.toString()),
  ];
};

const resolveAndValidateAssignees = async (actor, rawAssignees) => {
  const requestedIds =
    Array.isArray(rawAssignees) && rawAssignees.length > 0
      ? [...new Set(rawAssignees.map((id) => id.toString()))]
      : [actor._id.toString()];

  if (actor.role === ROLES.TEAM_MEMBER || actor.role === ROLES.HR) {
    const onlySelf =
      requestedIds.length === 1 && requestedIds[0] === actor._id.toString();
    if (!onlySelf) {
      throw new ApiError(
        403,
        'You can only log calendar events for yourself.'
      );
    }
    return [actor._id];
  }

  const users = await User.find({
    _id: { $in: requestedIds },
    isActive: true,
  }).select('_id role teamLeader');

  if (users.length !== requestedIds.length) {
    throw new ApiError(
      400,
      'One or more assignees do not exist or have been deactivated.'
    );
  }

  if (actor.role === ROLES.TEAM_LEADER) {
    const invalidTarget = users.find(
      (u) =>
        u._id.toString() !== actor._id.toString() &&
        !(
          u.role === ROLES.TEAM_MEMBER &&
          u.teamLeader &&
          u.teamLeader.toString() === actor._id.toString()
        )
    );

    if (invalidTarget) {
      throw new ApiError(
        403,
        'Team Leaders can only assign events to themselves or members of their own team.'
      );
    }
  }

  return users.map((u) => u._id);
};

const canViewEvent = async (actor, event) => {
  if (actor.role === ROLES.SUPER_ADMIN || actor.role === ROLES.HR) return true;

  const actorId = actor._id.toString();
  const createdById =
    (event.createdBy?._id || event.createdBy)?.toString() || '';
  const assigneeIds = (event.assignees || []).map((a) =>
    (a?._id || a).toString()
  );

  if (actor.role === ROLES.TEAM_MEMBER) {
    return createdById === actorId || assigneeIds.includes(actorId);
  }

  // TEAM_LEADER
  const allowedIds = new Set(await getLeaderAllowedUserIds(actor._id));
  return (
    allowedIds.has(createdById) ||
    assigneeIds.some((id) => allowedIds.has(id))
  );
};

const ensureCanManageEvent = async (actor, event, actionLabel = 'modify') => {
  if (actor.role === ROLES.SUPER_ADMIN) return;

  const actorId = actor._id.toString();
  const createdById =
    (event.createdBy?._id || event.createdBy)?.toString() || '';
  const assigneeIds = (event.assignees || []).map((a) =>
    (a?._id || a).toString()
  );

  if (actor.role === ROLES.TEAM_MEMBER || actor.role === ROLES.HR) {
    if (createdById !== actorId) {
      throw new ApiError(
        403,
        `You can only ${actionLabel} events you created yourself.`
      );
    }
    return;
  }

  // TEAM_LEADER
  const allowedIds = new Set(await getLeaderAllowedUserIds(actor._id));
  const canManage =
    allowedIds.has(createdById) ||
    (assigneeIds.length > 0 && assigneeIds.every((id) => allowedIds.has(id)));

  if (!canManage) {
    throw new ApiError(
      403,
      `You do not have permission to ${actionLabel} this event.`
    );
  }
};

const toDateKey = (date, timezone = env.defaultTimezone) => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || env.defaultTimezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(date));
  } catch (_err) {
    return new Date(date).toISOString().slice(0, 10);
  }
};

const groupEventsByTimeline = (events) => {
  const timeline = {};
  for (const event of events) {
    const key = toDateKey(event.startAt, event.timezone);
    if (!timeline[key]) {
      timeline[key] = [];
    }
    timeline[key].push(event);
  }
  return timeline;
};

const createEvent = async (req, res) => {
  const {
    title,
    description,
    eventType,
    status,
    priority,
    startAt: rawStartAt,
    endAt: rawEndAt,
    isAllDay,
    timezone,
    location,
    color,
    clientName,
    clientPhone,
    assignees: rawAssignees,
    reminders: rawReminders,
  } = req.body;

  const startAt = new Date(rawStartAt);
  // Default endAt to +1 hour (or end of startAt if isAllDay) when omitted
  const endAt = rawEndAt
    ? new Date(rawEndAt)
    : new Date(startAt.getTime() + (isAllDay ? 24 : 1) * 60 * 60 * 1000);

  if (endAt < startAt) {
    throw new ApiError(400, 'endAt must be greater than or equal to startAt.');
  }

  const resolvedAssignees = await resolveAndValidateAssignees(
    req.user,
    rawAssignees
  );

  const reminderMinutes =
    rawReminders !== undefined ? rawReminders : DEFAULT_REMINDER_MINUTES;
  const reminders = buildReminders(reminderMinutes, startAt);

  const created = await CalendarEvent.create({
    title,
    description: description || '',
    eventType,
    status,
    priority,
    startAt,
    endAt,
    isAllDay,
    timezone,
    location: location || null,
    color,
    clientName: clientName || null,
    clientPhone: clientPhone || null,
    createdBy: req.user._id,
    assignees: resolvedAssignees,
    reminders,
  });

  const populatedEvent = await CalendarEvent.findById(created._id)
    .populate('createdBy', 'name email role')
    .populate('assignees', 'name email phone role');

  // Notify assignees other than the user who created it
  const otherAssignees = resolvedAssignees.filter(
    (id) => id.toString() !== req.user._id.toString()
  );

  if (otherAssignees.length > 0 && status !== EVENT_STATUSES.CANCELLED) {
    const typeLabel =
      eventType.charAt(0).toUpperCase() + eventType.slice(1);
    const when = formatEventDateTime(startAt, isAllDay, timezone);
    const loc = location ? ` at ${location}` : '';

    await sendNotificationToUsers(otherAssignees, {
      title: `New ${typeLabel} Assigned: ${title}`,
      body: `${req.user.name} scheduled "${title}" for ${when}${loc}.`,
      type: 'event_assigned',
      eventId: created._id,
      data: {
        eventType,
        startAt: startAt.toISOString(),
        endAt: endAt.toISOString(),
      },
    });
  }

  res.status(201).json({
    success: true,
    message: 'Calendar event created successfully',
    data: { event: populatedEvent },
  });
};

const listEvents = async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const conditions = [];

  // Role-scoped visibility
  if (req.user.role === ROLES.TEAM_MEMBER) {
    if (query.assigneeId && query.assigneeId !== req.user._id.toString()) {
      throw new ApiError(
        403,
        'Team Members can only view their own calendar events.'
      );
    }
    conditions.push({
      $or: [{ assignees: req.user._id }, { createdBy: req.user._id }],
    });
  } else if (req.user.role === ROLES.TEAM_LEADER) {
    const allowedIds = await getLeaderAllowedUserIds(req.user._id);
    if (query.assigneeId && !allowedIds.includes(query.assigneeId)) {
      throw new ApiError(
        403,
        'Team Leaders can only filter by themselves or members of their own team.'
      );
    }
    conditions.push({
      $or: [
        { assignees: { $in: allowedIds } },
        { createdBy: { $in: allowedIds } },
      ],
    });
  }

  if (query.assigneeId) {
    conditions.push({ assignees: query.assigneeId });
  }

  // Date-range overlap filter (handles single-day and multi-day shoots)
  if (query.from && query.to) {
    conditions.push({
      startAt: { $lte: new Date(query.to) },
      endAt: { $gte: new Date(query.from) },
    });
  } else if (query.from) {
    conditions.push({ endAt: { $gte: new Date(query.from) } });
  } else if (query.to) {
    conditions.push({ startAt: { $lte: new Date(query.to) } });
  }

  if (query.eventType) {
    conditions.push({ eventType: query.eventType });
  }
  if (query.status) {
    conditions.push({ status: query.status });
  }
  if (query.priority) {
    conditions.push({ priority: query.priority });
  }
  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    conditions.push({
      $or: [
        { title: regex },
        { description: regex },
        { location: regex },
        { clientName: regex },
      ],
    });
  }

  const filter = conditions.length > 0 ? { $and: conditions } : {};

  const events = await CalendarEvent.find(filter)
    .populate('createdBy', 'name email role')
    .populate('assignees', 'name email phone role')
    .sort({ startAt: 1 });

  const timeline = groupEventsByTimeline(events);

  res.status(200).json({
    success: true,
    count: events.length,
    data: {
      events,
      timeline,
    },
  });
};

const getEventById = async (req, res) => {
  const event = await CalendarEvent.findById(req.params.id)
    .populate('createdBy', 'name email role')
    .populate('assignees', 'name email phone role');

  if (!event) {
    throw new ApiError(404, 'Calendar event not found.');
  }

  const allowed = await canViewEvent(req.user, event);
  if (!allowed) {
    throw new ApiError(403, 'You do not have permission to view this event.');
  }

  res.status(200).json({
    success: true,
    data: { event },
  });
};

const updateEvent = async (req, res) => {
  const event = await CalendarEvent.findById(req.params.id);

  if (!event) {
    throw new ApiError(404, 'Calendar event not found.');
  }

  await ensureCanManageEvent(req.user, event, 'edit');

  const previousAssigneeIds = new Set(
    (event.assignees || []).map((id) => id.toString())
  );
  const previousStatus = event.status;

  const updates = req.body;

  const nextStartAt = updates.startAt
    ? new Date(updates.startAt)
    : event.startAt;
  const nextEndAt = updates.endAt ? new Date(updates.endAt) : event.endAt;

  if (nextEndAt < nextStartAt) {
    throw new ApiError(400, 'endAt must be greater than or equal to startAt.');
  }

  if (updates.assignees !== undefined) {
    event.assignees = await resolveAndValidateAssignees(
      req.user,
      updates.assignees
    );
  }

  const startChanged =
    updates.startAt !== undefined &&
    nextStartAt.getTime() !== event.startAt.getTime();

  if (updates.reminders !== undefined || startChanged) {
    const reminderMinutes =
      updates.reminders !== undefined
        ? updates.reminders
        : event.reminders.map((r) => r.minutesBefore);
    event.reminders = buildReminders(reminderMinutes, nextStartAt);
  }

  const scalarFields = [
    'title',
    'description',
    'eventType',
    'status',
    'priority',
    'isAllDay',
    'timezone',
    'location',
    'color',
    'clientName',
    'clientPhone',
  ];

  for (const field of scalarFields) {
    if (updates[field] !== undefined) {
      event[field] = updates[field];
    }
  }

  event.startAt = nextStartAt;
  event.endAt = nextEndAt;

  await event.save();

  const populatedEvent = await CalendarEvent.findById(event._id)
    .populate('createdBy', 'name email role')
    .populate('assignees', 'name email phone role');

  // Notify newly added assignees
  const newlyAdded = event.assignees.filter(
    (id) =>
      !previousAssigneeIds.has(id.toString()) &&
      id.toString() !== req.user._id.toString()
  );

  if (newlyAdded.length > 0 && event.status !== EVENT_STATUSES.CANCELLED) {
    const when = formatEventDateTime(
      event.startAt,
      event.isAllDay,
      event.timezone
    );
    await sendNotificationToUsers(newlyAdded, {
      title: `Assigned to Event: ${event.title}`,
      body: `${req.user.name} added you to "${event.title}" (${when}).`,
      type: 'event_assigned',
      eventId: event._id,
      data: {
        eventType: event.eventType,
        startAt: event.startAt.toISOString(),
      },
    });
  }

  // Notify existing assignees if cancelled
  if (
    previousStatus !== EVENT_STATUSES.CANCELLED &&
    event.status === EVENT_STATUSES.CANCELLED
  ) {
    const others = event.assignees.filter(
      (id) => id.toString() !== req.user._id.toString()
    );
    if (others.length > 0) {
      await sendNotificationToUsers(others, {
        title: `Event Cancelled: ${event.title}`,
        body: `${req.user.name} cancelled "${event.title}".`,
        type: 'event_cancelled',
        eventId: event._id,
      });
    }
  }

  res.status(200).json({
    success: true,
    message: 'Calendar event updated successfully',
    data: { event: populatedEvent },
  });
};

const updateEventStatus = async (req, res) => {
  const event = await CalendarEvent.findById(req.params.id);

  if (!event) {
    throw new ApiError(404, 'Calendar event not found.');
  }

  const allowed = await canViewEvent(req.user, event);
  if (!allowed) {
    throw new ApiError(
      403,
      'You do not have permission to update this event status.'
    );
  }

  const previousStatus = event.status;
  event.status = req.body.status;
  await event.save();

  if (
    previousStatus !== EVENT_STATUSES.CANCELLED &&
    event.status === EVENT_STATUSES.CANCELLED
  ) {
    const others = event.assignees.filter(
      (id) => id.toString() !== req.user._id.toString()
    );
    if (others.length > 0) {
      await sendNotificationToUsers(others, {
        title: `Event Cancelled: ${event.title}`,
        body: `${req.user.name} cancelled "${event.title}".`,
        type: 'event_cancelled',
        eventId: event._id,
      });
    }
  }

  res.status(200).json({
    success: true,
    message: 'Event status updated successfully',
    data: { event },
  });
};

const deleteEvent = async (req, res) => {
  const event = await CalendarEvent.findById(req.params.id);

  if (!event) {
    throw new ApiError(404, 'Calendar event not found.');
  }

  await ensureCanManageEvent(req.user, event, 'delete');

  await event.deleteOne();

  res.status(200).json({
    success: true,
    message: 'Calendar event deleted successfully',
    data: { deletedEventId: event._id },
  });
};

module.exports = {
  createEvent,
  listEvents,
  getEventById,
  updateEvent,
  updateEventStatus,
  deleteEvent,
};
