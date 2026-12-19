const CalendarEvent = require('../models/CalendarEvent');
const User = require('../models/User');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const storageService = require('../services/storage.service');
const { ROLES } = require('../constants/roles');
const {
  EVENT_STATUSES,
  USER_PRESENCE_STATUSES,
  DEFAULT_REMINDER_MINUTES,
} = require('../constants/calendar');
const {
  buildReminders,
  formatEventDateTime,
} = require('../services/reminder.scheduler');
const { sendNotificationToUsers } = require('../services/notification.service');

// Team Leader's added users (+ self)
const getLeaderAddedUserIds = async (leaderId) => {
  const members = await User.find({
    role: ROLES.TEAM_MEMBER,
    $or: [{ createdBy: leaderId }, { teamLeader: leaderId }],
  }).select('_id');

  return {
    addedOnly: members.map((m) => m._id.toString()),
    withSelf: [
      leaderId.toString(),
      ...members.map((m) => m._id.toString()),
    ],
  };
};

const populateEventQuery = (query) =>
  query
    .populate('createdBy', 'name email role')
    .populate(
      'assignees',
      'name email phone role designation presenceStatus lastKnownLocation'
    )
    .populate('siteCheckIns.user', 'name email phone role designation');

const resolveAndValidateAssignees = async (actor, rawAssignees) => {
  if (
    actor.role !== ROLES.SUPER_ADMIN &&
    actor.role !== ROLES.TEAM_LEADER
  ) {
    throw new ApiError(
      403,
      'Only Super-Admin and Team Leaders can schedule shoots.'
    );
  }

  const requestedIds =
    Array.isArray(rawAssignees) && rawAssignees.length > 0
      ? [...new Set(rawAssignees.map((id) => id.toString()))]
      : [actor._id.toString()];

  const users = await User.find({
    _id: { $in: requestedIds },
    isActive: true,
  }).select('_id role teamLeader createdBy');

  if (users.length !== requestedIds.length) {
    throw new ApiError(
      400,
      'One or more assignees do not exist or have been deactivated.'
    );
  }

  if (actor.role === ROLES.TEAM_LEADER) {
    const actorId = actor._id.toString();
    const invalidTarget = users.find((u) => {
      if (u._id.toString() === actorId) return false;
      const isAddedByLeader =
        u.role === ROLES.TEAM_MEMBER &&
        ((u.createdBy && u.createdBy.toString() === actorId) ||
          (u.teamLeader && u.teamLeader.toString() === actorId));
      return !isAddedByLeader;
    });

    if (invalidTarget) {
      throw new ApiError(
        403,
        'Team Leaders can only schedule shoots for themselves or users they added.'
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

  // TEAM_LEADER: own shoots or shoots of users they added
  const { withSelf } = await getLeaderAddedUserIds(actor._id);
  const allowedSet = new Set(withSelf);
  return (
    allowedSet.has(createdById) ||
    assigneeIds.some((id) => allowedSet.has(id))
  );
};

const ensureCanManageEvent = async (actor, event, actionLabel = 'modify') => {
  if (actor.role === ROLES.SUPER_ADMIN) return;

  if (actor.role !== ROLES.TEAM_LEADER) {
    throw new ApiError(
      403,
      `Only Super-Admin and Team Leaders can ${actionLabel} shoots.`
    );
  }

  const createdById =
    (event.createdBy?._id || event.createdBy)?.toString() || '';
  const assigneeIds = (event.assignees || []).map((a) =>
    (a?._id || a).toString()
  );

  const { withSelf } = await getLeaderAddedUserIds(actor._id);
  const allowedSet = new Set(withSelf);
  const canManage =
    allowedSet.has(createdById) ||
    (assigneeIds.length > 0 && assigneeIds.every((id) => allowedSet.has(id)));

  if (!canManage) {
    throw new ApiError(
      403,
      `You can only ${actionLabel} shoots belonging to users you added.`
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

  const populatedEvent = await populateEventQuery(
    CalendarEvent.findById(created._id)
  );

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
    message: 'Shoot / calendar event scheduled successfully',
    data: { event: populatedEvent },
  });
};

const listEvents = async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const conditions = [];

  if (req.user.role === ROLES.TEAM_MEMBER) {
    if (query.assigneeId && query.assigneeId !== req.user._id.toString()) {
      throw new ApiError(403, 'You can only view your own assigned shoots.');
    }
    conditions.push({
      $or: [{ assignees: req.user._id }, { createdBy: req.user._id }],
    });
  } else if (req.user.role === ROLES.TEAM_LEADER) {
    const { withSelf } = await getLeaderAddedUserIds(req.user._id);
    if (query.assigneeId && !withSelf.includes(query.assigneeId)) {
      throw new ApiError(
        403,
        'Team Leaders can only view shoots for themselves or users they added.'
      );
    }
    conditions.push({
      $or: [
        { assignees: { $in: withSelf } },
        { createdBy: { $in: withSelf } },
      ],
    });
  }
  // SUPER_ADMIN and HR see all shoots & locations

  if (query.assigneeId) {
    conditions.push({ assignees: query.assigneeId });
  }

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

  const events = await populateEventQuery(
    CalendarEvent.find(filter).sort({ startAt: 1 })
  );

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
  const event = await populateEventQuery(CalendarEvent.findById(req.params.id));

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

const checkInAtShootSite = async (req, res) => {
  const event = await CalendarEvent.findById(req.params.id);

  if (!event) {
    throw new ApiError(404, 'Shoot event not found.');
  }

  // User (`team_member`) must be assigned to this shoot (Super-Admin has full access)
  if (req.user.role === ROLES.TEAM_MEMBER) {
    const isAssigned = (event.assignees || []).some(
      (id) => id.toString() === req.user._id.toString()
    );
    if (!isAssigned) {
      throw new ApiError(
        403,
        'You are not assigned to this shoot and cannot submit a site check-in for it.'
      );
    }
  }

  const files = req.sitePhotoFiles || [];
  if (files.length === 0) {
    throw new ApiError(
      400,
      'Please attach at least one site photograph ("sitePhoto" or "photo") to confirm you are at the shoot location.'
    );
  }

  const {
    locationName,
    location,
    address,
    latitude,
    longitude,
    status,
    notes,
  } = req.body;

  const resolvedLocationName = locationName || location || address;
  const resolvedLat = latitude !== undefined ? Number(latitude) : null;
  const resolvedLng = longitude !== undefined ? Number(longitude) : null;
  const mapsUrl =
    resolvedLat !== null && resolvedLng !== null
      ? `https://www.google.com/maps?q=${resolvedLat},${resolvedLng}`
      : null;

  // Upload site confirmation photos to Supabase Storage
  const uploadedPhotos = await storageService.uploadSitePhotoFiles(
    files,
    req.user._id.toString()
  );

  const now = new Date();
  const checkInEntry = {
    user: req.user._id,
    locationName: resolvedLocationName,
    latitude: resolvedLat,
    longitude: resolvedLng,
    mapsUrl,
    status: status || USER_PRESENCE_STATUSES.ON_SITE,
    notes: notes || '',
    photos: uploadedPhotos,
    checkedInAt: now,
  };

  try {
    event.siteCheckIns.push(checkInEntry);
    if (!event.location) {
      event.location = resolvedLocationName;
    }
    if (
      event.status === EVENT_STATUSES.SCHEDULED &&
      checkInEntry.status === USER_PRESENCE_STATUSES.ON_SITE
    ) {
      event.status = EVENT_STATUSES.IN_PROGRESS;
    }
    await event.save();
  } catch (dbErr) {
    await storageService.deleteStorageFiles(
      uploadedPhotos.map((p) => p.storagePath)
    );
    throw dbErr;
  }

  // Update the user's live location & presence status for HR & Team Leader tracking
  await User.updateOne(
    { _id: req.user._id },
    {
      $set: {
        presenceStatus: checkInEntry.status,
        lastKnownLocation: {
          locationName: resolvedLocationName,
          latitude: resolvedLat,
          longitude: resolvedLng,
          mapsUrl,
          sitePhotoUrl: uploadedPhotos[0]?.url || null,
          shootEvent: event._id,
          updatedAt: now,
        },
      },
    }
  );

  // Notify shoot creator (Team Leader / Super-Admin) and active HR users
  const hrUsers = await User.find({
    role: ROLES.HR,
    isActive: true,
    _id: { $ne: req.user._id },
  }).select('_id');

  const notifyIds = [
    ...(event.createdBy.toString() !== req.user._id.toString()
      ? [event.createdBy]
      : []),
    ...hrUsers.map((h) => h._id),
  ];

  if (notifyIds.length > 0) {
    await sendNotificationToUsers(notifyIds, {
      title: `Site Check-In: ${req.user.name} at ${event.title}`,
      body: `${req.user.name} confirmed shoot location "${resolvedLocationName}" with a site photo.`,
      type: 'site_checkin',
      eventId: event._id,
      data: {
        locationName: resolvedLocationName,
        ...(mapsUrl ? { mapsUrl } : {}),
        sitePhotoUrl: uploadedPhotos[0]?.url || '',
        status: checkInEntry.status,
      },
    });
  }

  const populatedEvent = await populateEventQuery(
    CalendarEvent.findById(event._id)
  );
  const createdCheckIn =
    populatedEvent.siteCheckIns[populatedEvent.siteCheckIns.length - 1];

  res.status(201).json({
    success: true,
    message: 'Shoot location and site confirmation photo logged successfully',
    data: {
      checkIn: createdCheckIn,
      event: populatedEvent,
    },
  });
};

const listEventCheckIns = async (req, res) => {
  const event = await populateEventQuery(CalendarEvent.findById(req.params.id));

  if (!event) {
    throw new ApiError(404, 'Shoot event not found.');
  }

  const allowed = await canViewEvent(req.user, event);
  if (!allowed) {
    throw new ApiError(
      403,
      'You do not have permission to view check-ins for this shoot.'
    );
  }

  res.status(200).json({
    success: true,
    count: event.siteCheckIns.length,
    data: {
      eventId: event._id,
      title: event.title,
      scheduledLocation: event.location,
      siteCheckIns: event.siteCheckIns,
    },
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

  const populatedEvent = await populateEventQuery(
    CalendarEvent.findById(event._id)
  );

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

  const photoPaths = (event.siteCheckIns || []).flatMap((c) =>
    (c.photos || []).map((p) => p.storagePath)
  );

  await event.deleteOne();
  await storageService.deleteStorageFiles(photoPaths);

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
  checkInAtShootSite,
  listEventCheckIns,
  updateEvent,
  updateEventStatus,
  deleteEvent,
};
