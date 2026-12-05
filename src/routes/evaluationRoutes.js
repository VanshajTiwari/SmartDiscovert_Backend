const express = require('express');
const router = express.Router();
const evaluationController = require('../controllers/evaluationController');
const { requireDeviceOrAdminAuth, requireClientOrAdminAuth } = require('../middlewares/authMiddleware');

router.post('/evaluate', requireDeviceOrAdminAuth, evaluationController.evaluateProfile);
router.get('/history', requireClientOrAdminAuth, evaluationController.getAnalysisHistory);

module.exports = router;
