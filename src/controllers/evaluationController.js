const mongoose = require('mongoose');
const MatchingPreference = require('../models/MatchingPreference');
const ProfileAnalysis = require('../models/ProfileAnalysis');
const evaluationService = require('../services/evaluationService');
const groqService = require('../services/groqService');
const logger = require('../config/logger');

const evaluateProfile = async (req, res, next) => {
  try {
    const body = req.body || {};
    const deviceId = req.isAdmin
      ? body.deviceId
      : req.deviceId || req.device?.deviceId;
    const sessionId = body.sessionId;
    const hingeProfileId = body.hingeProfileId;
    const extractedData = body.extractedData;

    if (typeof deviceId !== 'string' || !deviceId.trim()) {
      return res.status(400).json({ success: false, error: 'deviceId is required' });
    }
    if (typeof sessionId !== 'string' || !sessionId.trim()) {
      return res.status(400).json({ success: false, error: 'sessionId is required' });
    }
    if (typeof hingeProfileId !== 'string' || !hingeProfileId.trim()) {
      return res.status(400).json({ success: false, error: 'hingeProfileId is required' });
    }
    if (!extractedData || typeof extractedData !== 'object' || Array.isArray(extractedData)) {
      return res.status(400).json({ success: false, error: 'extractedData must be an object' });
    }

    if (extractedData.habits !== undefined &&
      (!extractedData.habits || typeof extractedData.habits !== 'object' || Array.isArray(extractedData.habits))) {
      return res.status(400).json({ success: false, error: 'extractedData.habits must be an object' });
    }

    const prompts = extractedData.prompts ?? extractedData.promptAnswers;
    if (prompts !== undefined && typeof prompts !== 'string' && !Array.isArray(prompts)) {
      return res.status(400).json({ success: false, error: 'extractedData.prompts must be a string or an array' });
    }

    if (extractedData.age !== undefined && extractedData.age !== null && extractedData.age !== '') {
      const age = typeof extractedData.age === 'number' ||
        (typeof extractedData.age === 'string' && extractedData.age.trim())
        ? Number(extractedData.age)
        : NaN;
      if (!Number.isInteger(age) || age < 0) {
        return res.status(400).json({ success: false, error: 'extractedData.age must be a non-negative integer' });
      }
    }

    if (extractedData.height !== undefined && extractedData.height !== null && extractedData.height !== '') {
      if (evaluationService.parseHeightToInches(extractedData.height) === null) {
        return res.status(400).json({ success: false, error: 'extractedData.height must be a valid height' });
      }
    }

    if (body.userId !== undefined && req.isAdmin && !mongoose.isValidObjectId(body.userId)) {
      return res.status(400).json({ success: false, error: 'userId must be a valid ID' });
    }

    const preferenceUserId = req.isAdmin ? body.userId : req.device?.userId;
    let preferences = preferenceUserId
      ? await MatchingPreference.findOne({ userId: preferenceUserId })
      : null;

    if (!preferences) {
      preferences = await MatchingPreference.findOne({ deviceId: deviceId.trim() });
    }

    if (!preferences) {
      return res.status(404).json({
        success: false,
        error: 'No matching preferences found for this device or user'
      });
    }

    logger.debug('Evaluating profile', {
      deviceId: deviceId.trim(),
      inputItemCount: Array.isArray(extractedData.prompts ?? extractedData.promptAnswers)
        ? (extractedData.prompts ?? extractedData.promptAnswers).length
        : Number(Boolean(extractedData.prompts ?? extractedData.promptAnswers)),
      keywordCount: Array.isArray(preferences.promptKeywords) ? preferences.promptKeywords.length : 0
    });

    const semanticPromptMatches = await groqService.matchPromptKeywords(
      extractedData.prompts ?? extractedData.promptAnswers ?? [],
      preferences.promptKeywords
    );
    const result = evaluationService.evaluateProfile(
      extractedData,
      preferences,
      semanticPromptMatches
    );
    await ProfileAnalysis.create({
      deviceId: deviceId.trim(),
      sessionId: sessionId.trim(),
      hingeProfileId: hingeProfileId.trim(),
      extractedData,
      score: result.score,
      decision: result.decision,
      reasons: result.reasons
    });

    logger.info('Profile evaluation saved', {
      decision: result.decision,
      score: result.score
    });

    return res.status(200).json({
      success: true,
      data: {
        decision: result.decision,
        score: result.score,
        reasons: result.reasons
      }
    });
  } catch (error) {
    if (error.code && error.code.startsWith('GROQ_')) {
      logger.error('Groq semantic prompt matching failed', {
        code: error.code,
        statusCode: error.statusCode,
        error
      });
      return res.status(error.statusCode || 502).json({
        success: false,
        error: error.message
      });
    }
    return next(error);
  }
};

module.exports = {
  evaluateProfile
};
