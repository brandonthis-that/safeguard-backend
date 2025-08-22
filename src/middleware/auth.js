const jwt = require('jsonwebtoken');
const { getRedisClient } = require('../config/redis');
const logger = require('../utils/logger');

const authenticate = async (req, res, next) => {
  try {
    let token;

    // Check for token in Authorization header
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    // Check for token in cookies
    if (!token && req.cookies?.token) {
      token = req.cookies.token;
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Access denied. No token provided.',
          code: 'NO_TOKEN'
        }
      });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Check if token is blacklisted (logout)
    const redisClient = getRedisClient();
    if (redisClient) {
      const isBlacklisted = await redisClient.get(`blacklist:${token}`);
      if (isBlacklisted) {
        return res.status(401).json({
          success: false,
          error: {
            message: 'Token has been invalidated.',
            code: 'TOKEN_INVALIDATED'
          }
        });
      }
    }

    // Add user info to request
    req.user = decoded;
    
    // Log authentication
    logger.security('User authenticated', {
      userId: decoded.id,
      email: decoded.email,
      role: decoded.role,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });

    next();
  } catch (error) {
    logger.security('Authentication failed', {
      error: error.message,
      ip: req.ip,
      userAgent: req.get('User-Agent')
    });

    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Invalid token.',
          code: 'INVALID_TOKEN'
        }
      });
    }

    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Token expired.',
          code: 'TOKEN_EXPIRED'
        }
      });
    }

    return res.status(500).json({
      success: false,
      error: {
        message: 'Authentication error.',
        code: 'AUTH_ERROR'
      }
    });
  }
};

// Role-based access control
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: {
          message: 'Authentication required.',
          code: 'AUTH_REQUIRED'
        }
      });
    }

    if (!roles.includes(req.user.role)) {
      logger.security('Access denied - insufficient role', {
        userId: req.user.id,
        userRole: req.user.role,
        requiredRoles: roles,
        url: req.originalUrl,
        method: req.method
      });

      return res.status(403).json({
        success: false,
        error: {
          message: 'Access denied. Insufficient permissions.',
          code: 'INSUFFICIENT_PERMISSIONS'
        }
      });
    }

    next();
  };
};

// Station-based access control
const authorizeStation = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      error: {
        message: 'Authentication required.',
        code: 'AUTH_REQUIRED'
      }
    });
  }

  // Super admins can access all stations
  if (req.user.role === 'super_admin') {
    return next();
  }

  // Check if user has access to the requested station
  const requestedStationId = req.params.stationId || req.body.stationId || req.query.stationId;
  
  if (requestedStationId && req.user.stationId !== requestedStationId) {
    logger.security('Access denied - station mismatch', {
      userId: req.user.id,
      userStation: req.user.stationId,
      requestedStation: requestedStationId,
      url: req.originalUrl
    });

    return res.status(403).json({
      success: false,
      error: {
        message: 'Access denied. Station access not permitted.',
        code: 'STATION_ACCESS_DENIED'
      }
    });
  }

  next();
};

// Optional authentication (for public endpoints that can work with or without auth)
const optionalAuth = async (req, res, next) => {
  try {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (req.cookies?.token) {
      token = req.cookies.token;
    }

    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      req.user = decoded;
    }
  } catch (error) {
    // Ignore token errors for optional auth
    logger.debug('Optional authentication failed', { error: error.message });
  }

  next();
};

module.exports = {
  authenticate,
  authorize,
  authorizeStation,
  optionalAuth
};
