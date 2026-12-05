const express = require('express');
const router = express.Router();
const preferenceController = require('../controllers/preferenceController');
const { requireClientOrAdminAuth } = require('../middlewares/authMiddleware');

router.use(requireClientOrAdminAuth);

router.get('/me', preferenceController.getMyPreferences);
router.put('/me', preferenceController.updateMyPreferences);

router.get('/user/:userId', preferenceController.getUserPreferences);
router.put('/user/:userId', preferenceController.updateUserPreferences);

router.get('/:deviceId', preferenceController.getDevicePreferences);
router.put('/:deviceId', preferenceController.updateDevicePreferences);

module.exports = router;
