const { connectDB, disconnectDB } = require('../config/db');
const env = require('../config/env');
const User = require('../models/User');
const { ROLES } = require('../constants/roles');

const seedSuperAdmin = async () => {
  try {
    if (!env.superAdmin.email || !env.superAdmin.password) {
      throw new Error(
        'SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be set in your .env file before running `npm run seed`.'
      );
    }

    await connectDB();

    const email = env.superAdmin.email.toLowerCase().trim();
    const existingUser = await User.findOne({ email });

    if (existingUser) {
      console.log(
        `[Seed] User with email "${email}" already exists (role: ${existingUser.role}). Skipping.`
      );
      return;
    }

    const admin = await User.create({
      name: env.superAdmin.name,
      email,
      password: env.superAdmin.password,
      role: ROLES.SUPER_ADMIN,
      isActive: true,
    });

    console.log(
      `[Seed] Super Admin created successfully: ${admin.email} (id: ${admin._id})`
    );
  } catch (error) {
    console.error('[Seed] Failed to seed Super Admin:', error.message);
    process.exitCode = 1;
  } finally {
    await disconnectDB();
  }
};

seedSuperAdmin();
