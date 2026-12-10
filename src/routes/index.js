const express = require('express');
const authRoutes = require('./auth.routes');
const userRoutes = require('./user.routes');
const calendarRoutes = require('./calendar.routes');
const notificationRoutes = require('./notification.routes');
const expenseRoutes = require('./expense.routes');

const router = express.Router();

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/calendar', calendarRoutes);
router.use('/notifications', notificationRoutes);
router.use('/expenses', expenseRoutes);

module.exports = router;
