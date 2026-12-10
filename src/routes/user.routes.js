const express = require('express');
const userController = require('../controllers/user.controller');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const validate = require('../middlewares/validate.middleware');
const { ROLES } = require('../constants/roles');
const {
  createHrSchema,
  createTeamLeaderSchema,
  createTeamMemberSchema,
  updateDesignationSchema,
  userIdParamSchema,
  listUsersQuerySchema,
} = require('../validators/user.validator');

const router = express.Router();

// All user management routes require authentication
router.use(authenticate);

// List users (Super Admin & HR see all; Team Leader sees their Team Members)
router.get(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.HR, ROLES.TEAM_LEADER),
  validate(listUsersQuerySchema),
  userController.listUsers
);

// Create HR user (Super Admin only)
router.post(
  '/hr',
  authorize(ROLES.SUPER_ADMIN),
  validate(createHrSchema),
  userController.createHr
);

// Create Team Leader (Super Admin only)
router.post(
  '/team-leaders',
  authorize(ROLES.SUPER_ADMIN),
  validate(createTeamLeaderSchema),
  userController.createTeamLeader
);

// Create Team Member (Super Admin or Team Leader)
router.post(
  '/team-members',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER),
  validate(createTeamMemberSchema),
  userController.createTeamMember
);

// Update user designation (e.g. photographer, model, videographer, editor, stylist)
router.patch(
  '/:id/designation',
  authorize(ROLES.SUPER_ADMIN, ROLES.HR, ROLES.TEAM_LEADER),
  validate(updateDesignationSchema),
  userController.updateUserDesignation
);

// Deactivate user (Super Admin manages anyone; Team Leader manages Team Members)
router.patch(
  '/:id/deactivate',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER),
  validate(userIdParamSchema),
  userController.deactivateUser
);

// Reactivate user (Super Admin manages anyone; Team Leader manages Team Members)
router.patch(
  '/:id/activate',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER),
  validate(userIdParamSchema),
  userController.activateUser
);

// Permanently delete user (Super Admin manages anyone; Team Leader manages Team Members)
router.delete(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER),
  validate(userIdParamSchema),
  userController.deleteUser
);

module.exports = router;
