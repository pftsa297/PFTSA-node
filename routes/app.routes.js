const express = require('express');
const router = express.Router();

router.get('/version', (req, res) => {
  try {
    return res.json({
      success: true,
      data: {
        version: process.env.APP_VERSION || '2.0.0',
        minVersion: process.env.MIN_APP_VERSION || '1.0.0',
        forceUpdate: process.env.FORCE_UPDATE === 'true' || true,
        updateMessage:
          process.env.UPDATE_MESSAGE ||
          'Please update your app to the latest version.'
      }
    });
  } catch (error) {
    console.error('Version check error:', error);
    return res.status(500).json({
      success: false,
      message: 'Server error',
      error: error.message
    });
  }
});

module.exports = router;
