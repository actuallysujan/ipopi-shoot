const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const User = require('../models/User');
const CalendarEvent = require('../models/CalendarEvent');
const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const { ROLES, DESIGNATIONS } = require('../constants/roles');
const { EXPENSE_STATUSES } = require('../constants/expense');
const storageService = require('../services/storage.service');
const { sendNotificationToUsers } = require('../services/notification.service');

const resolveExpenseDate = ({ expenseDate, date, time }) => {
  if (expenseDate) {
    return new Date(expenseDate);
  }
  if (date) {
    const timePart = time
      ? time.length === 5
        ? `${time}:00`
        : time
      : '00:00:00';
    // Append +05:30 if default timezone is Asia/Kolkata, otherwise parse ISO
    const offsetSuffix = env.defaultTimezone === 'Asia/Kolkata' ? '+05:30' : 'Z';
    const parsed = new Date(`${date}T${timePart}${offsetSuffix}`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  return new Date();
};

const getTeamLeaderAllowedUserIds = async (leaderId) => {
  const members = await User.find({
    role: ROLES.TEAM_MEMBER,
    $or: [{ createdBy: leaderId }, { teamLeader: leaderId }],
  }).select('_id');
  return [leaderId.toString(), ...members.map((m) => m._id.toString())];
};

const buildRoleScopeFilter = async (actor, requestedUserId = null) => {
  if (actor.role === ROLES.SUPER_ADMIN || actor.role === ROLES.HR) {
    if (requestedUserId) {
      return { user: new mongoose.Types.ObjectId(requestedUserId) };
    }
    return {};
  }

  if (actor.role === ROLES.TEAM_LEADER) {
    const allowedIds = await getTeamLeaderAllowedUserIds(actor._id);
    if (requestedUserId) {
      if (!allowedIds.includes(requestedUserId.toString())) {
        throw new ApiError(
          403,
          'Team Leaders can only view expenses for themselves or their team members.'
        );
      }
      return { user: new mongoose.Types.ObjectId(requestedUserId) };
    }
    return {
      user: { $in: allowedIds.map((id) => new mongoose.Types.ObjectId(id)) },
    };
  }

  // TEAM_MEMBER
  if (requestedUserId && requestedUserId.toString() !== actor._id.toString()) {
    throw new ApiError(403, 'You can only view your own expenses.');
  }
  return { user: actor._id };
};

const canViewExpense = async (actor, expense) => {
  if (actor.role === ROLES.SUPER_ADMIN || actor.role === ROLES.HR) {
    return true;
  }
  const ownerId = (expense.user?._id || expense.user).toString();
  if (ownerId === actor._id.toString()) {
    return true;
  }
  if (actor.role === ROLES.TEAM_LEADER) {
    const allowedIds = await getTeamLeaderAllowedUserIds(actor._id);
    return allowedIds.includes(ownerId);
  }
  return false;
};

const notifyHrReviewers = async (submitter, expense) => {
  let reviewers = await User.find({
    role: ROLES.HR,
    isActive: true,
    _id: { $ne: submitter._id },
  }).select('_id');

  // Fall back to Super Admins if no HR account exists yet
  if (reviewers.length === 0) {
    reviewers = await User.find({
      role: ROLES.SUPER_ADMIN,
      isActive: true,
      _id: { $ne: submitter._id },
    }).select('_id');
  }

  if (reviewers.length === 0) return;

  const designationLabel = expense.userDesignation || submitter.designation || 'crew';
  await sendNotificationToUsers(
    reviewers.map((r) => r._id),
    {
      title: `New Expense Submitted: ${expense.currency} ${expense.amount}`,
      body: `${submitter.name} (${designationLabel}) submitted "${expense.title}" for HR review.`,
      type: 'expense_submitted',
      expenseId: expense._id,
      data: {
        amount: String(expense.amount),
        currency: expense.currency,
        category: expense.category,
        userId: submitter._id.toString(),
        designation: designationLabel,
      },
    }
  );
};

const createExpense = async (req, res) => {
  const files = req.billFiles || [];
  if (files.length === 0) {
    throw new ApiError(
      400,
      'Please attach at least one complete bill photograph using the "bills" (or "bill") file field.'
    );
  }

  const {
    title,
    description,
    category,
    amount,
    currency,
    expenseDate: rawExpenseDate,
    date,
    time,
    timezone,
    shootEventId,
    designation,
  } = req.body;

  if (shootEventId) {
    const shootExists = await CalendarEvent.exists({ _id: shootEventId });
    if (!shootExists) {
      throw new ApiError(404, 'Linked shootEventId was not found.');
    }
  }

  const resolvedDate = resolveExpenseDate({
    expenseDate: rawExpenseDate,
    date,
    time,
  });

  // Upload bill photographs to Supabase Storage
  const uploadedBills = await storageService.uploadBillFiles(
    files,
    req.user._id.toString()
  );

  let expense;
  try {
    expense = await Expense.create({
      user: req.user._id,
      userDesignation:
        designation || req.user.designation || DESIGNATIONS.CREW,
      title,
      description: description || '',
      category,
      amount,
      currency,
      expenseDate: resolvedDate,
      timezone: timezone || env.defaultTimezone,
      shootEvent: shootEventId || null,
      bills: uploadedBills,
      status: EXPENSE_STATUSES.PENDING,
      submittedAt: new Date(),
    });
  } catch (dbErr) {
    // Clean up uploaded files if DB document save fails
    await storageService.deleteBillFiles(
      uploadedBills.map((b) => b.storagePath)
    );
    throw dbErr;
  }

  const populated = await Expense.findById(expense._id)
    .populate('user', 'name email phone role designation')
    .populate('shootEvent', 'title eventType startAt endAt location');

  await notifyHrReviewers(req.user, expense);

  res.status(201).json({
    success: true,
    message: 'Expense and bill photograph(s) submitted to HR successfully',
    data: { expense: populated },
  });
};

const listExpenses = async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 30;
  const skip = (page - 1) * limit;

  const scopeFilter = await buildRoleScopeFilter(req.user, query.userId);
  const filter = { ...scopeFilter };

  if (query.status) {
    filter.status = query.status;
  }
  if (query.category) {
    filter.category = query.category;
  }
  if (query.designation) {
    filter.userDesignation = query.designation;
  }
  if (query.shootEventId) {
    filter.shootEvent = new mongoose.Types.ObjectId(query.shootEventId);
  }
  if (query.from || query.to) {
    filter.expenseDate = {};
    if (query.from) filter.expenseDate.$gte = new Date(query.from);
    if (query.to) filter.expenseDate.$lte = new Date(query.to);
  }
  if (query.search) {
    const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ title: regex }, { description: regex }];
  }

  const [expenses, total] = await Promise.all([
    Expense.find(filter)
      .populate('user', 'name email phone role designation')
      .populate('reviewedBy', 'name email role')
      .populate('shootEvent', 'title eventType startAt endAt location')
      .sort({ expenseDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Expense.countDocuments(filter),
  ]);

  res.status(200).json({
    success: true,
    count: expenses.length,
    data: {
      expenses,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    },
  });
};

const getExpenseSummary = async (req, res) => {
  const query = req.validatedQuery || req.query || {};
  const scopeFilter = await buildRoleScopeFilter(req.user, query.userId);
  const match = { ...scopeFilter };

  if (query.designation) {
    match.userDesignation = query.designation;
  }
  if (query.category) {
    match.category = query.category;
  }
  if (query.shootEventId) {
    match.shootEvent = new mongoose.Types.ObjectId(query.shootEventId);
  }
  if (query.from || query.to) {
    match.expenseDate = {};
    if (query.from) match.expenseDate.$gte = new Date(query.from);
    if (query.to) match.expenseDate.$lte = new Date(query.to);
  }

  const statusAccumulators = {
    totalAmount: { $sum: '$amount' },
    approvedAmount: {
      $sum: {
        $cond: [{ $eq: ['$status', EXPENSE_STATUSES.APPROVED] }, '$amount', 0],
      },
    },
    pendingAmount: {
      $sum: {
        $cond: [{ $eq: ['$status', EXPENSE_STATUSES.PENDING] }, '$amount', 0],
      },
    },
    rejectedAmount: {
      $sum: {
        $cond: [{ $eq: ['$status', EXPENSE_STATUSES.REJECTED] }, '$amount', 0],
      },
    },
    totalCount: { $sum: 1 },
    approvedCount: {
      $sum: {
        $cond: [{ $eq: ['$status', EXPENSE_STATUSES.APPROVED] }, 1, 0],
      },
    },
    pendingCount: {
      $sum: {
        $cond: [{ $eq: ['$status', EXPENSE_STATUSES.PENDING] }, 1, 0],
      },
    },
    rejectedCount: {
      $sum: {
        $cond: [{ $eq: ['$status', EXPENSE_STATUSES.REJECTED] }, 1, 0],
      },
    },
  };

  const [overallArr, byUserRaw, byDesignation, byCategory] = await Promise.all([
    Expense.aggregate([
      { $match: match },
      { $group: { _id: null, ...statusAccumulators } },
    ]),
    Expense.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$user',
          ...statusAccumulators,
          lastExpenseAt: { $max: '$expenseDate' },
        },
      },
      { $sort: { totalAmount: -1 } },
    ]),
    Expense.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$userDesignation',
          ...statusAccumulators,
        },
      },
      { $sort: { totalAmount: -1 } },
    ]),
    Expense.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$category',
          ...statusAccumulators,
        },
      },
      { $sort: { totalAmount: -1 } },
    ]),
  ]);

  const populatedUsers = await User.find({
    _id: { $in: byUserRaw.map((item) => item._id) },
  }).select('name email phone role designation isActive');

  const userMap = new Map(
    populatedUsers.map((u) => [u._id.toString(), u.toJSON()])
  );

  const byUser = byUserRaw.map(({ _id, ...stats }) => ({
    user: userMap.get(_id.toString()) || { _id },
    ...stats,
  }));

  const emptyTotals = {
    totalAmount: 0,
    approvedAmount: 0,
    pendingAmount: 0,
    rejectedAmount: 0,
    totalCount: 0,
    approvedCount: 0,
    pendingCount: 0,
    rejectedCount: 0,
  };

  const totals = overallArr[0]
    ? { ...emptyTotals, ...overallArr[0], _id: undefined }
    : emptyTotals;
  delete totals._id;

  res.status(200).json({
    success: true,
    data: {
      totals,
      byUser,
      byDesignation: byDesignation.map(({ _id, ...rest }) => ({
        designation: _id,
        ...rest,
      })),
      byCategory: byCategory.map(({ _id, ...rest }) => ({
        category: _id,
        ...rest,
      })),
    },
  });
};

const getUserExpenseLedger = async (req, res) => {
  const { userId } = req.params;
  const query = req.validatedQuery || req.query || {};

  const scopeFilter = await buildRoleScopeFilter(req.user, userId);
  const targetUser = await User.findById(userId).select(
    'name email phone role designation isActive'
  );

  if (!targetUser) {
    throw new ApiError(404, 'User not found.');
  }

  const filter = { ...scopeFilter };
  if (query.status) filter.status = query.status;
  if (query.category) filter.category = query.category;
  if (query.from || query.to) {
    filter.expenseDate = {};
    if (query.from) filter.expenseDate.$gte = new Date(query.from);
    if (query.to) filter.expenseDate.$lte = new Date(query.to);
  }

  const expenses = await Expense.find(filter)
    .populate('reviewedBy', 'name email role')
    .populate('shootEvent', 'title eventType startAt endAt location')
    .sort({ expenseDate: -1 });

  const summary = expenses.reduce(
    (acc, exp) => {
      acc.totalAmount += exp.amount;
      acc.totalCount += 1;
      if (exp.status === EXPENSE_STATUSES.APPROVED) {
        acc.approvedAmount += exp.amount;
        acc.approvedCount += 1;
      } else if (exp.status === EXPENSE_STATUSES.PENDING) {
        acc.pendingAmount += exp.amount;
        acc.pendingCount += 1;
      } else if (exp.status === EXPENSE_STATUSES.REJECTED) {
        acc.rejectedAmount += exp.amount;
        acc.rejectedCount += 1;
      }
      return acc;
    },
    {
      totalAmount: 0,
      approvedAmount: 0,
      pendingAmount: 0,
      rejectedAmount: 0,
      totalCount: 0,
      approvedCount: 0,
      pendingCount: 0,
      rejectedCount: 0,
    }
  );

  res.status(200).json({
    success: true,
    data: {
      user: targetUser,
      summary,
      expenses,
    },
  });
};

const getExpenseById = async (req, res) => {
  const expense = await Expense.findById(req.params.id)
    .populate('user', 'name email phone role designation')
    .populate('reviewedBy', 'name email role')
    .populate('shootEvent', 'title eventType startAt endAt location');

  if (!expense) {
    throw new ApiError(404, 'Expense not found.');
  }

  const allowed = await canViewExpense(req.user, expense);
  if (!allowed) {
    throw new ApiError(403, 'You do not have permission to view this expense.');
  }

  res.status(200).json({
    success: true,
    data: { expense },
  });
};

const approveExpense = async (req, res) => {
  const expense = await Expense.findById(req.params.id);

  if (!expense) {
    throw new ApiError(404, 'Expense not found.');
  }

  if (expense.status === EXPENSE_STATUSES.APPROVED) {
    throw new ApiError(400, 'This expense has already been approved.');
  }

  expense.status = EXPENSE_STATUSES.APPROVED;
  expense.reviewedBy = req.user._id;
  expense.reviewedAt = new Date();
  expense.reviewComment = req.body?.comment || null;
  await expense.save();

  const populated = await Expense.findById(expense._id)
    .populate('user', 'name email phone role designation')
    .populate('reviewedBy', 'name email role')
    .populate('shootEvent', 'title eventType startAt endAt location');

  if (expense.user.toString() !== req.user._id.toString()) {
    await sendNotificationToUsers([expense.user], {
      title: `Expense Approved: ${expense.title}`,
      body: `Your expense of ${expense.currency} ${expense.amount} was approved by ${req.user.name}.`,
      type: 'expense_approved',
      expenseId: expense._id,
      data: {
        status: EXPENSE_STATUSES.APPROVED,
        amount: String(expense.amount),
        currency: expense.currency,
      },
    });
  }

  res.status(200).json({
    success: true,
    message: 'Expense approved successfully',
    data: { expense: populated },
  });
};

const rejectExpense = async (req, res) => {
  const expense = await Expense.findById(req.params.id);

  if (!expense) {
    throw new ApiError(404, 'Expense not found.');
  }

  const reason = req.body.reason || req.body.comment;

  expense.status = EXPENSE_STATUSES.REJECTED;
  expense.reviewedBy = req.user._id;
  expense.reviewedAt = new Date();
  expense.reviewComment = reason;
  await expense.save();

  const populated = await Expense.findById(expense._id)
    .populate('user', 'name email phone role designation')
    .populate('reviewedBy', 'name email role')
    .populate('shootEvent', 'title eventType startAt endAt location');

  if (expense.user.toString() !== req.user._id.toString()) {
    await sendNotificationToUsers([expense.user], {
      title: `Expense Rejected: ${expense.title}`,
      body: `Your expense of ${expense.currency} ${expense.amount} was rejected by ${req.user.name}. Reason: ${reason}`,
      type: 'expense_rejected',
      expenseId: expense._id,
      data: {
        status: EXPENSE_STATUSES.REJECTED,
        reason,
      },
    });
  }

  res.status(200).json({
    success: true,
    message: 'Expense rejected',
    data: { expense: populated },
  });
};

const updateExpense = async (req, res) => {
  const expense = await Expense.findById(req.params.id);

  if (!expense) {
    throw new ApiError(404, 'Expense not found.');
  }

  if (expense.user.toString() !== req.user._id.toString()) {
    throw new ApiError(403, 'You can only edit expenses that you submitted.');
  }

  if (expense.status === EXPENSE_STATUSES.APPROVED) {
    throw new ApiError(400, 'Approved expenses are locked and cannot be edited.');
  }

  const updates = req.body;
  const files = req.billFiles || [];

  if (updates.shootEventId) {
    const shootExists = await CalendarEvent.exists({ _id: updates.shootEventId });
    if (!shootExists) {
      throw new ApiError(404, 'Linked shootEventId was not found.');
    }
    expense.shootEvent = updates.shootEventId;
  } else if (updates.shootEventId === null) {
    expense.shootEvent = null;
  }

  if (updates.expenseDate || updates.date) {
    expense.expenseDate = resolveExpenseDate({
      expenseDate: updates.expenseDate,
      date: updates.date,
      time: updates.time,
    });
  }

  for (const field of ['title', 'description', 'category', 'amount', 'currency', 'timezone']) {
    if (updates[field] !== undefined) {
      expense[field] = updates[field];
    }
  }

  let oldBillPathsToDelete = [];
  if (files.length > 0) {
    const replaceAll = updates.replaceBills === 'true';
    if (!replaceAll && expense.bills.length + files.length > env.expenses.maxBillsPerExpense) {
      throw new ApiError(
        400,
        `Total bills cannot exceed ${env.expenses.maxBillsPerExpense}. Pass replaceBills="true" to replace existing bill photos.`
      );
    }

    const newBills = await storageService.uploadBillFiles(
      files,
      req.user._id.toString()
    );
    if (replaceAll) {
      oldBillPathsToDelete = expense.bills.map((b) => b.storagePath);
      expense.bills = newBills;
    } else {
      expense.bills.push(...newBills);
    }
  }

  const wasRejected = expense.status === EXPENSE_STATUSES.REJECTED;
  if (wasRejected) {
    // Re-submit to HR upon editing a rejected expense
    expense.status = EXPENSE_STATUSES.PENDING;
    expense.submittedAt = new Date();
    expense.reviewedBy = null;
    expense.reviewedAt = null;
    expense.reviewComment = null;
  }

  await expense.save();

  if (oldBillPathsToDelete.length > 0) {
    await storageService.deleteBillFiles(oldBillPathsToDelete);
  }

  if (wasRejected) {
    await notifyHrReviewers(req.user, expense);
  }

  const populated = await Expense.findById(expense._id)
    .populate('user', 'name email phone role designation')
    .populate('reviewedBy', 'name email role')
    .populate('shootEvent', 'title eventType startAt endAt location');

  res.status(200).json({
    success: true,
    message: wasRejected
      ? 'Expense updated and resubmitted to HR'
      : 'Expense updated successfully',
    data: { expense: populated },
  });
};

const deleteExpense = async (req, res) => {
  const expense = await Expense.findById(req.params.id);

  if (!expense) {
    throw new ApiError(404, 'Expense not found.');
  }

  const isOwner = expense.user.toString() === req.user._id.toString();
  const isSuperAdmin = req.user.role === ROLES.SUPER_ADMIN;

  if (!isOwner && !isSuperAdmin) {
    throw new ApiError(403, 'You do not have permission to delete this expense.');
  }

  if (isOwner && !isSuperAdmin && expense.status === EXPENSE_STATUSES.APPROVED) {
    throw new ApiError(400, 'Approved expenses cannot be deleted by the submitter.');
  }

  const billPaths = (expense.bills || []).map((b) => b.storagePath);
  await expense.deleteOne();
  await storageService.deleteBillFiles(billPaths);

  res.status(200).json({
    success: true,
    message: 'Expense and associated bill photograph(s) deleted successfully',
    data: { deletedExpenseId: expense._id },
  });
};

module.exports = {
  createExpense,
  listExpenses,
  getExpenseSummary,
  getUserExpenseLedger,
  getExpenseById,
  approveExpense,
  rejectExpense,
  updateExpense,
  deleteExpense,
};
