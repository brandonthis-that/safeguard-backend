const express = require('express');
const multer = require('multer');
const path = require('path');
const { body, validationResult } = require('express-validator');
const { authenticate, optionalAuth } = require('../middleware/auth');
const logger = require('../utils/logger');

const router = express.Router();

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadPath = process.env.UPLOAD_PATH || './uploads/reports';
    cb(null, uploadPath);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  // Allow images and videos
  const allowedTypes = /jpeg|jpg|png|gif|mp4|avi|mov|wmv|flv|webm/;
  const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
  const mimetype = allowedTypes.test(file.mimetype);

  if (mimetype && extname) {
    return cb(null, true);
  } else {
    cb(new Error('Only image and video files are allowed'));
  }
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: parseInt(process.env.MAX_FILE_SIZE) || 10 * 1024 * 1024, // 10MB
    files: 5 // Maximum 5 files
  },
  fileFilter: fileFilter
});

// Validation middleware
const validateReport = [
  body('incidentType').isIn(['theft', 'assault', 'fraud', 'vandalism', 'traffic', 'domestic', 'other']).withMessage('Valid incident type is required'),
  body('description').trim().isLength({ min: 10, max: 2000 }).withMessage('Description must be 10-2000 characters'),
  body('location').trim().isLength({ min: 5, max: 500 }).withMessage('Location must be 5-500 characters'),
  body('incidentDate').isISO8601().withMessage('Valid incident date is required'),
  body('reporterName').trim().isLength({ min: 2, max: 100 }).withMessage('Reporter name must be 2-100 characters'),
  body('reporterPhone').optional().isMobilePhone().withMessage('Valid phone number is required'),
  body('reporterEmail').optional().isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('urgency').isIn(['low', 'medium', 'high', 'critical']).withMessage('Valid urgency level is required'),
  body('witnesses').optional().isArray().withMessage('Witnesses must be an array'),
  body('suspects').optional().isArray().withMessage('Suspects must be an array'),
  body('estimatedLoss').optional().isFloat({ min: 0 }).withMessage('Estimated loss must be a positive number')
];

const validateReportUpdate = [
  body('status').optional().isIn(['pending', 'under_investigation', 'resolved', 'closed']).withMessage('Valid status is required'),
  body('notes').optional().trim().isLength({ max: 1000 }).withMessage('Notes must be max 1000 characters'),
  body('assignedOfficer').optional().isInt({ min: 1 }).withMessage('Assigned officer must be a valid ID'),
  body('priority').optional().isIn(['low', 'medium', 'high', 'critical']).withMessage('Valid priority level is required')
];

// In-memory storage for reports (in production, use database)
let reports = [];
let reportIdCounter = 1;

// @route   POST /api/v1/reports/create
// @desc    Create a new incident/crime report
// @access  Public (with optional authentication)
router.post('/create', 
  upload.array('evidence', 5),
  validateReport,
  optionalAuth,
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
        incidentType,
        description,
        location,
        incidentDate,
        reporterName,
        reporterPhone,
        reporterEmail,
        urgency,
        witnesses,
        suspects,
        estimatedLoss
      } = req.body;

      // Process uploaded files
      const evidenceFiles = req.files ? req.files.map(file => ({
        filename: file.filename,
        originalName: file.originalname,
        mimetype: file.mimetype,
        size: file.size,
        path: file.path
      })) : [];

      // Create report
      const report = {
        id: reportIdCounter++,
        incidentType,
        description,
        location,
        incidentDate: new Date(incidentDate),
        reporterName,
        reporterPhone,
        reporterEmail,
        urgency,
        witnesses: witnesses ? JSON.parse(witnesses) : [],
        suspects: suspects ? JSON.parse(suspects) : [],
        estimatedLoss: estimatedLoss ? parseFloat(estimatedLoss) : null,
        evidenceFiles,
        status: 'pending',
        priority: urgency === 'critical' ? 'high' : urgency === 'high' ? 'medium' : 'low',
        assignedOfficer: null,
        notes: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        reporterId: req.user?.id || null,
        trackingNumber: generateTrackingNumber()
      };

      reports.push(report);

      // Log report creation
      logger.audit('Incident report created', {
        reportId: report.id,
        incidentType,
        urgency,
        reporterId: req.user?.id || 'anonymous',
        ip: req.ip
      });

      // TODO: Send notifications to relevant officers
      // TODO: Integrate with emergency services if critical

      res.status(201).json({
        success: true,
        message: 'Report submitted successfully',
        data: {
          reportId: report.id,
          trackingNumber: report.trackingNumber,
          status: report.status,
          estimatedResponseTime: getEstimatedResponseTime(report.urgency)
        }
      });

    } catch (error) {
      logger.error('Report creation error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to submit report',
          code: 'REPORT_SUBMISSION_FAILED'
        }
      });
    }
  }
);

// @route   GET /api/v1/reports/:reportId
// @desc    Get report status and details
// @access  Public (with tracking number or authentication)
router.get('/:reportId', async (req, res) => {
  try {
    const { reportId } = req.params;
    const { trackingNumber } = req.query;

    const report = reports.find(r => r.id == reportId);
    
    if (!report) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Report not found',
          code: 'REPORT_NOT_FOUND'
        }
      });
    }

    // Check access - either authenticated user or valid tracking number
    if (!req.user && (!trackingNumber || trackingNumber !== report.trackingNumber)) {
      return res.status(403).json({
        success: false,
        error: {
          message: 'Access denied. Provide tracking number or authenticate.',
          code: 'ACCESS_DENIED'
        }
      });
    }

    // For public access, return limited information
    const publicReport = {
      id: report.id,
      incidentType: report.incidentType,
      status: report.status,
      location: report.location,
      incidentDate: report.incidentDate,
      urgency: report.urgency,
      createdAt: report.createdAt,
      updatedAt: report.updatedAt,
      estimatedResponseTime: getEstimatedResponseTime(report.urgency)
    };

    // For authenticated users, return full details
    if (req.user) {
      Object.assign(publicReport, {
        description: report.description,
        reporterName: report.reporterName,
        reporterPhone: report.reporterPhone,
        reporterEmail: report.reporterEmail,
        witnesses: report.witnesses,
        suspects: report.suspects,
        estimatedLoss: report.estimatedLoss,
        evidenceFiles: report.evidenceFiles,
        priority: report.priority,
        assignedOfficer: report.assignedOfficer,
        notes: report.notes,
        trackingNumber: report.trackingNumber
      });
    }

    res.json({
      success: true,
      data: publicReport
    });

  } catch (error) {
    logger.error('Report retrieval error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to retrieve report',
        code: 'REPORT_RETRIEVAL_FAILED'
      }
    });
  }
});

// @route   PUT /api/v1/reports/:reportId
// @desc    Update report (officers only)
// @access  Private (Officers and above)
router.put('/:reportId',
  authenticate,
  validateReportUpdate,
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

      const { reportId } = req.params;
      const { status, notes, assignedOfficer, priority } = req.body;

      const report = reports.find(r => r.id == reportId);
      
      if (!report) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'Report not found',
            code: 'REPORT_NOT_FOUND'
          }
        });
      }

      // Update report
      if (status) report.status = status;
      if (priority) report.priority = priority;
      if (assignedOfficer) report.assignedOfficer = assignedOfficer;
      
      if (notes) {
        report.notes.push({
          content: notes,
          officerId: req.user.id,
          officerName: `${req.user.firstName} ${req.user.lastName}`,
          timestamp: new Date()
        });
      }

      report.updatedAt = new Date();

      // Log report update
      logger.audit('Report updated', {
        reportId: report.id,
        updatedBy: req.user.id,
        changes: req.body
      });

      res.json({
        success: true,
        message: 'Report updated successfully',
        data: report
      });

    } catch (error) {
      logger.error('Report update error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to update report',
          code: 'REPORT_UPDATE_FAILED'
        }
      });
    }
  }
);

// @route   GET /api/v1/reports
// @desc    List reports (officers only)
// @access  Private (Officers and above)
router.get('/', authenticate, async (req, res) => {
  try {
    const { 
      status, 
      incidentType, 
      urgency, 
      page = 1, 
      limit = 20,
      stationId 
    } = req.query;

    let filteredReports = [...reports];

    // Apply filters
    if (status) {
      filteredReports = filteredReports.filter(r => r.status === status);
    }

    if (incidentType) {
      filteredReports = filteredReports.filter(r => r.incidentType === incidentType);
    }

    if (urgency) {
      filteredReports = filteredReports.filter(r => r.urgency === urgency);
    }

    if (stationId && req.user.role !== 'super_admin') {
      // Filter by station for non-super admins
      filteredReports = filteredReports.filter(r => {
        // This would need to be implemented based on your station logic
        return true; // Placeholder
      });
    }

    // Sort by priority and creation date
    filteredReports.sort((a, b) => {
      const priorityOrder = { critical: 4, high: 3, medium: 2, low: 1 };
      const priorityDiff = priorityOrder[b.priority] - priorityOrder[a.priority];
      if (priorityDiff !== 0) return priorityDiff;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    // Pagination
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const paginatedReports = filteredReports.slice(startIndex, endIndex);

    res.json({
      success: true,
      data: {
        reports: paginatedReports,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: filteredReports.length,
          pages: Math.ceil(filteredReports.length / limit)
        }
      }
    });

  } catch (error) {
    logger.error('Report listing error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to list reports',
        code: 'REPORT_LISTING_FAILED'
      }
    });
  }
});

// @route   POST /api/v1/reports/:reportId/assign
// @desc    Assign report to officer
// @access  Private (Supervisors and above)
router.post('/:reportId/assign',
  authenticate,
  async (req, res) => {
    try {
      const { reportId } = req.params;
      const { officerId, notes } = req.body;

      if (!officerId) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Officer ID is required',
            code: 'OFFICER_ID_REQUIRED'
          }
        });
      }

      const report = reports.find(r => r.id == reportId);
      
      if (!report) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'Report not found',
            code: 'REPORT_NOT_FOUND'
          }
        });
      }

      // Update assignment
      report.assignedOfficer = officerId;
      report.status = 'under_investigation';
      
      if (notes) {
        report.notes.push({
          content: `Report assigned to officer ${officerId}: ${notes}`,
          officerId: req.user.id,
          officerName: `${req.user.firstName} ${req.user.lastName}`,
          timestamp: new Date()
        });
      }

      report.updatedAt = new Date();

      // Log assignment
      logger.audit('Report assigned', {
        reportId: report.id,
        assignedTo: officerId,
        assignedBy: req.user.id
      });

      res.json({
        success: true,
        message: 'Report assigned successfully',
        data: report
      });

    } catch (error) {
      logger.error('Report assignment error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to assign report',
          code: 'REPORT_ASSIGNMENT_FAILED'
        }
      });
    }
  }
);

// Helper functions
function generateTrackingNumber() {
  const prefix = 'RPT';
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 4).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

function getEstimatedResponseTime(urgency) {
  const responseTimes = {
    critical: 'Immediate (within 15 minutes)',
    high: 'High priority (within 1 hour)',
    medium: 'Medium priority (within 4 hours)',
    low: 'Standard priority (within 24 hours)'
  };
  return responseTimes[urgency] || 'Standard priority (within 24 hours)';
}

module.exports = router;
