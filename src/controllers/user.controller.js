const User = require('../models/User');
const CalendarEvent = require('../models/CalendarEvent');
const Notification = require('../models/Notification');
const ApiError = require('../utils/ApiError');
const { ROLES, DESIGNATIONS } = require('../constants/roles');

const ensureCanManageTarget = (actor, targetUser, actionLabel) => {
  if (actor._id.toString() === targetUser._id.toString()) {
    throw new ApiError(400, `You cannot ${actionLabel} your own account.`);
  }

  if (actor.role === ROLES.TEAM_LEADER) {
    if (targetUser.role !== ROLES.TEAM_MEMBER) {
      throw new ApiError(
        403,
        `Team Leaders can only ${actionLabel} Team Members.`
      );
    }

    if (
      targetUser.teamLeader &&
      targetUser.teamLeader.toString() !== actor._id.toString()
    ) {
      throw new ApiError(
        403,
        `You can only ${actionLabel} Team Members assigned to your team.`
      );
    }
  }
};

const createHr = async (req, res) => {
  const { name, email, password, phone, designation } = req.body;

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new ApiError(409, 'A user with this email already exists.');
  }

  const hrUser = await User.create({
    name,
    email,
    password,
    phone: phone || null,
    role: ROLES.HR,
    designation: designation || DESIGNATIONS.HR,
    createdBy: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: 'HR user created successfully',
    data: { user: hrUser },
  });
};

const createTeamLeader = async (req, res) => {
  const { name, email, password, phone, designation } = req.body;

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new ApiError(409, 'A user with this email already exists.');
  }

  const teamLeader = await User.create({
    name,
    email,
    password,
    phone: phone || null,
    role: ROLES.TEAM_LEADER,
    designation: designation || DESIGNATIONS.MANAGER,
    createdBy: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: 'Team Leader created successfully',
    data: { user: teamLeader },
  });
};

const createTeamMember = async (req, res) => {
  const { name, email, password, phone, designation, teamLeaderId } = req.body;

  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new ApiError(409, 'A user with this email already exists.');
  }

  let resolvedTeamLeaderId = null;

  if (req.user.role === ROLES.TEAM_LEADER) {
    if (teamLeaderId && teamLeaderId !== req.user._id.toString()) {
      throw new ApiError(
        403,
        'Team Leaders can only assign new Team Members to their own team.'
      );
    }
    resolvedTeamLeaderId = req.user._id;
  } else if (teamLeaderId) {
    const leader = await User.findById(teamLeaderId);
    if (!leader || leader.role !== ROLES.TEAM_LEADER) {
      throw new ApiError(
        400,
        'Provided teamLeaderId does not belong to a valid Team Leader.'
      );
    }
    if (!leader.isActive) {
      throw new ApiError(
        400,
        'Cannot assign a Team Member to a deactivated Team Leader.'
      );
    }
    resolvedTeamLeaderId = leader._id;
  }

  const teamMember = await User.create({
    name,
    email,
    password,
    phone: phone || null,
    role: ROLES.TEAM_MEMBER,
    designation: designation || DESIGNATIONS.OTHER,
    teamLeader: resolvedTeamLeaderId,
    createdBy: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: 'Team Member created successfully',
    data: { user: teamMember },
  });
};

const updateUserDesignation = async (req, res) => {
  const targetUser = await User.findById(req.params.id);

  if (!targetUser) {
    throw new ApiError(404, 'User not found.');
  }

  if (req.user.role === ROLES.TEAM_LEADER) {
    if (
      targetUser.role !== ROLES.TEAM_MEMBER ||
      (targetUser.teamLeader &&
        targetUser.teamLeader.toString() !== req.user._id.toString())
    ) {
      throw new ApiError(
        403,
        'Team Leaders can only update designations for Team Members in their team.'
      );
    }
  }

  targetUser.designation = req.body.designation;
  await targetUser.save();

  res.status(200).json({
    success: true,
    message: 'User designation updated successfully',
    data: { user: targetUser },
  });
};

const listUsers = async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const filter = {};

  if (req.user.role === ROLES.TEAM_LEADER) {
    filter.role = ROLES.TEAM_MEMBER;
    filter.teamLeader = req.user._id;
  } else {
    if (query.role) {
      filter.role = query.role;
    }
    if (query.teamLeaderId) {
      filter.teamLeader = query.teamLeaderId;
    }
  }

  if (query.designation) {
    filter.designation = query.designation;
  }

  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === 'true';
  }

  const users = await User.find(filter)
    .populate('teamLeader', 'name email phone role designation')
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    count: users.length,
    data: { users },
  });
};

const deactivateUser = async (req, res) => {
  const targetUser = await User.findById(req.params.id);

  if (!targetUser) {
    throw new ApiError(404, 'User not found.');
  }

  ensureCanManageTarget(req.user, targetUser, 'deactivate');

  if (!targetUser.isActive) {
    throw new ApiError(400, 'User account is already deactivated.');
  }

  targetUser.isActive = false;
  targetUser.deactivatedAt = new Date();
  targetUser.deactivatedBy = req.user._id;
  await targetUser.save();

  res.status(200).json({
    success: true,
    message: 'User deactivated successfully',
    data: { user: targetUser },
  });
};

const activateUser = async (req, res) => {
  const targetUser = await User.findById(req.params.id);

  if (!targetUser) {
    throw new ApiError(404, 'User not found.');
  }

  ensureCanManageTarget(req.user, targetUser, 'activate');

  if (targetUser.isActive) {
    throw new ApiError(400, 'User account is already active.');
  }

  targetUser.isActive = true;
  targetUser.deactivatedAt = null;
  targetUser.deactivatedBy = null;
  await targetUser.save();

  res.status(200).json({
    success: true,
    message: 'User activated successfully',
    data: { user: targetUser },
  });
};

const deleteUser = async (req, res) => {
  const targetUser = await User.findById(req.params.id);

  if (!targetUser) {
    throw new ApiError(404, 'User not found.');
  }

  ensureCanManageTarget(req.user, targetUser, 'delete');

  if (targetUser.role === ROLES.TEAM_LEADER) {
    await User.updateMany(
      { teamLeader: targetUser._id },
      { $set: { teamLeader: null } }
    );
  }

  await Promise.all([
    CalendarEvent.updateMany(
      { assignees: targetUser._id },
      { $pull: { assignees: targetUser._id } }
    ),
    Notification.deleteMany({ recipient: targetUser._id }),
  ]);

  await targetUser.deleteOne();

  res.status(200).json({
    success: true,
    message: 'User deleted permanently',
    data: {
      deletedUserId: targetUser._id,
      role: targetUser.role,
    },
  });
};

module.exports = {
  createHr,
  createTeamLeader,
  createTeamMember,
  updateUserDesignation,
  listUsers,
  deactivateUser,
  activateUser,
  deleteUser,
};
