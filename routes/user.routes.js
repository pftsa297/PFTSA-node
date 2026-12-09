const express = require('express');
const router = express.Router();
const { sql, connectDB } = require('../config/db.config');
const authenticateToken = require('../middleware/auth.middleware');
const {
  sequelize_web,
  sequelize,
  sequelize_cms
} = require('../config/db.config');
const { QueryTypes } = require('@sequelize/core');
const axios = require('axios');

// Protected route - Get user profile
router.get('/profile', authenticateToken, async (req, res) => {
  try {
    const pool = await connectDB();
    const result = await pool
      .request()
      .input('userId', sql.Int, req.user.userId)
      .query('SELECT id, name, email FROM Users WHERE id = @userId');

    if (result.recordset.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json(result.recordset[0]);
  } catch (error) {
    console.error('Profile query error:', error);
    res.status(500).json({ message: 'Server error' });
  }
});

// Get Contact Information
router.get(
  '/contact-info/:userId/:relatienr/:naam',
  authenticateToken,
  async (req, res) => {
    try {
      const { userId, relatienr, naam } = req.params;

      // Verify that the authenticated user matches the requested userId
      if (req.user.userId !== relatienr) {
        return res.status(403).json({
          success: false,
          message: 'Unauthorized access'
        });
      }

      // Get contact info
      const contactInfo = await sequelize_web.query(
        `
            SELECT 
                [Relatienr],
                CONCAT([Naam], ', ', [voornaam]) AS Name,
                CONCAT([Adress], ' ', [Housenr]) AS address,
                CONCAT([Adress], ' ', [Housenr], ' ', ISNULL([hn_ext], '')) AS fullAddress,
                [City],
                CONVERT(char(10), [Geboortedatum], 126) AS birthDate,
                [CivilStat],
                CONCAT([P_Name], ', ', [P_Initial]) AS spouse,
                CONVERT(char(10), [P_DateOfBirth], 126) AS P_birthDate,
                CASE 
                    WHEN [Cell] IS NOT NULL AND [Cell] <> '' THEN CONCAT([Cell], ' / ', [Telephone])
                    ELSE [Telephone]
                END AS phone,
                [Werkgever],
                [C_Firstname1], CONVERT(char(10), [C_DateOfBirth1], 126) AS cDateofBirth1,
                [C_Firstname2], CONVERT(char(10), [C_DateOfBirth2], 126) AS cDateofBirth2,
                [C_Firstname3], CONVERT(char(10), [C_DateOfBirth3], 126) AS cDateofBirth3,
                [C_Firstname4], CONVERT(char(10), [C_DateOfBirth4], 126) AS cDateofBirth4,
                [C_Firstname5], CONVERT(char(10), [C_DateOfBirth5], 126) AS cDateofBirth5,
                [C_Firstname6], CONVERT(char(10), [C_DateOfBirth6], 126) AS cDateofBirth6,
                [C_Firstname7], CONVERT(char(10), [C_DateOfBirth7], 126) AS cDateofBirth7,
                [C_Firstname8], CONVERT(char(10), [C_DateOfBirth8], 126) AS cDateofBirth8
            FROM [dbo].[Relaties] WITH (NOLOCK)
            WHERE [Relatienr] = :relatienr;
        `,
        {
          replacements: { relatienr },
          type: QueryTypes.SELECT
        }
      );

      // Get email from NAWBES table
      const emailInfo = await sequelize_cms.query(
        `
            SELECT email 
            FROM [PFTSA_CMS].[dbo].[VBusers]
            WHERE naam = :naam
        `,
        {
          replacements: { naam },
          type: QueryTypes.SELECT
        }
      );

      if (contactInfo.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Contact information not found'
        });
      }

      // Format children information
      const children = [];
      for (let i = 1; i <= 8; i++) {
        const name = contactInfo[0][`C_Firstname${i}`];
        const dob = contactInfo[0][`cDateofBirth${i}`];
        if (name) {
          children.push({
            name: name.trim(),
            dateOfBirth: dob
          });
        }
      }

      // Combine all information
      const formattedResponse = {
        success: true,
        data: {
          userId: contactInfo[0].Relatienr,
          name: contactInfo[0].Name,
          address: contactInfo[0].address,
          fullAddress: contactInfo[0].fullAddress,
          city: contactInfo[0].City,
          dateOfBirth: contactInfo[0].birthDate,
          maritalStatus: contactInfo[0].CivilStat,
          spouse: {
            name: contactInfo[0].spouse,
            dateOfBirth: contactInfo[0].P_birthDate
          },
          email: emailInfo[0]?.email || null,
          phone: contactInfo[0].phone,
          employer: contactInfo[0].Werkgever,
          children: children
        }
      };

      // Save log
      await saveLogTable(userId, 'contact', 'view_contact');

      return res.json(formattedResponse);
    } catch (error) {
      console.error('Get contact info error:', error);
      return res.status(500).json({
        success: false,
        message: 'Server error',
        error: error.message
      });
    }
  }
);

// Get documents list
router.get('/documents/:relatienr', authenticateToken, async (req, res) => {
  try {
    const { relatienr } = req.params;
    // Verify that the authenticated user matches the requested relatienr
    if (req.user.userId !== relatienr) {
      return res.status(403).json({
        success: false,
        message: 'Unauthorized access'
      });
    }

    try {
      // Make request to the external URL
      const response = await axios.get(
        `https://extranet.pftsa.com/pdfviewed/${relatienr}`,
        {
          headers: {
            Accept: 'application/json',
            'Cache-Control': 'no-cache'
          }
        }
      );

      // Process and structure the response
      let documents = [];
      if (response.data) {
        documents = response.data.map((doc) => {
          const nameSplit = doc.fileName.split('~');
          console.log('nameSplit :>> ', nameSplit);
          return {
            id: doc.id || null,
            fileName: doc.name || doc.fileName,
            fileUrl: `https://extranet.pftsa.com/pdfviewed/${relatienr}/${
              doc.name || doc.fileName
            }`,
            fileSize: doc.size || null,
            uploadDate: doc.date || null,
            documentType: doc.type || 'pdf',
            isViewable: true
          };
        });
      }

      // Save log
      await saveLogTable(relatienr, 'documents', 'view_documents');

      return res.json({
        success: true,
        data: {
          relatienr: relatienr,
          totalDocuments: documents.length,
          documents: documents,
          baseUrl: `https://extranet.pftsa.com/pdfviewed/${relatienr}`
        }
      });
    } catch (fetchError) {
      console.error('Error fetching documents:', fetchError);
      return res.status(500).json({
        success: false,
        message: 'Error fetching documents',
        error: fetchError.message
      });
    }
  } catch (error) {
    console.error('Get documents error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Get document URL
router.get(
  '/documents/:relatienr/:filename',
  authenticateToken,
  async (req, res) => {
    try {
      const { relatienr, filename } = req.params;

      // Verify that the authenticated user matches the requested relatienr
      if (req.user.userId !== relatienr) {
        return res.status(403).json({
          success: false,
          message: 'Unauthorized access'
        });
      }

      // Construct the document URL
      const documentUrl = `https://extranet.pftsa.com/pdfviewed/${relatienr}/${filename}`;

      // Save log
      await saveLogTable(relatienr, 'documents', 'view_document');

      return res.json({
        success: true,
        data: {
          url: documentUrl
        }
      });
    } catch (error) {
      console.error('Get document URL error:', error);
      return res.status(500).json({
        success: false,
        message: 'Server error',
        error: error.message
      });
    }
  }
);

// Update contact information
router.put(
  '/update-contact/:relatienr/:userId',
  authenticateToken,
  async (req, res) => {
    try {
      const { relatienr, userId } = req.params;
      const {
        address,
        houseNumber,
        houseNumberExt,
        city,
        email,
        phone,
        cellPhone
      } = req.body;

      // Verify that the authenticated user matches the requested relatienr
      if (req.user.userId !== relatienr) {
        return res.status(403).json({
          success: false,
          message: 'Unauthorized access'
        });
      }

      // Get current email from VBusers
      const currentUser = await sequelize_cms.query(
        `
            SELECT email 
            FROM [PFTSA_CMS].[dbo].[VBusers]
            WHERE naam = :userId
        `,
        {
          replacements: { userId },
          type: QueryTypes.SELECT
        }
      );

      // Check if email exists for another user
      if (email && email !== currentUser[0]?.email) {
        const existingEmail = await sequelize_cms.query(
          `
                SELECT naam, email
                FROM [PFTSA_CMS].[dbo].[VBusers]
                WHERE email = :email AND naam != :userId
            `,
          {
            replacements: {
              email,
              userId
            },
            type: QueryTypes.SELECT
          }
        );

        if (existingEmail.length > 0) {
          return res.status(400).json({
            success: false,
            message: 'Email already exists for another user',
            data: {
              email,
              existingUser: existingEmail[0].naam
            }
          });
        }
      }

      // Use managed transaction with explicit isolation level
      await sequelize_web.transaction(
        {
          isolationLevel: 'READ COMMITTED'
        },
        async (transaction) => {
          // Update address information in Relaties table
          await sequelize_web.query(
            `
                UPDATE [dbo].[Relaties] WITH (ROWLOCK)
                SET 
                    [Adress] = :address,
                    [Housenr] = :houseNumber,
                    [hn_ext] = :houseNumberExt,
                    [City] = :city,
                    [Telephone] = :phone,
                    [Cell] = :cellPhone
                WHERE [Relatienr] = :relatienr
            `,
            {
              replacements: {
                relatienr,
                address: address || null,
                houseNumber: houseNumber || null,
                houseNumberExt: houseNumberExt || null,
                city: city || null,
                phone: phone || null,
                cellPhone: cellPhone || null
              },
              type: QueryTypes.UPDATE,
              transaction
            }
          );

          // Update email in VBusers table if email has changed
          if (email !== currentUser[0]?.email) {
            await sequelize_cms.query(
              `
                    UPDATE [PFTSA_CMS].[dbo].[VBusers]
                    SET [email] = :email
                    WHERE [naam] = :userId
                `,
              {
                replacements: {
                  userId,
                  email: email || null
                },
                type: QueryTypes.UPDATE,
                transaction
              }
            );
          }

          // Save log within transaction
          await saveLogTable(relatienr, 'contact', 'update_contact');
        }
      );

      return res.json({
        success: true,
        message: 'Contact information updated successfully',
        data: {
          relatienr,
          userId,
          email: email || currentUser[0]?.email,
          updated: true
        }
      });
    } catch (error) {
      console.error('Update contact info error:', error);
      return res.status(500).json({
        success: false,
        message: 'Server error',
        error: error.message
      });
    }
  }
);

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

module.exports = router;
