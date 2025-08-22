const express = require('express');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const User = require('../models/User');
const { authenticate, authorize } = require('../middleware/auth');
const { getRedisClient } = require('../config/redis');
const logger = require('../utils/logger');

const router = express.Router();

// Validation middleware
const validateRegistration = [
  body('badgeNumber').isLength({ min: 3, max: 20 }).withMessage('Badge number must be 3-20 characters'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters'),
  body('firstName').trim().isLength({ min: 2, max: 100 }).withMessage('First name must be 2-100 characters'),
  body('lastName').trim().isLength({ min: 2, max: 100 }).withMessage('Last name must be 2-100 characters'),
  body('phoneNumber').optional().isMobilePhone().withMessage('Valid phone number is required'),
  body('role').isIn(['officer', 'supervisor', 'admin', 'super_admin']).withMessage('Invalid role'),
  body('rank').optional().trim().isLength({ max: 50 }).withMessage('Rank must be max 50 characters'),
  body('stationId').optional().isInt({ min: 1 }).withMessage('Station ID must be a positive integer'),
  body('department').optional().trim().isLength({ max: 100 }).withMessage('Department must be max 100 characters')
];

const validateLogin = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('password').notEmpty().withMessage('Password is required')
];

const validatePasswordReset = [
  body('email').isEmail().normalizeEmail().withMessage('Valid email is required')
];

const validatePasswordChange = [
  body('currentPassword').notEmpty().withMessage('Current password is required'),
  body('newPassword').isLength({ min: 8 }).withMessage('New password must be at least 8 characters')
];

// Generate JWT token
const generateToken = (user) => {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      stationId: user.station_id,
      badgeNumber: user.badge_number
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
};

// Generate refresh token
const generateRefreshToken = (user) => {
  return jwt.sign(
    {
      id: user.id,
      type: 'refresh'
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d' }
  );
};

// @route   POST /api/v1/auth/register
// @desc    Register a new user
// @access  Private (Admin only)
router.post('/register', 
  authenticate, 
  authorize('admin', 'super_admin'),
  validateRegistration,
  async (req, res) => {
    try {
      // Check validation errors
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Validation failed',
            details: errors.array()
          }
        });
      }

      const {
        badgeNumber,
        email,
        password,
        firstName,
        lastName,
        phoneNumber,
        role,
        rank,
        stationId,
        department
      } = req.body;

      // Check if user already exists
      const existingUser = await User.findByEmail(email);
      if (existingUser) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'User with this email already exists',
            code: 'USER_EXISTS'
          }
        });
      }

      const existingBadge = await User.findByBadgeNumber(badgeNumber);
      if (existingBadge) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'User with this badge number already exists',
            code: 'BADGE_EXISTS'
          }
        });
      }

      // Create user
      const userData = {
        badgeNumber,
        email,
        password,
        firstName,
        lastName,
        phoneNumber,
        role,
        rank,
        stationId,
        department,
        createdBy: req.user.id
      };

      const user = await User.create(userData);

      // Remove password from response
      const { password_hash, ...userResponse } = user;

      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: userResponse
      });

    } catch (error) {
      logger.error('User registration error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to register user',
          code: 'REGISTRATION_FAILED'
        }
      });
    }
  }
);

// @route   POST /api/v1/auth/login
// @desc    Authenticate user & get token
// @access  Public
router.post('/login', validateLogin, async (req, res) => {
  try {
    // Check validation errors
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Validation failed',
          details: errors.array()
        }
      });
    }

    const { email, password } = req.body;

    // Find user by email
    const user = await User.findByEmail(email);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid credentials',
          code: 'INVALID_CREDENTIALS'
        }
      });
    }

    // Check if user is active
    if (!user.is_active) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Account is deactivated',
          code: 'ACCOUNT_DEACTIVATED'
        }
      });
    }

    // Verify password
    const isPasswordValid = await User.verifyPassword(user.id, password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid credentials',
          code: 'INVALID_CREDENTIALS'
        }
      });
    }

    // Update last login
    await User.updateLastLogin(user.id);

    // Generate tokens
    const token = generateToken(user);
    const refreshToken = generateRefreshToken(user);

    // Store refresh token in Redis
    const redisClient = getRedisClient();
    if (redisClient) {
      await redisClient.setEx(`refresh:${user.id}`, 7 * 24 * 60 * 60, refreshToken); // 7 days
    }

    // Remove password from response
    const { password_hash, ...userResponse } = user;

    logger.audit('User logged in', {
      userId: user.id,
      email: user.email,
      ip: req.ip
    });

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: userResponse,
        token,
        refreshToken
      }
    });

  } catch (error) {
    logger.error('Login error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Login failed',
        code: 'LOGIN_FAILED'
      }
    });
  }
});

// @route   POST /api/v1/auth/refresh
// @desc    Refresh access token
// @access  Public
router.post('/refresh', async (req, res) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Refresh token is required',
          code: 'REFRESH_TOKEN_REQUIRED'
        }
      });
    }

    // Verify refresh token
    const decoded = jwt.verify(refreshToken, process.env.JWT_SECRET);
    
    if (decoded.type !== 'refresh') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid refresh token',
          code: 'INVALID_REFRESH_TOKEN'
        }
      });
    }

    // Check if refresh token exists in Redis
    const redisClient = getRedisClient();
    if (redisClient) {
      const storedToken = await redisClient.get(`refresh:${decoded.id}`);
      if (!storedToken || storedToken !== refreshToken) {
        return res.status(401).json({
          success: false,
          error: {
            message: 'Refresh token not found or invalid',
            code: 'REFRESH_TOKEN_INVALID'
          }
        });
      }
    }

    // Get user
    const user = await User.findById(decoded.id);
    if (!user || !user.is_active) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'User not found or inactive',
          code: 'USER_INVALID'
        }
      });
    }

    // Generate new tokens
    const newToken = generateToken(user);
    const newRefreshToken = generateRefreshToken(user);

    // Update refresh token in Redis
    if (redisClient) {
      await redisClient.setEx(`refresh:${user.id}`, 7 * 24 * 60 * 60, newRefreshToken);
    }

    res.json({
      success: true,
      message: 'Token refreshed successfully',
      data: {
        token: newToken,
        refreshToken: newRefreshToken
      }
    });

  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid refresh token',
          code: 'INVALID_REFRESH_TOKEN'
        }
      });
    }

    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Refresh token expired',
          code: 'REFRESH_TOKEN_EXPIRED'
        }
      });
    }

    logger.error('Token refresh error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Token refresh failed',
        code: 'REFRESH_FAILED'
      }
    });
  }
});

// @route   POST /api/v1/auth/logout
// @desc    Logout user (invalidate token)
// @access  Private
router.post('/logout', authenticate, async (req, res) => {
  try {
    const token = req.headers.authorization?.split(' ')[1];
    
    if (token) {
      // Add token to blacklist in Redis
      const redisClient = getRedisClient();
      if (redisClient) {
        await redisClient.setEx(`blacklist:${token}`, 24 * 60 * 60, '1'); // 24 hours
      }
    }

    // Remove refresh token
    const redisClient = getRedisClient();
    if (redisClient) {
      await redisClient.del(`refresh:${req.user.id}`);
    }

    logger.audit('User logged out', {
      userId: req.user.id,
      ip: req.ip
    });

    res.json({
      success: true,
      message: 'Logout successful'
    });

  } catch (error) {
    logger.error('Logout error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Logout failed',
        code: 'LOGOUT_FAILED'
      }
    });
  }
});

// @route   POST /api/v1/auth/forgot-password
// @desc    Send password reset email
// @access  Public
router.post('/forgot-password', validatePasswordReset, async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Validation failed',
          details: errors.array()
        }
      });
    }

    const { email } = req.body;

    // Check if user exists
    const user = await User.findByEmail(email);
    if (!user) {
      // Don't reveal if user exists or not
      return res.json({
        success: true,
        message: 'If an account with that email exists, a password reset link has been sent'
      });
    }

    // Generate reset token
    const resetToken = jwt.sign(
      { id: user.id, type: 'password_reset' },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    // Store reset token in Redis
    const redisClient = getRedisClient();
    if (redisClient) {
      await redisClient.setEx(`reset:${user.id}`, 3600, resetToken); // 1 hour
    }

    // TODO: Send email with reset link
    // For now, just return the token (in production, send email)
    
    logger.audit('Password reset requested', {
      userId: user.id,
      email: user.email,
      ip: req.ip
    });

    res.json({
      success: true,
      message: 'Password reset link sent to your email',
      data: {
        resetToken: process.env.NODE_ENV === 'development' ? resetToken : undefined
      }
    });

  } catch (error) {
    logger.error('Forgot password error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to process password reset request',
        code: 'PASSWORD_RESET_FAILED'
      }
    });
  }
});

// @route   POST /api/v1/auth/reset-password
// @desc    Reset password with token
// @access  Public
router.post('/reset-password', async (req, res) => {
  try {
    const { token, newPassword } = req.body;

    if (!token || !newPassword) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Token and new password are required',
          code: 'MISSING_FIELDS'
        }
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Password must be at least 8 characters',
          code: 'PASSWORD_TOO_SHORT'
        }
      });
    }

    // Verify reset token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    if (decoded.type !== 'password_reset') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid reset token',
          code: 'INVALID_RESET_TOKEN'
        }
      });
    }

    // Check if reset token exists in Redis
    const redisClient = getRedisClient();
    if (redisClient) {
      const storedToken = await redisClient.get(`reset:${decoded.id}`);
      if (!storedToken || storedToken !== token) {
        return res.status(401).json({
          success: false,
          error: {
            message: 'Reset token not found or invalid',
            code: 'RESET_TOKEN_INVALID'
          }
        });
      }
    }

    // Update password
    await User.updatePassword(decoded.id, newPassword, decoded.id);

    // Remove reset token from Redis
    if (redisClient) {
      await redisClient.del(`reset:${decoded.id}`);
    }

    logger.audit('Password reset completed', {
      userId: decoded.id,
      ip: req.ip
    });

    res.json({
      success: true,
      message: 'Password reset successful'
    });

  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid reset token',
          code: 'INVALID_RESET_TOKEN'
        }
      });
    }

    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Reset token expired',
          code: 'RESET_TOKEN_EXPIRED'
        }
      });
    }

    logger.error('Reset password error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Password reset failed',
        code: 'PASSWORD_RESET_FAILED'
      }
    });
  }
});

// @route   POST /api/v1/auth/change-password
// @desc    Change password (authenticated user)
// @access  Private
router.post('/change-password', 
  authenticate, 
  validatePasswordChange,
  async (req, res) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Validation failed',
            details: errors.array()
          }
        });
      }

      const { currentPassword, newPassword } = req.body;

      // Verify current password
      const isCurrentPasswordValid = await User.verifyPassword(req.user.id, currentPassword);
      if (!isCurrentPasswordValid) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Current password is incorrect',
            code: 'INCORRECT_CURRENT_PASSWORD'
          }
        });
      }

      // Update password
      await User.updatePassword(req.user.id, newPassword, req.user.id);

      logger.audit('Password changed', {
        userId: req.user.id,
        ip: req.ip
      });

      res.json({
        success: true,
        message: 'Password changed successfully'
      });

    } catch (error) {
      logger.error('Change password error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to change password',
          code: 'PASSWORD_CHANGE_FAILED'
        }
      });
    }
  }
);

// @route   GET /api/v1/auth/me
// @desc    Get current user profile
// @access  Private
router.get('/me', authenticate, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    
    if (!user) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'User not found',
          code: 'USER_NOT_FOUND'
        }
      });
    }

    // Remove password from response
    const { password_hash, ...userResponse } = user;

    res.json({
      success: true,
      data: userResponse
    });

  } catch (error) {
    logger.error('Get profile error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to get profile',
        code: 'PROFILE_FETCH_FAILED'
      }
    });
  }
});

// @route   PUT /api/v1/auth/me
// @desc    Update current user profile
// @access  Private
router.put('/me', authenticate, async (req, res) => {
  try {
    const { firstName, lastName, phoneNumber } = req.body;

    const updateData = {
      firstName,
      lastName,
      phoneNumber,
      updatedBy: req.user.id
    };

    const user = await User.update(req.user.id, updateData);

    if (!user) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'User not found',
          code: 'USER_NOT_FOUND'
        }
      });
    }

    // Remove password from response
    const { password_hash, ...userResponse } = user;

    res.json({
      success: true,
      message: 'Profile updated successfully',
      data: userResponse
    });

  } catch (error) {
    logger.error('Update profile error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to update profile',
        code: 'PROFILE_UPDATE_FAILED'
      }
    });
  }
});

module.exports = router;
