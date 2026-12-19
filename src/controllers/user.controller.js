const User = require('../models/User');
const CalendarEvent = require('../models/CalendarEvent');
const Notification = require('../models/Notification');
const ApiError = require('../utils/ApiError');
const storageService = require('../services/storage.service');
const { ROLES, DESIGNATIONS } = require('../constants/roles');

const ensureSuperAdminSelfGuard = (actor, targetUser, actionLabel) => {
  if (actor._id.toString() === targetUser._id.toString()) {
    throw new ApiError(400, `You cannot ${actionLabel} your own account.`);
  }
  if (actor.role !== ROLES.SUPER_ADMIN) {
    throw new ApiError(403, `Only Super-Admin can ${actionLabel} users.`);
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
    designation: designation || null,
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
    designation: designation || null,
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
        'Team Leaders can only assign new users to their own team.'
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
        'Cannot assign a user to a deactivated Team Leader.'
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
    designation: designation || DESIGNATIONS.CREW,
    teamLeader: resolvedTeamLeaderId,
    createdBy: req.user._id,
  });

  res.status(201).json({
    success: true,
    message: 'User created successfully',
    data: { user: teamMember },
  });
};

const updateUserDesignation = async (req, res) => {
  const targetUser = await User.findById(req.params.id);

  if (!targetUser) {
    throw new ApiError(404, 'User not found.');
  }

  if (req.user.role === ROLES.TEAM_LEADER) {
    const isAddedByLeader =
      (targetUser.createdBy &&
        targetUser.createdBy.toString() === req.user._id.toString()) ||
      (targetUser.teamLeader &&
        targetUser.teamLeader.toString() === req.user._id.toString());

    if (targetUser.role !== ROLES.TEAM_MEMBER || !isAddedByLeader) {
      throw new ApiError(
        403,
        'Team Leaders can only update designations for users they added.'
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
    // Team Leader only sees users they added
    filter.role = ROLES.TEAM_MEMBER;
    filter.$or = [
      { createdBy: req.user._id },
      { teamLeader: req.user._id },
    ];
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

  if (query.presenceStatus) {
    filter.presenceStatus = query.presenceStatus;
  }

  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === 'true';
  }

  const users = await User.find(filter)
    .populate('teamLeader', 'name email phone role designation')
    .populate(
      'lastKnownLocation.shootEvent',
      'title eventType startAt endAt location status'
    )
    .sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    count: users.length,
    data: { users },
  });
};

const updateMyLocationAndStatus = async (req, res) => {
  const {
    locationName,
    address,
    latitude,
    longitude,
    status,
    shootEventId,
  } = req.body;

  const user = await User.findById(req.user._id);
  const files = req.sitePhotoFiles || [];

  if (shootEventId) {
    const shootExists = await CalendarEvent.exists({ _id: shootEventId });
    if (!shootExists) {
      throw new ApiError(404, 'Linked shootEventId was not found.');
    }
  }

  let uploadedPhotoUrl = user.lastKnownLocation?.sitePhotoUrl || null;
  if (files.length > 0) {
    const uploaded = await storageService.uploadSitePhotoFiles(
      files,
      user._id.toString()
    );
    if (uploaded.length > 0) {
      uploadedPhotoUrl = uploaded[0].url;
    }
  }

  if (status) {
    user.presenceStatus = status;
  }

  const resolvedLat =
    latitude !== undefined
      ? Number(latitude)
      : user.lastKnownLocation?.latitude ?? null;
  const resolvedLng =
    longitude !== undefined
      ? Number(longitude)
      : user.lastKnownLocation?.longitude ?? null;
  const mapsUrl =
    resolvedLat !== null && resolvedLng !== null
      ? `https://www.google.com/maps?q=${resolvedLat},${resolvedLng}`
      : user.lastKnownLocation?.mapsUrl || null;

  user.lastKnownLocation = {
    locationName:
      locationName ||
      address ||
      user.lastKnownLocation?.locationName ||
      null,
    latitude: resolvedLat,
    longitude: resolvedLng,
    mapsUrl,
    sitePhotoUrl: uploadedPhotoUrl,
    shootEvent:
      shootEventId !== undefined
        ? shootEventId || null
        : user.lastKnownLocation?.shootEvent || null,
    updatedAt: new Date(),
  };

  await user.save();

  const populated = await User.findById(user._id).populate(
    'lastKnownLocation.shootEvent',
    'title eventType startAt endAt location status'
  );

  res.status(200).json({
    success: true,
    message: 'Location and status updated successfully',
    data: {
      presenceStatus: populated.presenceStatus,
      lastKnownLocation: populated.lastKnownLocation,
      user: populated,
    },
  });
};

const trackUserLocations = async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const filter = { isActive: true };

  if (req.user.role === ROLES.TEAM_LEADER) {
    // Team Leader can only view shoot locations of users they added
    filter.role = ROLES.TEAM_MEMBER;
    filter.$or = [
      { createdBy: req.user._id },
      { teamLeader: req.user._id },
    ];
  } else if (query.role) {
    filter.role = query.role;
  }

  if (query.designation) {
    filter.designation = query.designation;
  }
  if (query.presenceStatus) {
    filter.presenceStatus = query.presenceStatus;
  }
  if (query.shootEventId) {
    filter['lastKnownLocation.shootEvent'] = query.shootEventId;
  }

  const users = await User.find(filter)
    .select(
      'name email phone role designation teamLeader presenceStatus lastKnownLocation lastLoginAt'
    )
    .populate('teamLeader', 'name email role')
    .populate(
      'lastKnownLocation.shootEvent',
      'title eventType startAt endAt location status'
    )
    .sort({ 'lastKnownLocation.updatedAt': -1, name: 1 });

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

  ensureSuperAdminSelfGuard(req.user, targetUser, 'deactivate');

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

  ensureSuperAdminSelfGuard(req.user, targetUser, 'activate');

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

  ensureSuperAdminSelfGuard(req.user, targetUser, 'delete');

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
  updateMyLocationAndStatus,
  trackUserLocations,
  deactivateUser,
  activateUser,
  deleteUser,
};
