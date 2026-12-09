const express = require('express');
const router = express.Router();
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const {
  sequelize,
  sequelize_cms,
  sequelize_web
} = require('../config/db.config');
const { QueryTypes } = require('@sequelize/core');

// Configure nodemailer with SendGrid SMTP
const transporter = nodemailer.createTransport({
  host: 'smtp.sendgrid.net',
  port: 465,
  secure: true, // Use SSL
  auth: {
    user: 'apikey',
    pass: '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'
  },
  tls: {
    rejectUnauthorized: false // Accept self-signed certificates
  }
});

// Verify connection configuration
transporter.verify(function (error, success) {
  if (error) {
    console.log('Email server verification error:', error);
  } else {
    console.log('Email server is ready to send messages');
  }
});

// Store OTPs temporarily
const otpStore = new Map();

// Generate OTP
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// Send Email function
async function sendEmail(contactName, contactEmail, contactSubject, message) {
  try {
    const mailOptions = {
      from: {
        name: 'PFTSA Info',
        address: 'donotreply@pftsa.com'
      },
      to: [contactEmail, 'donotreply@pftsa.com'], // Multiple recipients
      subject: contactSubject,
      html: `
                <p>
                    <p>Contact Name : ${contactName}</p>
                    <p>Contact Email : ${contactEmail}</p>
                    <p>Message : ${message}</p>
                </p>
            `
    };

    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error('Send email error:', error);
    throw error;
  }
}

// Send OTP Email function
async function sendOTPEmail(email, otp) {
  try {
    const mailOptions = {
      from: {
        name: 'PFTSA Support',
        address: 'donotreply@pftsa.com'
      },
      to: email,
      subject: 'Password Reset OTP',
      html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                    <h2 style="color: #333;">Password Reset Request</h2>
                    <p>Your OTP for password reset is:</p>
                    <h1 style="color: #4CAF50; font-size: 32px;">${otp}</h1>
                    <p>This OTP will expire in 10 minutes.</p>
                    <p style="color: #666;">If you didn't request this, please ignore this email.</p>
                    <hr>
                    <p style="font-size: 12px; color: #999;">This is an automated message, please do not reply.</p>
                </div>
            `
    };

    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error('Send OTP email error:', error);
    throw error;
  }
}

// Login route
router.post('/login', async (req, res) => {
  try {
    // Add logging to debug the request body
    console.log('Request body:', req.body);

    const { userId, password, deviceId } = req.body;

    // Validate that required fields are present
    if (!userId || !password || !deviceId) {
      console.log('Missing required fields:', {
        userId: userId,
        password: password,
        deviceId: deviceId
      });
      return res.status(400).json({
        success: false,
        message: 'Missing required fields'
      });
    }

    try {
      const users = await sequelize_cms.query(
        `
                SELECT
                    ID,
                    naam,
                    pwnaam,
                    relnr,
                    email,
                    Relatienr =
                    CASE WHEN LEN(NAAM) > 5
                    THEN SUBSTRING(naam, 1, len(rtrim(ltrim(naam))) - 5)
                    ELSE '0' END
                FROM [PFTSA_CMS].[dbo].[VBusers]
                WHERE naam = :userid AND pwnaam = :password
            `,
        {
          replacements: {
            userid: String(userId).trim(),
            password: String(password).trim()
          },
          type: QueryTypes.SELECT,
          logging: console.log
        }
      );

      if (users && users.length > 0) {
        const token = jwt.sign(
          {
            userId: users[0].Relatienr,
            naam: users[0].naam
          },
          process.env.JWT_SECRET,
          { expiresIn: '24h' }
        );

        await saveLog(users[0], deviceId);

        return res.json({
          success: true,
          data: {
            userId: users[0].ID,
            naam: users[0].naam,
            email: users[0].email,
            relatienr: users[0].Relatienr
          },
          token: token
        });
      }

      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    } catch (dbError) {
      console.error('Database error:', dbError);
      return res.status(500).json({
        success: false,
        message: 'Database error',
        error: dbError.message,
        code: dbError.code
      });
    }
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
});

// Get User ID route
router.post('/getUserId', async (req, res) => {
  try {
    const { deviceId } = req.body;

    const users = await sequelize_web.query(
      `
            SELECT * 
            FROM loggedUser
            WHERE deviceId = :deviceId
        `,
      {
        replacements: { deviceId },
        type: QueryTypes.SELECT
      }
    );

    return res.json({ success: true, data: users });
  } catch (error) {
    console.error('Get User ID error:', error);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

// Helper function to save log
async function saveLog(userData, deviceId) {
  try {
    await sequelize_web.query(
      `
            INSERT INTO loggedUser(userId, isLogin, created_date, deviceId)
            VALUES (:userId, :isLogin, GETDATE(), :deviceId)
        `,
      {
        replacements: {
          userId: userData.Relatienr,
          isLogin: 1,
          deviceId: deviceId
        },
        type: QueryTypes.INSERT
      }
    );
  } catch (error) {
    console.error('Save log error:', error);
    throw error;
  }
}

// 1. Request Password Reset
router.post('/forgot-password', async (req, res) => {
  try {
    const { userId } = req.body;

    if (!userId) {
      return res.status(400).json({
        success: false,
        message: 'User ID is required'
      });
    }

    // Check if user exists and get their email
    const user = await sequelize_cms.query(
      `
            SELECT 
                ID,
                naam,
                email,
                Relatienr = CASE 
                    WHEN LEN(NAAM) > 5 
                    THEN SUBSTRING(naam, 1, len(rtrim(ltrim(naam))) - 5)
                    ELSE '0' 
                END
            FROM [PFTSA_CMS].[dbo].[VBusers]
            WHERE naam = :userId
        `,
      {
        replacements: { userId },
        type: QueryTypes.SELECT
      }
    );

    // User not found
    if (!user || user.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User ID not found'
      });
    }

    // Email not registered
    if (!user[0].email) {
      // Get email from NAWBES table
      const nawbesEmail = await sequelize_web.query(
        `
                SELECT [NAW_EMAILADRES] as email
                FROM [dbo].[NAWBES]
                WHERE [NAW_RELNR] = :relatienr
            `,
        {
          replacements: { relatienr: user[0].Relatienr },
          type: QueryTypes.SELECT
        }
      );

      // If email found in NAWBES, update VBusers and proceed
      if (nawbesEmail[0]?.email) {
        await sequelize_cms.query(
          `
                    UPDATE [PFTSA_CMS].[dbo].[VBusers]
                    SET email = :email
                    WHERE naam = :userId
                `,
          {
            replacements: {
              userId,
              email: nawbesEmail[0].email
            },
            type: QueryTypes.UPDATE
          }
        );
        user[0].email = nawbesEmail[0].email;
      } else {
        return res.status(404).json({
          success: false,
          message: 'No email address registered for this user'
        });
      }
    }

    // Generate and store OTP
    const otp = generateOTP();
    const expiryTime = Date.now() + 600000; // 10 minutes
    otpStore.set(userId, {
      otp,
      expiryTime,
      attempts: 0
    });

    // Send OTP via email
    await sendOTPEmail(user[0].email, otp);

    return res.json({
      success: true,
      message: 'OTP sent to registered email',
      data: {
        userId: user[0].ID,
        email: user[0].email.replace(/(?<=.{3}).(?=.*@)/g, '*') // Mask email
      }
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// 2. Verify OTP
router.post('/verify-otp', async (req, res) => {
  try {
    const { userId, otp } = req.body;

    if (!userId || !otp) {
      return res.status(400).json({
        success: false,
        message: 'User ID and OTP are required'
      });
    }

    const otpData = otpStore.get(userId);

    if (!otpData) {
      return res.status(400).json({
        success: false,
        message: 'No OTP request found'
      });
    }

    if (otpData.attempts >= 3) {
      otpStore.delete(userId);
      return res.status(400).json({
        success: false,
        message: 'Too many attempts. Please request a new OTP'
      });
    }

    if (Date.now() > otpData.expiryTime) {
      otpStore.delete(userId);
      return res.status(400).json({
        success: false,
        message: 'OTP expired'
      });
    }

    if (otpData.otp !== otp) {
      otpData.attempts++;
      return res.status(400).json({
        success: false,
        message: 'Invalid OTP'
      });
    }

    // Generate reset token
    const resetToken = jwt.sign({ userId }, process.env.JWT_SECRET, {
      expiresIn: '1h'
    });

    otpStore.delete(userId);

    return res.json({
      success: true,
      message: 'OTP verified successfully',
      resetToken
    });
  } catch (error) {
    console.error('OTP verification error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// 3. Reset Password
router.post('/reset-password', async (req, res) => {
  try {
    const { resetToken, newPassword } = req.body;

    if (!resetToken || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Reset token and new password are required'
      });
    }

    // Verify reset token
    const decoded = jwt.verify(resetToken, process.env.JWT_SECRET);

    // Update password
    await sequelize_cms.query(
      `
            UPDATE [PFTSA_CMS].[dbo].[VBusers]
            SET pwnaam = :newPassword
            WHERE naam = :userId
        `,
      {
        replacements: {
          userId: decoded.userId,
          newPassword
        },
        type: QueryTypes.UPDATE
      }
    );

    return res.json({
      success: true,
      message: 'Password updated successfully'
    });
  } catch (error) {
    console.error('Password reset error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

// Contact route
router.post('/contact', async (req, res) => {
  try {
    const { contactName, contactEmail, contactSubject, message } = req.body;

    if (!contactName || !contactEmail || !contactSubject || !message) {
      return res.status(400).json({
        success: false,
        message: 'All fields are required'
      });
    }

    await sendEmail(contactName, contactEmail, contactSubject, message);

    return res.json({
      success: true,
      message: 'Email sent successfully'
    });
  } catch (error) {
    console.error('Contact form error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

module.exports = router;
