const jwt = require('jsonwebtoken');
const env = require('../config/env');

const ensureJwtSecret = () => {
  if (!env.jwtSecret) {
    throw new Error('JWT_SECRET is not configured in environment variables.');
  }
  return env.jwtSecret;
};

const generateToken = (payload) => {
  return jwt.sign(payload, ensureJwtSecret(), {
    expiresIn: env.jwtExpiresIn,
  });
};

const verifyToken = (token) => {
  return jwt.verify(token, ensureJwtSecret());
};

module.exports = {
  generateToken,
  verifyToken,
};
