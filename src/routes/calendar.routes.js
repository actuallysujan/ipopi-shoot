const express = require('express');
const calendarController = require('../controllers/calendar.controller');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { uploadSitePhotos } = require('../middlewares/upload.middleware');
const validate = require('../middlewares/validate.middleware');
const { ROLES } = require('../constants/roles');
const {
  createEventSchema,
  updateEventSchema,
  updateEventStatusSchema,
  siteCheckInSchema,
  eventIdParamSchema,
  listEventsQuerySchema,
} = require('../validators/calendar.validator');

const router = express.Router();

// All calendar endpoints require authentication
router.use(authenticate);

// View shoots & timeline (Super-Admin & HR see all; Team Leader sees added users' shoots; User sees own shoots)
router.get(
  '/events',
  validate(listEventsQuerySchema),
  calendarController.listEvents
);

// Schedule a shoot / event (Super-Admin and Team Leader ONLY — HR and Users cannot schedule shoots)
router.post(
  '/events',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER),
  validate(createEventSchema),
  calendarController.createEvent
);

// Get single shoot details (includes site check-ins & photos)
router.get(
  '/events/:id',
  validate(eventIdParamSchema),
  calendarController.getEventById
);

// User / Super-Admin: Add shoot location & site confirmation photograph (multipart/form-data)
router.post(
  '/events/:id/check-in',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_MEMBER),
  uploadSitePhotos,
  validate(siteCheckInSchema),
  calendarController.checkInAtShootSite
);

// View all site check-ins, locations & photos for a shoot
router.get(
  '/events/:id/check-ins',
  validate(eventIdParamSchema),
  calendarController.listEventCheckIns
);

// Update / reschedule shoot (Super-Admin and Team Leader ONLY)
router.patch(
  '/events/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER),
  validate(updateEventSchema),
  calendarController.updateEvent
);

// Quick status update (Super-Admin, Team Leader, or assigned User — HR cannot modify shoots)
router.patch(
  '/events/:id/status',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER, ROLES.TEAM_MEMBER),
  validate(updateEventStatusSchema),
  calendarController.updateEventStatus
);

// Delete shoot (Super-Admin and Team Leader ONLY)
router.delete(
  '/events/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER),
  validate(eventIdParamSchema),
  calendarController.deleteEvent
);

module.exports = router;
