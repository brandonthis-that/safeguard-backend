const express = require('express');
const { body, validationResult } = require('express-validator');
const logger = require('../utils/logger');

const router = express.Router();

// Validation middleware
const validateBailPayment = [
  body('caseNumber').trim().isLength({ min: 5, max: 50 }).withMessage('Case number must be 5-50 characters'),
  body('defendantName').trim().isLength({ min: 2, max: 100 }).withMessage('Defendant name must be 2-100 characters'),
  body('defendantId').trim().isLength({ min: 5, max: 20 }).withMessage('Defendant ID must be 5-20 characters'),
  body('bailAmount').isFloat({ min: 100 }).withMessage('Bail amount must be at least 100'),
  body('paymentMethod').isIn(['mpesa', 'card', 'bank_transfer']).withMessage('Valid payment method is required'),
  body('payerName').trim().isLength({ min: 2, max: 100 }).withMessage('Payer name must be 2-100 characters'),
  body('payerPhone').isMobilePhone().withMessage('Valid phone number is required'),
  body('payerEmail').optional().isEmail().normalizeEmail().withMessage('Valid email is required'),
  body('courtName').trim().isLength({ min: 2, max: 200 }).withMessage('Court name must be 2-200 characters'),
  body('courtLocation').trim().isLength({ min: 5, max: 200 }).withMessage('Court location must be 5-200 characters')
];

// In-memory storage for bail payments (in production, use database)
let bailPayments = [];
let paymentIdCounter = 1;

// @route   POST /api/v1/bail/pay
// @desc    Process cash bail payment
// @access  Public
router.post('/pay', validateBailPayment, async (req, res) => {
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
      caseNumber,
      defendantName,
      defendantId,
      bailAmount,
      paymentMethod,
      payerName,
      payerPhone,
      payerEmail,
      courtName,
      courtLocation
    } = req.body;

    // Generate payment reference
    const paymentReference = generatePaymentReference();
    const transactionId = generateTransactionId();

    // Create bail payment record
    const bailPayment = {
      id: paymentIdCounter++,
      caseNumber,
      defendantName,
      defendantId,
      bailAmount: parseFloat(bailAmount),
      paymentMethod,
      payerName,
      payerPhone,
      payerEmail,
      courtName,
      courtLocation,
      paymentReference,
      transactionId,
      status: 'pending',
      paymentDetails: null,
      receiptNumber: null,
      createdAt: new Date(),
      updatedAt: new Date()
    };

    bailPayments.push(bailPayment);

    // Log payment initiation
    logger.audit('Bail payment initiated', {
      paymentId: bailPayment.id,
      caseNumber,
      defendantName,
      bailAmount,
      paymentMethod,
      payerPhone,
      ip: req.ip
    });

    // TODO: Integrate with actual payment gateway
    // For now, simulate payment processing
    const paymentResult = await simulatePaymentProcessing(bailPayment);

    if (paymentResult.success) {
      // Update payment status
      bailPayment.status = 'completed';
      bailPayment.paymentDetails = paymentResult.details;
      bailPayment.receiptNumber = generateReceiptNumber();
      bailPayment.updatedAt = new Date();

      logger.audit('Bail payment completed', {
        paymentId: bailPayment.id,
        transactionId: paymentResult.details.transactionId,
        receiptNumber: bailPayment.receiptNumber
      });

      // TODO: Send SMS/email confirmation
      // TODO: Update court records
      // TODO: Generate digital receipt

      res.json({
        success: true,
        message: 'Bail payment processed successfully',
        data: {
          paymentId: bailPayment.id,
          paymentReference,
          transactionId: paymentResult.details.transactionId,
          receiptNumber: bailPayment.receiptNumber,
          status: bailPayment.status,
          amount: bailPayment.bailAmount,
          paymentMethod: bailPayment.paymentMethod,
          timestamp: bailPayment.updatedAt
        }
      });
    } else {
      // Payment failed
      bailPayment.status = 'failed';
      bailPayment.paymentDetails = paymentResult.error;
      bailPayment.updatedAt = new Date();

      logger.error('Bail payment failed', {
        paymentId: bailPayment.id,
        error: paymentResult.error
      });

      res.status(400).json({
        success: false,
        error: {
          message: 'Payment processing failed',
          code: 'PAYMENT_FAILED',
          details: paymentResult.error
        }
      });
    }

  } catch (error) {
    logger.error('Bail payment error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to process bail payment',
        code: 'PAYMENT_PROCESSING_FAILED'
      }
    });
  }
});

// @route   GET /api/v1/bail/status/:paymentId
// @desc    Check bail payment status
// @access  Public (with payment reference)
router.get('/status/:paymentId', async (req, res) => {
  try {
    const { paymentId } = req.params;
    const { paymentReference } = req.query;

    const payment = bailPayments.find(p => p.id == paymentId);
    
    if (!payment) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Payment not found',
          code: 'PAYMENT_NOT_FOUND'
        }
      });
    }

    // Verify payment reference
    if (!paymentReference || paymentReference !== payment.paymentReference) {
      return res.status(403).json({
        success: false,
        error: {
          message: 'Access denied. Provide valid payment reference.',
          code: 'ACCESS_DENIED'
        }
      });
    }

    const publicPayment = {
      id: payment.id,
      caseNumber: payment.caseNumber,
      defendantName: payment.defendantName,
      bailAmount: payment.bailAmount,
      paymentMethod: payment.paymentMethod,
      status: payment.status,
      paymentReference: payment.paymentReference,
      receiptNumber: payment.receiptNumber,
      createdAt: payment.createdAt,
      updatedAt: payment.updatedAt
    };

    res.json({
      success: true,
      data: publicPayment
    });

  } catch (error) {
    logger.error('Payment status check error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to check payment status',
        code: 'STATUS_CHECK_FAILED'
      }
    });
  }
});

// @route   GET /api/v1/bail/receipt/:paymentId
// @desc    Get payment receipt
// @access  Public (with payment reference)
router.get('/receipt/:paymentId', async (req, res) => {
  try {
    const { paymentId } = req.params;
    const { paymentReference } = req.query;

    const payment = bailPayments.find(p => p.id == paymentId);
    
    if (!payment) {
      return res.status(404).json({
        success: false,
        error: {
          message: 'Payment not found',
          code: 'PAYMENT_NOT_FOUND'
        }
      });
    }

    // Verify payment reference
    if (!paymentReference || paymentReference !== payment.paymentReference) {
      return res.status(403).json({
        success: false,
        error: {
          message: 'Access denied. Provide valid payment reference.',
          code: 'ACCESS_DENIED'
        }
      });
    }

    // Check if payment is completed
    if (payment.status !== 'completed') {
      return res.status(400).json({
        success: false,
        error: {
          message: 'Payment not completed',
          code: 'PAYMENT_NOT_COMPLETED'
        }
      });
    }

    const receipt = {
      receiptNumber: payment.receiptNumber,
      paymentReference: payment.paymentReference,
      transactionId: payment.paymentDetails?.transactionId,
      caseNumber: payment.caseNumber,
      defendantName: payment.defendantName,
      defendantId: payment.defendantId,
      bailAmount: payment.bailAmount,
      paymentMethod: payment.paymentMethod,
      payerName: payment.payerName,
      courtName: payment.courtName,
      courtLocation: payment.courtLocation,
      paymentDate: payment.updatedAt,
      status: 'PAID',
      notes: 'This receipt serves as proof of bail payment. Present this receipt to the court for verification.'
    };

    res.json({
      success: true,
      data: receipt
    });

  } catch (error) {
    logger.error('Receipt generation error:', error);
    res.status(500).json({
      success: false,
      error: {
        message: 'Failed to generate receipt',
        code: 'RECEIPT_GENERATION_FAILED'
      }
    });
  }
});

// Helper functions
function generatePaymentReference() {
  const prefix = 'BAIL';
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 6).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

function generateTransactionId() {
  return `TXN${Date.now()}${Math.random().toString(36).substr(2, 8).toUpperCase()}`;
}

function generateReceiptNumber() {
  const prefix = 'RCPT';
  const timestamp = Date.now().toString().slice(-8);
  const random = Math.random().toString(36).substr(2, 4).toUpperCase();
  return `${prefix}${timestamp}${random}`;
}

async function simulatePaymentProcessing(payment) {
  // Simulate payment processing delay
  await new Promise(resolve => setTimeout(resolve, 1000));

  // Simulate 95% success rate
  const isSuccess = Math.random() > 0.05;

  if (isSuccess) {
    return {
      success: true,
      details: {
        transactionId: payment.transactionId,
        authorizationCode: `AUTH${Math.random().toString(36).substr(2, 8).toUpperCase()}`,
        processingTime: Math.floor(Math.random() * 3000) + 1000,
        gateway: payment.paymentMethod === 'mpesa' ? 'Safaricom M-Pesa' : 'Payment Gateway'
      }
    };
  } else {
    return {
      success: false,
      error: {
        code: 'INSUFFICIENT_FUNDS',
        message: 'Insufficient funds in account',
        retryable: true
      }
    };
  }
}

module.exports = router;
