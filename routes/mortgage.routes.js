const express = require('express');
const router = express.Router();
const { sequelize } = require('../config/db.config');
const { QueryTypes } = require('@sequelize/core');
const authenticateToken = require('../middleware/auth.middleware');

// Add middleware to all mortgage routes
router.use(authenticateToken);

// Get Mortgage route
router.get('/getMortgage/:userId', authenticateToken, async (req, res) => {
  try {
    const { userId } = req.params;
    console.log('userId :>> ', userId);

    // Verify that the authenticated user matches the requested userId
    if (req.user.userId !== userId) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized access'
      });
    }

    // Get all mortgages for the user
    const mortgages = await sequelize.query(
      `
            SELECT 
                muId,
                muAnvaId,
                muName,
                muLoan,
                muInterest,
                muDuration,
                muAnnuity,
                muBalDue,
                muMaturityDate
            FROM mortgUpload1 
            WHERE muAnvaId = :userId
        `,
      {
        replacements: { userId },
        type: QueryTypes.SELECT
      }
    );

    // Get payment history for each mortgage
    const mortgagesWithPayments = await Promise.all(
      mortgages.map(async (mortgage) => {
        const payments = await sequelize.query(
          `
                SELECT TOP 3
                    mvDatePaid,
                    mvAmountPaid
                FROM mortgUpload2 
                WHERE mvMuId = :muId
                ORDER BY mvDatePaid DESC
            `,
          {
            replacements: { muId: mortgage.muId },
            type: QueryTypes.SELECT
          }
        );

        return {
          id: mortgage.muId,
          anvaId: mortgage.muAnvaId,
          name: mortgage.muName,
          loan: {
            value: mortgage.muLoan,
            formatted: new Intl.NumberFormat('en-US', {
              minimumFractionDigits: 2
            }).format(mortgage.muLoan)
          },
          interest: mortgage.muInterest,
          duration: {
            value: mortgage.muDuration,
            formatted: new Intl.NumberFormat('en-US', {
              minimumFractionDigits: 2
            }).format(mortgage.muDuration)
          },
          monthly: {
            value: mortgage.muAnnuity,
            formatted: new Intl.NumberFormat('en-US', {
              minimumFractionDigits: 2
            }).format(mortgage.muAnnuity)
          },
          balance: {
            value: mortgage.muBalDue,
            formatted: new Intl.NumberFormat('en-US', {
              minimumFractionDigits: 2
            }).format(mortgage.muBalDue)
          },
          maturityDate: adjustDateForTimezone(mortgage.muMaturityDate),
          recentPayments: payments.map((payment, index) => ({
            rowNum: index + 1,
            date: adjustDateForTimezone(payment.mvDatePaid),
            amount: {
              value: payment.mvAmountPaid,
              formatted: new Intl.NumberFormat('en-US', {
                minimumFractionDigits: 2
              }).format(payment.mvAmountPaid)
            }
          }))
        };
      })
    );

    // Save log
    await saveLogTable(userId, 'mortgage', 'view_mortgage');

    return res.json({
      success: true,
      data: mortgagesWithPayments
    });
  } catch (error) {
    console.error('Get Mortgage error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Helper function to save log
async function saveLogTable(userId, programName, action) {
  await sequelize.query(
    `
        INSERT INTO LOG(lgUser, lgProgramName, lgAction1, lgDateCreated)
        VALUES (:userId, :programName, :action, GETDATE())
    `,
    {
      replacements: { userId, programName, action },
      type: QueryTypes.INSERT
    }
  );
}

// Helper function to adjust date for timezone
function adjustDateForTimezone(date) {
  if (!date) return null;
  console.log('Original date:', date);
  const d = new Date(date);
  console.log('Date object:', d);
  const adjusted = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .split('T')[0];
  console.log('Adjusted date:', adjusted);
  console.log('Timezone offset (minutes):', d.getTimezoneOffset());
  return adjusted;
}

module.exports = router;
