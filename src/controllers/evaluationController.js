const mongoose = require('mongoose');
const Device = require('../models/Device');
const ProfileAnalysis = require('../models/ProfileAnalysis');
const evaluationService = require('../services/evaluationService');
const preferenceService = require('../services/preferenceService');
const groqService = require('../services/groqService');
const logger = require('../config/logger');

const evaluateProfile = async (req, res, next) => {
  try {
    const body = req.body || {};
    const deviceId = req.isAdmin
      ? body.deviceId
      : req.deviceId || req.device?.deviceId || body.deviceId;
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

    if (extractedData.habits !== undefined && extractedData.habits !== null &&
      (typeof extractedData.habits !== 'object' || Array.isArray(extractedData.habits))) {
      return res.status(400).json({ success: false, error: 'extractedData.habits must be an object' });
    }

    const prompts = extractedData.prompts ?? extractedData.promptAnswers;
    if (prompts !== undefined && prompts !== null && typeof prompts !== 'string' && !Array.isArray(prompts)) {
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

    if (body.personaStyle !== undefined && body.personaStyle !== null) {
      if (typeof body.personaStyle !== 'string' || !body.personaStyle.trim()) {
        return res.status(400).json({ success: false, error: 'personaStyle must be a non-empty string' });
      }
      const style = body.personaStyle.trim().toUpperCase();
      if (!preferenceService.VALID_PERSONA_STYLES.has(style)) {
        return res.status(400).json({
          success: false,
          error: `personaStyle must be one of: ${Array.from(preferenceService.VALID_PERSONA_STYLES).join(', ')}`
        });
      }
    }

    if (body.useKeywordPrefs !== undefined && body.useKeywordPrefs !== null && typeof body.useKeywordPrefs !== 'boolean') {
      return res.status(400).json({ success: false, error: 'useKeywordPrefs must be a boolean' });
    }

    if (body.promptKeywords !== undefined && body.promptKeywords !== null) {
      if (!Array.isArray(body.promptKeywords) || body.promptKeywords.some(k => typeof k !== 'string')) {
        return res.status(400).json({ success: false, error: 'promptKeywords must be an array of strings' });
      }
    }

    if (body.userId !== undefined && req.isAdmin && !mongoose.isValidObjectId(body.userId)) {
      return res.status(400).json({ success: false, error: 'userId must be a valid ID' });
    }

    const cleanDeviceId = deviceId.trim();
    const cleanSessionId = sessionId.trim();
    const cleanProfileId = hingeProfileId.trim();

    const preferences = await preferenceService.resolvePreferencesForEvaluation({
      deviceId: cleanDeviceId,
      userId: req.device?.userId,
      explicitAdminUserId: req.isAdmin ? body.userId : undefined
    });

    const effectivePersonaStyle = typeof body.personaStyle === 'string' && body.personaStyle.trim()
      ? body.personaStyle.trim().toUpperCase()
      : (preferences.personaStyle || 'AUTO');

    const effectiveUseKeywordPrefs = typeof body.useKeywordPrefs === 'boolean'
      ? body.useKeywordPrefs
      : Boolean(preferences.useKeywordPrefs);

    const effectiveKeywords = Array.isArray(body.promptKeywords)
      ? body.promptKeywords.map(k => k.trim()).filter(Boolean)
      : (Array.isArray(preferences.promptKeywords) ? preferences.promptKeywords : []);

    const effectivePreferences = {
      ...(typeof preferences.toObject === 'function' ? preferences.toObject() : preferences),
      promptKeywords: effectiveKeywords,
      personaStyle: effectivePersonaStyle,
      useKeywordPrefs: effectiveUseKeywordPrefs
    };

    const promptInput = prompts ?? [];
    const hasPrompts = Array.isArray(promptInput) ? promptInput.length > 0 : Boolean(String(promptInput).trim());

    logger.debug('Evaluating profile', {
      deviceId: cleanDeviceId,
      inputItemCount: Array.isArray(promptInput)
        ? promptInput.length
        : Number(Boolean(promptInput)),
      personaStyle: effectivePersonaStyle,
      useKeywordPrefs: effectiveUseKeywordPrefs,
      keywordCount: effectiveKeywords.length
    });

    let aiResult = null;
    let semanticPromptMatches;
    let matchMode = 'RULE_BASED';

    if (hasPrompts) {
      try {
        aiResult = await groqService.analyzeProfileWithAI({
          prompts: promptInput,
          promptKeywords: effectiveKeywords,
          useKeywordPrefs: effectiveUseKeywordPrefs,
          personaStyle: effectivePersonaStyle
        });
        semanticPromptMatches = aiResult?.matchedKeywords || [];
        matchMode = 'GENUINE_AI';
      } catch (groqErr) {
        logger.warn('Groq AI profile analysis failed; falling back to local rule scoring', {
          code: groqErr.code,
          statusCode: groqErr.statusCode,
          error: groqErr
        });
        semanticPromptMatches = undefined;
        matchMode = 'LOCAL_FALLBACK';
      }
    }

    const ruleResult = evaluationService.evaluateProfile(
      extractedData,
      effectivePreferences,
      semanticPromptMatches
    );

    const outcome = evaluationService.buildConfidenceOutcome({
      ruleResult,
      aiResult,
      useKeywordPrefs: effectiveUseKeywordPrefs,
      effectiveKeywords,
      prompts: promptInput
    });

    const savedAnalysis = await ProfileAnalysis.findOneAndUpdate(
      {
        deviceId: cleanDeviceId,
        hingeProfileId: cleanProfileId
      },
      {
        $set: {
          sessionId: cleanSessionId,
          extractedData,
          score: outcome.score,
          rawScore: ruleResult.score,
          reason: outcome.reason,
          reasons: outcome.reasons,
          suggestedComment: outcome.suggestedComment,
          detectedPersona: outcome.detectedPersona,
          personaStyle: effectivePersonaStyle,
          useKeywordPrefs: effectiveUseKeywordPrefs,
          matchMode,
          evaluatedAt: new Date()
        }
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true
      }
    );

    logger.info('Profile evaluation saved', {
      score: outcome.score,
      detectedPersona: outcome.detectedPersona,
      matchMode
    });

    return res.status(200).json({
      success: true,
      data: {
        score: outcome.score,
        reason: outcome.reason,
        reasons: outcome.reasons,
        suggestedComment: outcome.suggestedComment,
        detectedPersona: outcome.detectedPersona,
        analysisId: savedAnalysis._id.toString(),
        matchMode
      }
    });
  } catch (error) {
    return next(error);
  }
};

const getAnalysisHistory = async (req, res, next) => {
  try {
    const { deviceId, sessionId, minScore, maxScore } = req.query;
    const rawPage = parseInt(req.query.page || '1', 10);
    const rawLimit = parseInt(req.query.limit || '20', 10);
    const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 20;

    const query = {};
    if (sessionId) query.sessionId = String(sessionId).trim();
    if (minScore !== undefined || maxScore !== undefined) {
      query.score = {};
      if (minScore !== undefined && Number.isFinite(Number(minScore))) {
        query.score.$gte = Number(minScore);
      }
      if (maxScore !== undefined && Number.isFinite(Number(maxScore))) {
        query.score.$lte = Number(maxScore);
      }
      if (Object.keys(query.score).length === 0) delete query.score;
    }

    if (req.isAdmin) {
      if (deviceId) query.deviceId = String(deviceId).trim();
    } else if (req.user) {
      const ownedDevices = await Device.find({
        $or: [{ userId: req.user._id }, { ownerUsername: req.user.username }]
      }).select('deviceId').lean();
      const ownedIds = ownedDevices.map(d => d.deviceId);

      if (deviceId) {
        const cleanTarget = String(deviceId).trim();
        if (!ownedIds.includes(cleanTarget)) {
          return res.status(403).json({ success: false, error: 'Forbidden: device does not belong to user' });
        }
        query.deviceId = cleanTarget;
      } else {
        query.deviceId = { $in: ownedIds };
      }
    } else {
      query.deviceId = req.deviceId || req.device?.deviceId;
    }

    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      ProfileAnalysis.find(query).sort({ evaluatedAt: -1 }).skip(skip).limit(limit).lean(),
      ProfileAnalysis.countDocuments(query)
    ]);

    return res.status(200).json({
      success: true,
      data: {
        analyses: items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit)
        }
      }
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  evaluateProfile,
  getAnalysisHistory
};
