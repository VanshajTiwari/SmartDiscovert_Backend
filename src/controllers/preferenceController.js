const mongoose = require('mongoose');
const Device = require('../models/Device');
const preferenceService = require('../services/preferenceService');

const canAccessDevice = async (req, deviceId) => {
  if (req.isAdmin) return true;
  if (req.deviceId && req.deviceId === deviceId) return true;
  if (req.user) {
    const device = await Device.findOne({ deviceId }).lean();
    if (!device) return false;
    return (
      (device.userId && device.userId.toString() === req.user._id.toString()) ||
      (device.ownerUsername && device.ownerUsername === req.user.username)
    );
  }
  return false;
};

const getMyPreferences = async (req, res, next) => {
  try {
    const target = req.user
      ? { userId: req.user._id }
      : { deviceId: req.deviceId || req.device?.deviceId };

    if (!target.userId && !target.deviceId) {
      return res.status(400).json({ success: false, error: 'Unable to determine user or device scope' });
    }

    const prefs = await preferenceService.getOrCreatePreferences(target);
    return res.status(200).json({ success: true, data: prefs });
  } catch (error) {
    return next(error);
  }
};

const updateMyPreferences = async (req, res, next) => {
  try {
    const target = req.user
      ? { userId: req.user._id }
      : { deviceId: req.deviceId || req.device?.deviceId };

    if (!target.userId && !target.deviceId) {
      return res.status(400).json({ success: false, error: 'Unable to determine user or device scope' });
    }

    const prefs = await preferenceService.upsertPreferences(target, req.body);
    return res.status(200).json({
      success: true,
      message: 'Matching preferences updated',
      data: prefs
    });
  } catch (error) {
    return next(error);
  }
};

const getDevicePreferences = async (req, res, next) => {
  try {
    const deviceId = String(req.params.deviceId || '').trim();
    if (!deviceId) {
      return res.status(400).json({ success: false, error: 'deviceId is required' });
    }

    const allowed = await canAccessDevice(req, deviceId);
    if (!allowed) {
      return res.status(403).json({ success: false, error: 'Forbidden: cannot access another device preferences' });
    }

    const device = await Device.findOne({ deviceId }).lean();
    const prefs = await preferenceService.resolvePreferencesForEvaluation({
      deviceId,
      userId: device?.userId
    });

    return res.status(200).json({ success: true, data: prefs });
  } catch (error) {
    return next(error);
  }
};

const updateDevicePreferences = async (req, res, next) => {
  try {
    const deviceId = String(req.params.deviceId || '').trim();
    if (!deviceId) {
      return res.status(400).json({ success: false, error: 'deviceId is required' });
    }

    const allowed = await canAccessDevice(req, deviceId);
    if (!allowed) {
      return res.status(403).json({ success: false, error: 'Forbidden: cannot update another device preferences' });
    }

    const prefs = await preferenceService.upsertPreferences({ deviceId }, req.body);
    return res.status(200).json({
      success: true,
      message: 'Device matching preferences updated',
      data: prefs
    });
  } catch (error) {
    return next(error);
  }
};

const getUserPreferences = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, error: 'userId must be a valid ID' });
    }

    if (!req.isAdmin && (!req.user || req.user._id.toString() !== userId)) {
      return res.status(403).json({ success: false, error: 'Forbidden: cannot access another user preferences' });
    }

    const prefs = await preferenceService.getOrCreatePreferences({ userId });
    return res.status(200).json({ success: true, data: prefs });
  } catch (error) {
    return next(error);
  }
};

const updateUserPreferences = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ success: false, error: 'userId must be a valid ID' });
    }

    if (!req.isAdmin && (!req.user || req.user._id.toString() !== userId)) {
      return res.status(403).json({ success: false, error: 'Forbidden: cannot update another user preferences' });
    }

    const prefs = await preferenceService.upsertPreferences({ userId }, req.body);
    return res.status(200).json({
      success: true,
      message: 'User matching preferences updated',
      data: prefs
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getMyPreferences,
  updateMyPreferences,
  getDevicePreferences,
  updateDevicePreferences,
  getUserPreferences,
  updateUserPreferences
};
