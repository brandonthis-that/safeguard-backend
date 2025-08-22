const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');

const router = express.Router();

// Validation middleware
const validateP3Request = [
  body('patientName').trim().isLength({ min: 2, max: 100 }).withMessage('Patient name must be 2-100 characters'),
  body('patientId').trim().isLength({ min: 5, max: 20 }).withMessage('Patient ID must be 5-20 characters'),
  body('patientPhone').isMobilePhone().withMessage('Valid phone number is required'),
  body('patientEmail').optional().isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('incidentDate').isISO8601().withMessage('Valid incident date is required'),
  body('incidentDescription').trim().isLength({ min: 10, max: 1000 }).withMessage('Incident description must be 10-1000 characters'),
  body('injuryType').isIn(['physical', 'psychological', 'both']).withMessage('Valid injury type is required'),
  body('severity').isIn(['minor', 'moderate', 'severe', 'critical']).withMessage('Valid severity level is required'),
  body('hospitalName').trim().isLength({ min: 2, max: 200 }).withMessage('Hospital name must be 2-200 characters'),
  body('hospitalLocation').trim().isLength({ min: 5, max: 200 }).withMessage('Hospital location must be 5-200 characters'),
  body('doctorName').trim().isLength({ min: 2, max: 100 }).withMessage('Doctor name must be 2-100 characters'),
  body('doctorLicense').trim().isLength({ min: 5, max: 20 }).withMessage('Doctor license must be 5-20 characters'),
  body('caseNumber').optional().trim().isLength({ min: 5, max: 50 }).withMessage('Case number must be 5-50 characters'),
  body('policeStation').optional().trim().isLength({ min: 2, max: 200 }).withMessage('Police station must be 2-200 characters')
];

// In-memory storage for P3 requests (in production, use database)
let p3Requests = [];
let requestIdCounter = 1;

// @route   POST /api/v1/p3/request
// @desc    Request a P3 medical report
// @access  Public
router.post('/request', validateP3Request, async (req, res) => {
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
      patientName,
      patientId,
      patientPhone,
      patientEmail,
      incidentDate,
      incidentDescription,
      injuryType,
      severity,
      hospitalName,
      hospitalLocation,
      doctorName,
      doctorLicense,
      caseNumber,
      policeStation
    } = req.body;

    // Generate request reference
    const requestReference = generateRequestReference();
    const formNumber = generateFormNumber();

    // Create P3 request
    const p3Request = {
      id: requestIdCounter++,
      patientName,
      patientId,
      patientPhone,
      patientEmail,
      incidentDate: new Date(incidentDate),
      incidentDescription,
      injuryType,
      severity,
      hospitalName,
      hospitalLocation,
      doctorName,
      doctorLicense,
      caseNumber,
      policeStation,
      requestReference,
      formNumber,
      status: 'pending',
      priority: calculatePriority(severity),
      assignedOfficer: null,
      medicalExamination: null,
      reportGenerated: false,
      reportUrl: null,
      notes: [],
      createdAt: new Date(),
      updatedAt: new Date()
    };

    p3Requests.push(p3Request);

    // Log P3 request creation
    logger.audit('P3 medical report requested', {
      requestId: p3Request.id,
      patientName,
      injuryType,
      severity,
      hospitalName,
      ip: req.ip
    });

    // TODO: Send confirmation SMS/email to patient
    // TODO: Send notification to relevant medical staff
    // TODO: Send notification to police station if case number provided

    res.status(201).json({
      success: true,
      message: 'P3 medical report request submitted successfully',
      data: {
        requestId: p3Request.id,
        requestReference,
        formNumber,
        status: p3Request.status,
        estimatedProcessingTime: getEstimatedProcessingTime(p3Request.priority),
        nextSteps: getNextSteps(p3Request.severity)
      }
    });

  } catch (error) {
    logger.error('P3 request error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to submit P3 request',
        code: 'P3_REQUEST_FAILED'
      }
    });
  }
});

// @route   GET /api/v1/p3/:formId
// @desc    Get P3 form status and digital copy
// @access  Public (with request reference)
router.get('/:formId', async (req, res) => {
  try {
    const { formId } = req.params;
    const { requestReference } = req.query;

    const p3Request = p3Requests.find(r => r.id == formId);
    
    if (!p3Request) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'P3 request not found',
          code: 'P3_REQUEST_NOT_FOUND'
        }
      });
    }

    // Verify request reference
    if (!requestReference || requestReference !== p3Request.requestReference) {
      return res.status(403).json({
        success: false,
        error: {
          message: 'Access denied. Provide valid request reference.',
          code: 'ACCESS_DENIED'
        }
      });
    }

    const publicP3Request = {
      id: p3Request.id,
      patientName: p3Request.patientName,
      incidentDate: p3Request.incidentDate,
      injuryType: p3Request.injuryType,
      severity: p3Request.severity,
      hospitalName: p3Request.hospitalName,
      status: p3Request.status,
      requestReference: p3Request.requestReference,
      formNumber: p3Request.formNumber,
      createdAt: p3Request.createdAt,
      updatedAt: p3Request.updatedAt,
      estimatedProcessingTime: getEstimatedProcessingTime(p3Request.priority)
    };

    // If report is generated, include report details
    if (p3Request.reportGenerated && p3Request.reportUrl) {
      publicP3Request.reportUrl = p3Request.reportUrl;
      publicP3Request.reportGeneratedAt = p3Request.updatedAt;
    }

    res.json({
      success: true,
      data: publicP3Request
    });

  } catch (error) {
    logger.error('P3 status check error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to check P3 status',
        code: 'STATUS_CHECK_FAILED'
      }
    });
  }
});

// @route   PUT /api/v1/p3/:formId/update
// @desc    Update P3 request (medical staff only)
// @access  Private (Medical staff and officers)
router.put('/:formId/update', async (req, res) => {
  try {
    const { formId } = req.params;
    const { 
      status, 
      medicalExamination, 
      reportGenerated, 
      reportUrl, 
      notes 
    } = req.body;

    const p3Request = p3Requests.find(r => r.id == formId);
    
    if (!p3Request) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'P3 request not found',
          code: 'P3_REQUEST_NOT_FOUND'
        }
      });
    }

    // Update P3 request
    if (status) p3Request.status = status;
    if (medicalExamination) p3Request.medicalExamination = medicalExamination;
    if (reportGenerated !== undefined) p3Request.reportGenerated = reportGenerated;
    if (reportUrl) p3Request.reportUrl = reportUrl;
    
    if (notes) {
      p3Request.notes.push({
        content: notes,
        timestamp: new Date(),
        source: 'medical_staff'
      });
    }

    p3Request.updatedAt = new Date();

    // Log P3 update
    logger.audit('P3 request updated', {
      requestId: p3Request.id,
      status: p3Request.status,
      reportGenerated: p3Request.reportGenerated
    });

    res.json({
      success: true,
      message: 'P3 request updated successfully',
      data: p3Request
    });

  } catch (error) {
    logger.error('P3 update error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to update P3 request',
        code: 'P3_UPDATE_FAILED'
      }
    });
  }
});

// @route   GET /api/v1/p3
// @desc    List P3 requests (medical staff and officers only)
// @access  Private (Medical staff and officers)
router.get('/', async (req, res) => {
  try {
    const { 
      status, 
      severity, 
      injuryType, 
      hospitalName,
      page = 1, 
      limit = 20 
    } = req.query;

    let filteredRequests = [...p3Requests];

    // Apply filters
    if (status) {
      filteredRequests = filteredRequests.filter(r => r.status === status);
    }

    if (severity) {
      filteredRequests = filteredRequests.filter(r => r.severity === severity);
    }

    if (injuryType) {
      filteredRequests = filteredRequests.filter(r => r.injuryType === injuryType);
    }

    if (hospitalName) {
      filteredRequests = filteredRequests.filter(r => 
        r.hospitalName.toLowerCase().includes(hospitalName.toLowerCase())
      );
    }

    // Sort by priority and creation date
    filteredRequests.sort((a, b) => {
      const priorityOrder = { critical: 4, severe: 3, moderate: 2, minor: 1 };
      const priorityDiff = priorityOrder[b.priority] - priorityOrder[a.priority];
      if (priorityDiff !== 0) return priorityDiff;
      return new Date(b.createdAt) - new Date(a.createdAt);
    });

    // Pagination
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;
    const paginatedRequests = filteredRequests.slice(startIndex, endIndex);

    res.json({
      success: true,
      data: {
        requests: paginatedRequests,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: filteredRequests.length,
          pages: Math.ceil(filteredRequests.length / limit)
        }
      }
    });

  } catch (error) {
    logger.error('P3 listing error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to list P3 requests',
        code: 'P3_LISTING_FAILED'
      }
    });
  }
});

// Helper functions
function generateRequestReference() {
  const prefix = 'P3';
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 4).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

function generateFormNumber() {
  const prefix = 'P3-FORM';
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 4).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

function calculatePriority(severity) {
  const priorityMap = {
    critical: 'critical',
    severe: 'high',
    moderate: 'medium',
    minor: 'low'
  };
  return priorityMap[severity] || 'low';
}

function getEstimatedProcessingTime(priority) {
  const processingTimes = {
    critical: 'Immediate (within 2 hours)',
    high: 'High priority (within 6 hours)',
    medium: 'Standard priority (within 24 hours)',
    low: 'Standard priority (within 48 hours)'
  };
  return processingTimes[priority] || 'Standard priority (within 48 hours)';
}

function getNextSteps(severity) {
  const nextSteps = {
    critical: [
      'Immediate medical examination required',
      'Police notification sent',
      'Emergency contact notified',
      'Hospital admission recommended'
    ],
    severe: [
      'Medical examination within 6 hours',
      'Police notification sent',
      'Follow-up appointment scheduled'
    ],
    moderate: [
      'Medical examination within 24 hours',
      'Police notification sent',
      'Follow-up appointment scheduled'
    ],
    minor: [
      'Medical examination within 48 hours',
      'Police notification sent',
      'Follow-up appointment scheduled'
    ]
  };
  return nextSteps[severity] || nextSteps.minor;
}

module.exports = router;
