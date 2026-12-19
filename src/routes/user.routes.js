const express = require('express');
const userController = require('../controllers/user.controller');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { uploadSitePhotos } = require('../middlewares/upload.middleware');
const validate = require('../middlewares/validate.middleware');
const { ROLES } = require('../constants/roles');
const {
  createHrSchema,
  createTeamLeaderSchema,
  createTeamMemberSchema,
  updateDesignationSchema,
  updateMyLocationSchema,
  trackLocationsQuerySchema,
  userIdParamSchema,
  listUsersQuerySchema,
} = require('../validators/user.validator');

const router = express.Router();

// All user management routes require authentication
router.use(authenticate);

// Track user locations & live status (Super-Admin & HR see all; Team Leader sees users they added)
router.get(
  '/locations',
  authorize(ROLES.SUPER_ADMIN, ROLES.HR, ROLES.TEAM_LEADER),
  validate(trackLocationsQuerySchema),
  userController.trackUserLocations
);

// User / Super-Admin: Update own current location, status, and optional site photo
router.patch(
  '/me/location',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_MEMBER),
  uploadSitePhotos,
  validate(updateMyLocationSchema),
  userController.updateMyLocationAndStatus
);

// List users / team data (Super-Admin & HR see all; Team Leader sees only users they added)
router.get(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.HR, ROLES.TEAM_LEADER),
  validate(listUsersQuerySchema),
  userController.listUsers
);

// Create HR user (Super-Admin only)
router.post(
  '/hr',
  authorize(ROLES.SUPER_ADMIN),
  validate(createHrSchema),
  userController.createHr
);

// Create Team Leader (Super-Admin only)
router.post(
  '/team-leaders',
  authorize(ROLES.SUPER_ADMIN),
  validate(createTeamLeaderSchema),
  userController.createTeamLeader
);

// Add User / Team Member (Super-Admin or Team Leader)
router.post(
  '/team-members',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER),
  validate(createTeamMemberSchema),
  userController.createTeamMember
);

// Update user designation (Super-Admin, HR, or Team Leader for users they added)
router.patch(
  '/:id/designation',
  authorize(ROLES.SUPER_ADMIN, ROLES.HR, ROLES.TEAM_LEADER),
  validate(updateDesignationSchema),
  userController.updateUserDesignation
);

// Deactivate user (Super-Admin ONLY — Team Leader cannot deactivate)
router.patch(
  '/:id/deactivate',
  authorize(ROLES.SUPER_ADMIN),
  validate(userIdParamSchema),
  userController.deactivateUser
);

// Reactivate user (Super-Admin ONLY)
router.patch(
  '/:id/activate',
  authorize(ROLES.SUPER_ADMIN),
  validate(userIdParamSchema),
  userController.activateUser
);

// Permanently delete user (Super-Admin ONLY — Team Leader cannot delete)
router.delete(
  '/:id',
  authorize(ROLES.SUPER_ADMIN),
  validate(userIdParamSchema),
  userController.deleteUser
);

module.exports = router;
