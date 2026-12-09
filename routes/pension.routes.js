const express = require('express');
const router = express.Router();
const { sequelize_web, sequelize } = require('../config/db.config');
const { QueryTypes } = require('@sequelize/core');
const authenticateToken = require('../middleware/auth.middleware');

// 1. Get Basic Pension Info (Retirement & Enrollment Dates)
router.get('/basic-info/:relatienr', authenticateToken, async (req, res) => {
  try {
    const { relatienr } = req.params;
    if (req.user.userId !== relatienr) {
      return res
        .status(403)
        .json({ success: false, message: 'Unauthorized access' });
    }

    const [retirementDate, enrollmentDate] = await Promise.all([
      sequelize_web.query(
        `
                SELECT TOP 1 [Relatienr], CONVERT(char(10), [PensioenDatum], 126) as pensionDate
                FROM [dbo].[Polissen] WITH (NOLOCK)
                WHERE [Relatienr] = :relatienr 
                AND ([Polisnr] like '%DB%' or [Polisnr] like '%DC%')
                ORDER BY [PensioenDatum] DESC
            `,
        {
          replacements: { relatienr },
          type: QueryTypes.SELECT,
          timeout: 60000
        }
      ),
      sequelize_web.query(
        `
                SELECT POL_RELNR, 
                    CONVERT(char(10), POL_ING_DATUM, 126) as pensionEnrollmentDate
                FROM (
                    SELECT POL_RELNR, POL_ING_DATUM, 
                        ROW_NUMBER() OVER (PARTITION BY POL_RELNR ORDER BY POL_ING_DATUM DESC) AS rn
                    FROM [PFTSA_WEB].[dbo].[POLBES] WITH (NOLOCK)
                    WHERE POL_RELNR = :relatienr
                ) a
                WHERE rn = 1
            `,
        {
          replacements: { relatienr },
          type: QueryTypes.SELECT,
          timeout: 60000
        }
      )
    ]);

    return res.json({
      success: true,
      data: {
        retirementDate: retirementDate[0]?.pensionDate,
        enrollmentDate: enrollmentDate[0]?.pensionEnrollmentDate
      }
    });
  } catch (error) {
    console.error('Get basic pension info error:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Server error', error: error.message });
  }
});

// 2. Get Pension Data
router.get('/pension-data/:relatienr', authenticateToken, async (req, res) => {
  try {
    const { relatienr } = req.params;
    if (req.user.userId !== relatienr) {
      return res
        .status(403)
        .json({ success: false, message: 'Unauthorized access' });
    }

    const pensionData = await sequelize_web.query(
      `select
        a1.[Relatienr],
        a1.[Volgnr],
        a1.[VolgnrSub],
        a2.[MijOms] as employer,
        a1.branche,
        a1.[BrancheOms] as type,
        CASE
        WHEN a3.CivilStat = 'Single' or a3.CivilStat = 'Unmarried'
        THEN (IsNull(a1.[VerwAlleenstPensioen], 0) + IsNull(a1.[Pensioen], 0)) / 12
        ELSE (IsNull(a1.[VerwPensioen], 0) + IsNull(a1.[Pensioen], 0)) / 12
        END as estimatedPension,
        a1.[Pensioendatum] as pensionDate
        FROM
        [PolisVariabel] a0
        inner join
        [Polissen] a1
        on
        a0.Relatienr = a1.Relatienr and a0.Volgnr = a1.Volgnr
        inner join
        [dbo].[Maatschappij] a2
        on
        a1.[Maatschappij] = a2.[MijNr]
        inner join
        Relaties a3
        on
        a1.[Relatienr] = a3.[Relatienr]
        where
        a1.relatienr = :relatienr and
        a0.Label = 80100 and
        a0.info in ('00010', '00011', '00050', '00056', '00057', '00030')`,
      {
        replacements: { relatienr },
        type: QueryTypes.SELECT,
        timeout: 60000
      }
    );
    const lumpsumAmount = await sequelize_web.query(
      `SELECT sum(Spaarsaldo) AS lumpsumAmount from [Polissen] where Relatienr = :relatienr`,
      {
        replacements: { relatienr },
        type: QueryTypes.SELECT,
        timeout: 60000
      }
    );

    console.log('pensionData', pensionData);
    console.log('lumpsumAmount', lumpsumAmount);

    const formattedData = pensionData.map((pension) => ({
      ...pension,
      pensionDate: adjustDateForTimezone(pension.pensionDate),
      estimatedPension: parseFloat(pension.estimatedPension || 0),
      formattedEstimatedPension: parseFloat(
        new Intl.NumberFormat('en-US', {
          minimumFractionDigits: 2
        }).format(pension.estimatedPension || 0)
      ),
      lumpsumAmount: lumpsumAmount[0].lumpsumAmount
    }));

    return res.json({
      success: true,
      data: formattedData
    });
  } catch (error) {
    console.error('Get pension data error:', error);
    return res
      .status(500)
      .json({ success: false, message: 'Server error', error: error.message });
  }
});

// 3. Get Payment Details
router.get(
  '/payment-details/:relatienr/:year?',
  authenticateToken,
  async (req, res) => {
    try {
      const { relatienr, year } = req.params;
      if (req.user.userId !== relatienr) {
        return res
          .status(403)
          .json({ success: false, message: 'Unauthorized access' });
      }

      const currentYear = new Date().getFullYear();
      const yearsToQuery = year ? [year] : [currentYear - 1, currentYear];

      const paymentQueries = yearsToQuery.map((yr) =>
        sequelize_web.query(
          `
                SELECT TOP 100
                    a1.[VolgnrSub],
                    a1.[Bkdtm],
                    CONVERT(char(10), a1.[Boekdatum], 126) AS Boekdatum,
                    a1.[valid],
                    a1.[year],
                    a1.[Months],
                    a1.[PremiumEmployer],
                    a1.[PremiumParticipant],
                    a1.[TotalGrossPremium],
                    a2.[relatienr],
                    a2.[polisnr],
                    a3.[MijOms] AS employer
                FROM [facturen] a1 WITH (NOLOCK)
                JOIN [polissen] a2 WITH (NOLOCK) 
                    ON a1.[relatienr] = a2.[relatienr]
                    AND a2.[statusoms] = 'Active'  -- Filtering status within JOIN improves performance
                JOIN [Maatschappij] a3 WITH (NOLOCK) 
                    ON a2.[Maatschappij] = a3.[MijNr]
                JOIN [PolisVariabel] a0 WITH (NOLOCK) 
                    ON a0.[Relatienr] = a1.[Relatienr] 
                    AND a0.[Volgnr] = a1.[Volgnr]
                    AND a0.[Label] = 80100  -- Move fixed conditions inside JOIN
                    AND a0.[info] IN ('00010', '00011', '00050', '00056', '00057', '00030') 
                WHERE a1.[relatienr] = :relatienr 
                AND a1.[year] = :year
                ORDER BY a1.[Boekdatum] DESC;
            `,
          {
            replacements: { relatienr, year: yr.toString() },
            type: QueryTypes.SELECT,
            timeout: 60000
          }
        )
      );

      const paymentResults = await Promise.all(paymentQueries);

      const paymentDetails = {};
      yearsToQuery.forEach((yr, index) => {
        const payments = paymentResults[index];
        if (payments.length > 0) {
          paymentDetails[yr] = {
            payments: payments.map((payment) => ({
              ...payment,
              TotalGrossPremium: parseFloat(payment.TotalGrossPremium || 0),
              formattedTotalGrossPremium: new Intl.NumberFormat('en-US', {
                minimumFractionDigits: 2
              }).format(payment.TotalGrossPremium || 0)
            })),
            total: payments.reduce(
              (sum, payment) =>
                sum + (parseFloat(payment.TotalGrossPremium) || 0),
              0
            )
          };
        }
      });

      return res.json({
        success: true,
        data: paymentDetails
      });
    } catch (error) {
      console.error('Get payment details error:', error);
      return res.status(500).json({
        success: false,
        message: 'Server error',
        error: error.message
      });
    }
  }
);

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
