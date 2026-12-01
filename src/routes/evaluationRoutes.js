const express = require('express');
const router = express.Router();
const evaluationController = require('../controllers/evaluationController');
const { requireDeviceOrAdminAuth } = require('../middlewares/authMiddleware');

router.post('/evaluate', requireDeviceOrAdminAuth, evaluationController.evaluateProfile);

module.exports = router;
