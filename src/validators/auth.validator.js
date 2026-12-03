const { z } = require('zod');

const loginSchema = z.object({
  body: z.object({
    email: z
      .string({ error: 'Email is required' })
      .trim()
      .toLowerCase()
      .email('Please provide a valid email address'),
    password: z
      .string({ error: 'Password is required' })
      .min(1, 'Password is required'),
  }),
});

module.exports = {
  loginSchema,
};
