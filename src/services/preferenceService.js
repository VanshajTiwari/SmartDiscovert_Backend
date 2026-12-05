const MatchingPreference = require('../models/MatchingPreference');
const { parseHeightToInches } = require('./evaluationService');

const VALID_PERSONA_STYLES = new Set([
  'AUTO',
  'JOLLY',
  'ADVENTUROUS',
  'WITTY',
  'CHILL',
  'INTELLECTUAL',
  'CUSTOM'
]);

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const normalizeStringList = (value, fieldName) => {
  if (value === undefined) return undefined;
  if (value === null) return [];

  let items;
  if (typeof value === 'string') {
    items = value.split(',');
  } else if (Array.isArray(value)) {
    items = value;
  } else {
    throw createHttpError(400, `${fieldName} must be an array of strings`);
  }

  const normalized = [];
  const seen = new Set();
  for (const item of items) {
    if (typeof item !== 'string') {
      throw createHttpError(400, `${fieldName} must contain only strings`);
    }
    const trimmed = item.trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      normalized.push(trimmed);
    }
  }
  return normalized;
};

const parseBoundNumber = (value, fieldName, allowHeightString = false) => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    if (allowHeightString) {
      const parsedHeight = parseHeightToInches(value);
      if (parsedHeight !== null) return parsedHeight;
    }
    const num = Number(value.trim());
    if (Number.isFinite(num)) return num;
  }
  throw createHttpError(400, `${fieldName} must be a valid number`);
};

const buildPreferenceUpdate = (body = {}, existing = null) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createHttpError(400, 'Request body must be a JSON object');
  }

  const update = {};

  if (body.ageRange !== undefined) {
    if (!body.ageRange || typeof body.ageRange !== 'object' || Array.isArray(body.ageRange)) {
      throw createHttpError(400, 'ageRange must be an object with min and max');
    }
    const currentMin = existing?.ageRange?.min ?? 18;
    const currentMax = existing?.ageRange?.max ?? 99;
    const min = body.ageRange.min !== undefined
      ? parseBoundNumber(body.ageRange.min, 'ageRange.min')
      : currentMin;
    const max = body.ageRange.max !== undefined
      ? parseBoundNumber(body.ageRange.max, 'ageRange.max')
      : currentMax;

    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 18 || max > 120 || min > max) {
      throw createHttpError(400, 'ageRange must use integer bounds between 18 and 120 with min <= max');
    }
    update.ageRange = { min, max };
  }

  if (body.heightRange !== undefined) {
    if (!body.heightRange || typeof body.heightRange !== 'object' || Array.isArray(body.heightRange)) {
      throw createHttpError(400, 'heightRange must be an object with minInches and maxInches');
    }
    const currentMin = existing?.heightRange?.minInches ?? 48;
    const currentMax = existing?.heightRange?.maxInches ?? 84;
    const rawMin = body.heightRange.minInches ?? body.heightRange.min;
    const rawMax = body.heightRange.maxInches ?? body.heightRange.max;
    const minInches = rawMin !== undefined
      ? parseBoundNumber(rawMin, 'heightRange.minInches', true)
      : currentMin;
    const maxInches = rawMax !== undefined
      ? parseBoundNumber(rawMax, 'heightRange.maxInches', true)
      : currentMax;

    if (minInches < 36 || maxInches > 96 || minInches > maxInches) {
      throw createHttpError(400, 'heightRange must be between 36 and 96 inches with minInches <= maxInches');
    }
    update.heightRange = { minInches, maxInches };
  }

  if (body.habits !== undefined) {
    if (!body.habits || typeof body.habits !== 'object' || Array.isArray(body.habits)) {
      throw createHttpError(400, 'habits must be an object');
    }
    const habitsUpdate = {
      smokingDealbreakers: existing?.habits?.smokingDealbreakers || [],
      drugsDealbreakers: existing?.habits?.drugsDealbreakers || [],
      alcoholDealbreakers: existing?.habits?.alcoholDealbreakers || []
    };

    if (body.habits.smokingDealbreakers !== undefined) {
      habitsUpdate.smokingDealbreakers = normalizeStringList(
        body.habits.smokingDealbreakers,
        'habits.smokingDealbreakers'
      );
    }
    if (body.habits.drugsDealbreakers !== undefined) {
      habitsUpdate.drugsDealbreakers = normalizeStringList(
        body.habits.drugsDealbreakers,
        'habits.drugsDealbreakers'
      );
    }
    if (body.habits.alcoholDealbreakers !== undefined) {
      habitsUpdate.alcoholDealbreakers = normalizeStringList(
        body.habits.alcoholDealbreakers,
        'habits.alcoholDealbreakers'
      );
    }
    update.habits = habitsUpdate;
  }

  if (body.promptKeywords !== undefined) {
    update.promptKeywords = normalizeStringList(body.promptKeywords, 'promptKeywords');
  }

  if (body.personaStyle !== undefined && body.personaStyle !== null) {
    if (typeof body.personaStyle !== 'string' || !body.personaStyle.trim()) {
      throw createHttpError(400, 'personaStyle must be a valid string');
    }
    const normalizedStyle = body.personaStyle.trim().toUpperCase();
    if (!VALID_PERSONA_STYLES.has(normalizedStyle)) {
      throw createHttpError(
        400,
        `personaStyle must be one of: ${Array.from(VALID_PERSONA_STYLES).join(', ')}`
      );
    }
    update.personaStyle = normalizedStyle;
  }

  if (body.useKeywordPrefs !== undefined && body.useKeywordPrefs !== null) {
    if (typeof body.useKeywordPrefs !== 'boolean') {
      throw createHttpError(400, 'useKeywordPrefs must be a boolean');
    }
    update.useKeywordPrefs = body.useKeywordPrefs;
  }

  return update;
};

const getOrCreatePreferences = async ({ userId, deviceId }) => {
  const query = userId ? { userId } : { deviceId };
  let prefs = await MatchingPreference.findOne(query);
  if (!prefs) {
    prefs = await MatchingPreference.findOneAndUpdate(
      query,
      { $setOnInsert: query },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }
  return prefs;
};

const resolvePreferencesForEvaluation = async ({ deviceId, userId, explicitAdminUserId }) => {
  if (explicitAdminUserId) {
    const byUser = await MatchingPreference.findOne({ userId: explicitAdminUserId });
    if (byUser) return byUser;
  }

  if (deviceId) {
    const byDevice = await MatchingPreference.findOne({ deviceId });
    if (byDevice) return byDevice;
  }

  if (userId) {
    const byLinkedUser = await MatchingPreference.findOne({ userId });
    if (byLinkedUser) return byLinkedUser;
  }

  // Auto-provision default preferences so evaluation never fails with 404 on a new device/user
  return getOrCreatePreferences(
    explicitAdminUserId ? { userId: explicitAdminUserId } : { deviceId }
  );
};

const upsertPreferences = async ({ userId, deviceId }, body) => {
  const query = userId ? { userId } : { deviceId };
  const existing = await MatchingPreference.findOne(query).lean();
  const update = buildPreferenceUpdate(body, existing);

  return MatchingPreference.findOneAndUpdate(
    query,
    {
      $setOnInsert: query,
      ...(Object.keys(update).length > 0 ? { $set: update } : {})
    },
    { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
  );
};

module.exports = {
  VALID_PERSONA_STYLES,
  buildPreferenceUpdate,
  getOrCreatePreferences,
  resolvePreferencesForEvaluation,
  upsertPreferences
};
