const express = require('express');
const calendarController = require('../controllers/calendar.controller');
const { authenticate } = require('../middlewares/auth.middleware');
const validate = require('../middlewares/validate.middleware');
const {
  createEventSchema,
  updateEventSchema,
  updateEventStatusSchema,
  eventIdParamSchema,
  listEventsQuerySchema,
} = require('../validators/calendar.validator');

const router = express.Router();

// All calendar endpoints require authentication (all 3 roles supported)
router.use(authenticate);

// List events & timeline grouped by date
router.get(
  '/events',
  validate(listEventsQuerySchema),
  calendarController.listEvents
);

// Create a shoot / calendar event
router.post(
  '/events',
  validate(createEventSchema),
  calendarController.createEvent
);

// Get single event details
router.get(
  '/events/:id',
  validate(eventIdParamSchema),
  calendarController.getEventById
);

// Update event details / reschedule / update assignees or reminders
router.patch(
  '/events/:id',
  validate(updateEventSchema),
  calendarController.updateEvent
);

// Quick status update (scheduled -> in_progress -> completed / cancelled)
router.patch(
  '/events/:id/status',
  validate(updateEventStatusSchema),
  calendarController.updateEventStatus
);

// Delete event
router.delete(
  '/events/:id',
  validate(eventIdParamSchema),
  calendarController.deleteEvent
);

module.exports = router;
