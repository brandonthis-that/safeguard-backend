const express = require('express');
const { body, validationResult } = require('express-validator');
const { authenticate, authorize } = require('../middleware/auth');
const logger = require('../utils/logger');

const router = express.Router();

// Validation middleware
const validateOBEntry = [
  body('incidentType').isIn(['theft', 'assault', 'fraud', 'vandalism', 'traffic', 'domestic', 'drugs', 'other']).withMessage('Valid incident type is required'),
  body('description').trim().isLength({ min: 10, max: 2000 }).withMessage('Description must be 10-2000 characters'),
  body('location').trim().isLength({ min: 5, max: 500 }).withMessage('Location must be 5-500 characters'),
  body('incidentDate').isISO8601().withMessage('Valid incident date is required'),
  body('reporterName').trim().isLength({ min: 2, max: 100 }).withMessage('Reporter name must be 2-100 characters'),
  body('reporterPhone').isMobilePhone().withMessage('Valid phone number is required'),
  body('reporterAddress').optional().trim().isLength({ max: 500 }).withMessage('Reporter address must be max 500 characters'),
  body('witnesses').optional().isArray().withMessage('Witnesses must be an array'),
  body('suspects').optional().isArray().withMessage('Suspects must be an array'),
  body('evidence').optional().isArray().withMessage('Evidence must be an array'),
  body('estimatedLoss').optional().isFloat({ min: 0 }).withMessage('Estimated loss must be a positive number'),
  body('urgency').isIn(['low', 'medium', 'high', 'critical']).withMessage('Valid urgency level is required'),
  body('category').isIn(['crime', 'accident', 'complaint', 'inquiry', 'other']).withMessage('Valid category is required')
];

// In-memory storage for OB entries (in production, use database)
let obEntries = [];
let entryIdCounter = 1;

// @route   POST /api/v1/ob/entry
// @desc    Create a new OB entry
// @access  Private (Officers and above)
router.post('/entry', 
  authenticate, 
  authorize('officer', 'supervisor', 'admin', 'super_admin'),
  validateOBEntry,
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
        reporterAddress,
        witnesses,
        suspects,
        evidence,
        estimatedLoss,
        urgency,
        category
      } = req.body;

      // Generate OB number
      const obNumber = generateOBNumber();
      const referenceNumber = generateReferenceNumber();

      // Create OB entry
      const obEntry = {
        id: entryIdCounter++,
        obNumber,
        referenceNumber,
        incidentType,
        description,
        location,
        incidentDate: new Date(incidentDate),
        reporterName,
        reporterPhone,
        reporterAddress,
        witnesses: witnesses ? JSON.parse(witnesses) : [],
        suspects: suspects ? JSON.parse(suspects) : [],
        evidence: evidence ? JSON.parse(evidence) : [],
        estimatedLoss: estimatedLoss ? parseFloat(estimatedLoss) : null,
        urgency,
        category,
        status: 'open',
        priority: calculatePriority(urgency),
        assignedOfficer: req.user.id,
        stationId: req.user.stationId,
        department: req.user.department,
        notes: [],
        attachments: [],
        createdAt: new Date(),
        updatedAt: new Date(),
        createdBy: req.user.id,
        updatedBy: req.user.id
      };

      obEntries.push(obEntry);

      // Log OB entry creation
      logger.audit('OB entry created', {
        entryId: obEntry.id,
        obNumber,
        incidentType,
        urgency,
        createdBy: req.user.id,
        stationId: req.user.stationId
      });

      // TODO: Send notifications to relevant officers
      // TODO: Update station statistics
      // TODO: Integrate with case management system

      res.status(201).json({
        success: true,
        message: 'OB entry created successfully',
        data: {
          entryId: obEntry.id,
          obNumber,
          referenceNumber,
          status: obEntry.status,
          priority: obEntry.priority,
          assignedOfficer: obEntry.assignedOfficer,
          createdAt: obEntry.createdAt
        }
      });

    } catch (error) {
      logger.error('OB entry creation error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to create OB entry',
          code: 'OB_CREATION_FAILED'
        }
      });
    }
  }
);

// @route   GET /api/v1/ob/entries
// @desc    Retrieve and search OB entries
// @access  Private (Officers and above)
router.get('/entries', 
  authenticate, 
  authorize('officer', 'supervisor', 'admin', 'super_admin'),
  async (req, res) => {
    try {
      const { 
        status, 
        incidentType, 
        urgency, 
        category,
        stationId,
        assignedOfficer,
        startDate,
        endDate,
        search,
        page = 1, 
        limit = 20 
      } = req.query;

      let filteredEntries = [...obEntries];

      // Apply filters
      if (status) {
        filteredEntries = filteredEntries.filter(entry => entry.status === status);
      }

      if (incidentType) {
        filteredEntries = filteredEntries.filter(entry => entry.incidentType === incidentType);
      }

      if (urgency) {
        filteredEntries = filteredEntries.filter(entry => entry.urgency === urgency);
      }

      if (category) {
        filteredEntries = filteredEntries.filter(entry => entry.category === category);
      }

      if (stationId && req.user.role !== 'super_admin') {
        filteredEntries = filteredEntries.filter(entry => entry.stationId == stationId);
      }

      if (assignedOfficer) {
        filteredEntries = filteredEntries.filter(entry => entry.assignedOfficer == assignedOfficer);
      }

      if (startDate) {
        const start = new Date(startDate);
        filteredEntries = filteredEntries.filter(entry => new Date(entry.incidentDate) >= start);
      }

      if (endDate) {
        const end = new Date(endDate);
        filteredEntries = filteredEntries.filter(entry => new Date(entry.incidentDate) <= end);
      }

      if (search) {
        const searchLower = search.toLowerCase();
        filteredEntries = filteredEntries.filter(entry => 
          entry.description.toLowerCase().includes(searchLower) ||
          entry.reporterName.toLowerCase().includes(searchLower) ||
          entry.location.toLowerCase().includes(searchLower) ||
          entry.obNumber.toLowerCase().includes(searchLower)
        );
      }

      // Sort by priority and creation date
      filteredEntries.sort((a, b) => {
        const priorityOrder = { critical: 4, high: 3, medium: 2, low: 1 };
        const priorityDiff = priorityOrder[b.priority] - priorityOrder[a.priority];
        if (priorityDiff !== 0) return priorityDiff;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });

      // Pagination
      const startIndex = (page - 1) * limit;
      const endIndex = startIndex + limit;
      const paginatedEntries = filteredEntries.slice(startIndex, endIndex);

      res.json({
        success: true,
        data: {
          entries: paginatedEntries,
          pagination: {
            page: parseInt(page),
            limit: parseInt(limit),
            total: filteredEntries.length,
            pages: Math.ceil(filteredEntries.length / limit)
          }
        }
      });

    } catch (error) {
      logger.error('OB entries retrieval error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to retrieve OB entries',
          code: 'OB_RETRIEVAL_FAILED'
        }
      });
    }
  }
);

// @route   GET /api/v1/ob/:entryId
// @desc    Get specific OB entry details
// @access  Private (Officers and above)
router.get('/:entryId', 
  authenticate, 
  authorize('officer', 'supervisor', 'admin', 'super_admin'),
  async (req, res) => {
    try {
      const { entryId } = req.params;

      const entry = obEntries.find(e => e.id == entryId);
      
      if (!entry) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'OB entry not found',
            code: 'OB_ENTRY_NOT_FOUND'
          }
        });
      }

      // Check station access for non-super admins
      if (req.user.role !== 'super_admin' && entry.stationId !== req.user.stationId) {
        return res.status(403).json({
          success: false,
          error: {
            message: 'Access denied to this OB entry',
            code: 'ACCESS_DENIED'
          }
        });
      }

      res.json({
        success: true,
        data: entry
      });

    } catch (error) {
      logger.error('OB entry retrieval error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to retrieve OB entry',
          code: 'OB_ENTRY_RETRIEVAL_FAILED'
        }
      });
    }
  }
);

// @route   PUT /api/v1/ob/:entryId
// @desc    Update OB entry
// @access  Private (Officers and above)
router.put('/:entryId', 
  authenticate, 
  authorize('officer', 'supervisor', 'admin', 'super_admin'),
  async (req, res) => {
    try {
      const { entryId } = req.params;
      const { 
        status, 
        description, 
        notes, 
        assignedOfficer, 
        priority,
        attachments 
      } = req.body;

      const entry = obEntries.find(e => e.id == entryId);
      
      if (!entry) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'OB entry not found',
            code: 'OB_ENTRY_NOT_FOUND'
          }
        });
      }

      // Check station access for non-super admins
      if (req.user.role !== 'super_admin' && entry.stationId !== req.user.stationId) {
        return res.status(403).json({
          success: false,
          error: {
            message: 'Access denied to this OB entry',
            code: 'ACCESS_DENIED'
          }
        });
      }

      // Update entry
      if (status) entry.status = status;
      if (description) entry.description = description;
      if (assignedOfficer) entry.assignedOfficer = assignedOfficer;
      if (priority) entry.priority = priority;
      if (attachments) entry.attachments = attachments;
      
      if (notes) {
        entry.notes.push({
          content: notes,
          officerId: req.user.id,
          officerName: `${req.user.firstName} ${req.user.lastName}`,
          timestamp: new Date()
        });
      }

      entry.updatedAt = new Date();
      entry.updatedBy = req.user.id;

      // Log OB entry update
      logger.audit('OB entry updated', {
        entryId: entry.id,
        obNumber: entry.obNumber,
        updatedBy: req.user.id,
        changes: req.body
      });

      res.json({
        success: true,
        message: 'OB entry updated successfully',
        data: entry
      });

    } catch (error) {
      logger.error('OB entry update error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to update OB entry',
          code: 'OB_UPDATE_FAILED'
        }
      });
    }
  }
);

// @route   POST /api/v1/ob/:entryId/close
// @desc    Close OB entry
// @access  Private (Supervisors and above)
router.post('/:entryId/close', 
  authenticate, 
  authorize('supervisor', 'admin', 'super_admin'),
  async (req, res) => {
    try {
      const { entryId } = req.params;
      const { closureNotes, outcome } = req.body;

      const entry = obEntries.find(e => e.id == entryId);
      
      if (!entry) {
        return res.status(404).json({
          success: false,
          error: {
            message: 'OB entry not found',
            code: 'OB_ENTRY_NOT_FOUND'
          }
        });
      }

      // Check if entry is already closed
      if (entry.status === 'closed') {
        return res.status(400).json({
          success: false,
          error: {
            message: 'OB entry is already closed',
            code: 'ENTRY_ALREADY_CLOSED'
          }
        });
      }

      // Close entry
      entry.status = 'closed';
      entry.closedAt = new Date();
      entry.closedBy = req.user.id;
      entry.outcome = outcome;
      entry.updatedAt = new Date();
      entry.updatedBy = req.user.id;

      if (closureNotes) {
        entry.notes.push({
          content: `Entry closed: ${closureNotes}`,
          officerId: req.user.id,
          officerName: `${req.user.firstName} ${req.user.lastName}`,
          timestamp: new Date(),
          type: 'closure'
        });
      }

      // Log OB entry closure
      logger.audit('OB entry closed', {
        entryId: entry.id,
        obNumber: entry.obNumber,
        closedBy: req.user.id,
        outcome
      });

      res.json({
        success: true,
        message: 'OB entry closed successfully',
        data: entry
      });

    } catch (error) {
      logger.error('OB entry closure error:', error);
      res.status(500).json({
        success: false,
        error: {
          message: 'Failed to close OB entry',
          code: 'OB_CLOSURE_FAILED'
        }
      });
    }
  }
);

// Helper functions
function generateOBNumber() {
  const prefix = 'OB';
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 4).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

function generateReferenceNumber() {
  const prefix = 'REF';
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 6).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

function calculatePriority(urgency) {
  const priorityMap = {
    critical: 'critical',
    high: 'high',
    medium: 'medium',
    low: 'low'
  };
  return priorityMap[urgency] || 'low';
}

module.exports = router;
