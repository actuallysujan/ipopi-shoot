const express = require('express');
const expenseController = require('../controllers/expense.controller');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { uploadExpenseBills } = require('../middlewares/upload.middleware');
const validate = require('../middlewares/validate.middleware');
const { ROLES } = require('../constants/roles');
const {
  createExpenseSchema,
  updateExpenseSchema,
  approveExpenseSchema,
  rejectExpenseSchema,
  expenseIdParamSchema,
  userExpenseParamSchema,
  listExpensesQuerySchema,
} = require('../validators/expense.validator');

const router = express.Router();

// All expense endpoints require authentication
router.use(authenticate);

// Aggregated expense tracker (by user, designation like photographer/model, and category)
router.get(
  '/summary',
  validate(listExpensesQuerySchema),
  expenseController.getExpenseSummary
);

// Per-user expense ledger (e.g. view a specific photographer's or model's full expense history)
router.get(
  '/users/:userId',
  validate(userExpenseParamSchema),
  expenseController.getUserExpenseLedger
);

// List expenses (HR & Super Admin see all; Team Leader sees team; Member sees own)
router.get(
  '/',
  validate(listExpensesQuerySchema),
  expenseController.listExpenses
);

// Submit a new expense with complete bill photograph(s) (HR cannot add expenses)
router.post(
  '/',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER, ROLES.TEAM_MEMBER),
  uploadExpenseBills,
  validate(createExpenseSchema),
  expenseController.createExpense
);

// Get single expense details & bill photo URLs
router.get(
  '/:id',
  validate(expenseIdParamSchema),
  expenseController.getExpenseById
);

// HR / Super Admin: Approve expense
router.patch(
  '/:id/approve',
  authorize(ROLES.HR, ROLES.SUPER_ADMIN),
  validate(approveExpenseSchema),
  expenseController.approveExpense
);

// HR / Super Admin: Reject expense
router.patch(
  '/:id/reject',
  authorize(ROLES.HR, ROLES.SUPER_ADMIN),
  validate(rejectExpenseSchema),
  expenseController.rejectExpense
);

// Submitter: Edit pending/rejected expense or attach/replace bill photos (HR cannot add/edit expenses)
router.patch(
  '/:id',
  authorize(ROLES.SUPER_ADMIN, ROLES.TEAM_LEADER, ROLES.TEAM_MEMBER),
  uploadExpenseBills,
  validate(updateExpenseSchema),
  expenseController.updateExpense
);

// Delete expense (submitter for pending/rejected, or Super Admin)
router.delete(
  '/:id',
  validate(expenseIdParamSchema),
  expenseController.deleteExpense
);

module.exports = router;
