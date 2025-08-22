const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');

const router = express.Router();

// Validation middleware
const validateApplication = [
  body('applicantName').trim().isLength({ min: 2, max: 100 }).withMessage('Applicant name must be 2-100 characters'),
  body('applicantPhone').isMobilePhone().withMessage('Valid phone number is required'),
  body('applicantEmail').isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('serviceType').isIn(['event_security', 'personal_protection', 'property_guarding', 'escort_service', 'other']).withMessage('Valid service type is required'),
  body('eventDate').optional().isISO8601().withMessage('Valid event date is required'),
  body('eventLocation').optional().trim().isLength({ min: 5, max: 500 }).withMessage('Event location must be 5-500 characters'),
  body('duration').optional().isInt({ min: 1 }).withMessage('Duration must be a positive integer'),
  body('officersRequired').optional().isInt({ min: 1, max: 50 }).withMessage('Officers required must be 1-50'),
  body('description').trim().isLength({ min: 10, max: 1000 }).withMessage('Description must be 10-1000 characters'),
  body('budget').optional().isFloat({ min: 0 }).withMessage('Budget must be a positive number')
];

// In-memory storage for applications (in production, use database)
let applications = [];
let applicationIdCounter = 1;

// @route   POST /api/v1/police-hire/apply
// @desc    Submit police hire application
// @access  Public
router.post('/apply', validateApplication, async (req, res) => {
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
      applicantName,
      applicantPhone,
      applicantEmail,
      serviceType,
      eventDate,
      eventLocation,
      duration,
      officersRequired,
      description,
      budget
    } = req.body;

    // Create application
    const application = {
      id: applicationIdCounter++,
      applicantName,
      applicantPhone,
      applicantEmail,
      serviceType,
      eventDate: eventDate ? new Date(eventDate) : null,
      eventLocation,
      duration,
      officersRequired: officersRequired || 1,
      description,
      budget: budget ? parseFloat(budget) : null,
      status: 'pending',
      priority: calculatePriority(serviceType, eventDate),
      assignedOfficer: null,
      notes: [],
      createdAt: new Date(),
      updatedAt: new Date(),
      applicationNumber: generateApplicationNumber()
    };

    applications.push(application);

    // Log application creation
    logger.audit('Police hire application submitted', {
      applicationId: application.id,
      serviceType,
      applicantEmail,
      ip: req.ip
    });

    // TODO: Send confirmation email to applicant
    // TODO: Send notification to relevant officers

    res.status(201).json({
      success: true,
      message: 'Application submitted successfully',
      data: {
        applicationId: application.id,
        applicationNumber: application.applicationNumber,
        status: application.status,
        estimatedProcessingTime: getEstimatedProcessingTime(application.priority)
      }
    });

  } catch (error) {
    logger.error('Police hire application error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to submit application',
        code: 'APPLICATION_SUBMISSION_FAILED'
      }
    });
  }
});

// @route   GET /api/v1/police-hire/status/:applicationId
// @desc    Check application status
// @access  Public (with application number)
router.get('/status/:applicationId', async (req, res) => {
  try {
    const { applicationId } = req.params;
    const { applicationNumber } = req.query;

    const application = applications.find(a => a.id == applicationId);
    
    if (!application) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Application not found',
          code: 'APPLICATION_NOT_FOUND'
        }
      });
    }

    // Verify application number
    if (!applicationNumber || applicationNumber !== application.applicationNumber) {
      return res.status(403).json({
        success: false,
        error: {
          message: 'Access denied. Provide valid application number.',
          code: 'ACCESS_DENIED'
        }
      });
    }

    const publicApplication = {
      id: application.id,
      applicationNumber: application.applicationNumber,
      serviceType: application.serviceType,
      status: application.status,
      eventDate: application.eventDate,
      eventLocation: application.eventLocation,
      duration: application.duration,
      officersRequired: application.officersRequired,
      createdAt: application.createdAt,
      updatedAt: application.updatedAt,
      estimatedProcessingTime: getEstimatedProcessingTime(application.priority)
    };

    res.json({
      success: true,
      data: publicApplication
    });

  } catch (error) {
    logger.error('Application status check error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to check application status',
        code: 'STATUS_CHECK_FAILED'
      }
    });
  }
});

// Helper functions
function generateApplicationNumber() {
  const prefix = 'PH';
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 4).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

function calculatePriority(serviceType, eventDate) {
  if (serviceType === 'personal_protection') return 'high';
  if (eventDate && new Date(eventDate) < new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)) return 'high';
  if (serviceType === 'event_security') return 'medium';
  return 'low';
}

function getEstimatedProcessingTime(priority) {
  const processingTimes = {
    high: 'Within 24 hours',
    medium: 'Within 48 hours',
    low: 'Within 72 hours'
  };
  return processingTimes[priority] || 'Within 72 hours';
}

module.exports = router;
