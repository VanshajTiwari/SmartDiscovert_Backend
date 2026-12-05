/**
 * Smoke and Unit Test suite for HingeBot Backend Architecture
 */
const assert = require('assert');

console.log('--- Starting HingeBot Backend Integrity Tests ---');

// 1. Model schemas check
const Device = require('../src/models/Device');
const BotConfig = require('../src/models/BotConfig');
const Session = require('../src/models/Session');
const EventLog = require('../src/models/EventLog');
const CommandQueue = require('../src/models/CommandQueue');
const evaluationService = require('../src/services/evaluationService');
const preferenceService = require('../src/services/preferenceService');
const groqService = require('../src/services/groqService');
const MatchingPreference = require('../src/models/MatchingPreference');
const ProfileAnalysis = require('../src/models/ProfileAnalysis');
const logger = require('../src/config/logger');

assert(Device && Device.schema, 'Device model is missing or malformed');
assert(BotConfig && BotConfig.schema, 'BotConfig model is missing or malformed');
assert(Session && Session.schema, 'Session model is missing or malformed');
assert(EventLog && EventLog.schema, 'EventLog model is missing or malformed');
assert(CommandQueue && CommandQueue.schema, 'CommandQueue model is missing or malformed');
assert(MatchingPreference && MatchingPreference.schema, 'MatchingPreference model is missing or malformed');
assert(ProfileAnalysis && ProfileAnalysis.schema, 'ProfileAnalysis model is missing or malformed');
console.log('✓ Mongoose models initialized successfully');

let capturedErrorLog = '';
const originalStderrWrite = process.stderr.write;
try {
  process.stderr.write = chunk => {
    capturedErrorLog += chunk;
    return true;
  };
  logger.error('Logger redaction check', {
    GROQ_API_KEY: 'gsk_test-secret',
    prompt: 'private profile text',
    event: 'evaluation'
  });
} finally {
  process.stderr.write = originalStderrWrite;
}
const logEntry = JSON.parse(capturedErrorLog);
assert.strictEqual(logEntry.level, 'error');
assert.strictEqual(logEntry.context.GROQ_API_KEY, '[REDACTED]');
assert.strictEqual(logEntry.context.prompt, '[REDACTED]');
assert.strictEqual(logEntry.context.event, 'evaluation');

assert.deepStrictEqual(
  groqService.sanitizeMatchedKeywords(
    ['HIKING', 'not-configured', 'hiking', 'cooking', 'music', 'travel'],
    ['hiking', 'cooking', 'music', 'travel']
  ),
  ['hiking', 'cooking', 'music'],
  'Groq matches must be limited to configured keywords and capped at three'
);

// 1a. Profile evaluation scoring and height parsing
assert.strictEqual(evaluationService.parseHeightToInches('5\'4"'), 64);
assert.strictEqual(evaluationService.parseHeightToInches('5’4”'), 64);
assert.strictEqual(evaluationService.parseHeightToInches("5'10''"), 70);
assert.strictEqual(evaluationService.parseHeightToInches('165 cm'), 64.96);
assert.strictEqual(evaluationService.parseHeightToInches('1.75 m'), 68.9);
assert.strictEqual(evaluationService.parseHeightToInches('not a height'), null);

const evaluation = evaluationService.evaluateProfile({
  age: 28,
  height: '5\'4"',
  habits: { smoking: 'never', drugs: 'never', alcohol: 'socially' },
  prompts: 'I enjoy HIKING, cooking, music, and travel'
}, {
  ageRange: { min: 18, max: 99 },
  heightRange: { minInches: 48, maxInches: 84 },
  habits: {
    smokingDealbreakers: ['daily'],
    drugsDealbreakers: ['often'],
    alcoholDealbreakers: ['heavily']
  },
  promptKeywords: ['hiking', 'cooking', 'music', 'travel']
}, ['hiking', 'cooking', 'music']);
assert.strictEqual(evaluation.score, 80, 'Prompt keyword bonus must be capped at three matches');
assert.strictEqual(evaluation.hasHardRejection, false);
assert.strictEqual(evaluation.decision, undefined, 'Backend evaluateProfile must not return a LEFT/RIGHT decision');

const thresholdEvaluation = evaluationService.evaluateProfile({
  age: 28,
  height: '5\'4"',
  habits: { smoking: 'never', drugs: 'never' },
  prompts: ['I enjoy hiking']
}, {
  ageRange: { min: 18, max: 99 },
  heightRange: { minInches: 48, maxInches: 84 },
  habits: { smokingDealbreakers: [], drugsDealbreakers: [] },
  promptKeywords: ['hiking']
});
assert.strictEqual(thresholdEvaluation.score, 60);
assert.strictEqual(thresholdEvaluation.hasHardRejection, false);

const dealbreakerEvaluation = evaluationService.evaluateProfile({
  age: 17,
  height: '90 inches',
  habits: { smoking: 'daily', drugs: 'often', alcohol: 'heavily' },
  prompts: 'No matching terms'
}, {
  ageRange: { min: 18, max: 99 },
  heightRange: { minInches: 48, maxInches: 84 },
  habits: {
    smokingDealbreakers: ['daily'],
    drugsDealbreakers: ['often'],
    alcoholDealbreakers: ['heavily']
  },
  promptKeywords: ['hiking']
});
assert.strictEqual(dealbreakerEvaluation.score, -400);
assert.strictEqual(dealbreakerEvaluation.hasHardRejection, true);
console.log('✓ Profile evaluation scoring and height parsing verified');

// 2. Token generation test
const token = Device.generateToken();
assert(token && token.startsWith('hb_'), 'Device token generation failed');
assert(token.length > 20, 'Device token length is too short');
console.log(`✓ Device token generation verified: ${token.substring(0, 10)}...`);

// 3. Controllers check
const authController = require('../src/controllers/authController');
const configController = require('../src/controllers/configController');
const sessionController = require('../src/controllers/sessionController');
const commandController = require('../src/controllers/commandController');
const analyticsController = require('../src/controllers/analyticsController');
const evaluationController = require('../src/controllers/evaluationController');
const preferenceController = require('../src/controllers/preferenceController');

assert(typeof authController.registerDevice === 'function', 'registerDevice must be a function');
assert(typeof configController.getConfig === 'function', 'getConfig must be a function');
assert(typeof configController.updateConfig === 'function', 'updateConfig must be a function');
assert(typeof sessionController.startSession === 'function', 'startSession must be a function');
assert(typeof sessionController.heartbeat === 'function', 'heartbeat must be a function');
assert(typeof sessionController.stopSession === 'function', 'stopSession must be a function');
assert(typeof sessionController.recordBatchEvents === 'function', 'recordBatchEvents must be a function');
assert(typeof commandController.sendCommand === 'function', 'sendCommand must be a function');
assert(typeof analyticsController.getSummary === 'function', 'getSummary must be a function');
assert(typeof evaluationController.evaluateProfile === 'function', 'evaluateProfile must be a function');
assert(typeof evaluationController.getAnalysisHistory === 'function', 'getAnalysisHistory must be a function');
assert(typeof preferenceController.getDevicePreferences === 'function', 'getDevicePreferences must be a function');
assert(typeof preferenceController.updateDevicePreferences === 'function', 'updateDevicePreferences must be a function');
console.log('✓ Controllers verified with expected handlers');

// 4. Services check
const sessionService = require('../src/services/sessionService');
const commandService = require('../src/services/commandService');
const analyticsService = require('../src/services/analyticsService');

assert(typeof sessionService.startSession === 'function', 'sessionService.startSession required');
assert(typeof commandService.queueCommand === 'function', 'commandService.queueCommand required');
assert(typeof analyticsService.getSummary === 'function', 'analyticsService.getSummary required');
assert(typeof preferenceService.resolvePreferencesForEvaluation === 'function', 'preferenceService.resolvePreferencesForEvaluation required');
console.log('✓ Services layer verified');

// 5. Middleware check
const { requireDeviceAuth, requireAdminAuth, requireClientOrAdminAuth } = require('../src/middlewares/authMiddleware');
const { errorHandler, notFoundHandler } = require('../src/middlewares/errorHandler');
assert(typeof requireDeviceAuth === 'function', 'requireDeviceAuth required');
assert(typeof requireAdminAuth === 'function', 'requireAdminAuth required');
assert(typeof requireClientOrAdminAuth === 'function', 'requireClientOrAdminAuth required');
assert(typeof errorHandler === 'function', 'errorHandler required');
assert(typeof notFoundHandler === 'function', 'notFoundHandler required');
console.log('✓ Middlewares verified');

// 6. Error handler statusCode preservation check
let errorStatusCode = null;
let errorPayload = null;
errorHandler(
  Object.assign(new Error('Invalid command'), { statusCode: 400 }),
  { method: 'POST', path: '/api/v1/commands/send' },
  {
    statusCode: 200,
    status(code) {
      errorStatusCode = code;
      return this;
    },
    json(payload) {
      errorPayload = payload;
    }
  },
  () => {}
);
assert.strictEqual(errorStatusCode, 400, 'errorHandler must preserve explicit err.statusCode');
assert.strictEqual(errorPayload.error, 'Invalid command');
console.log('✓ Error handler statusCode preservation verified');

// 7. Preference validation check
const builtPref = preferenceService.buildPreferenceUpdate({
  ageRange: { min: 22, max: 30 },
  heightRange: { minInches: "5'2\"", maxInches: '74' },
  habits: { smokingDealbreakers: 'daily, Often, daily' },
  promptKeywords: ['hiking', 'Hiking', 'cooking'],
  personaStyle: 'adventurous',
  useKeywordPrefs: true
});
assert.deepStrictEqual(builtPref.ageRange, { min: 22, max: 30 });
assert.deepStrictEqual(builtPref.heightRange, { minInches: 62, maxInches: 74 });
assert.deepStrictEqual(builtPref.habits.smokingDealbreakers, ['daily', 'Often']);
assert.deepStrictEqual(builtPref.promptKeywords, ['hiking', 'cooking']);
assert.strictEqual(builtPref.personaStyle, 'ADVENTUROUS');
assert.strictEqual(builtPref.useKeywordPrefs, true);
assert.throws(
  () => preferenceService.buildPreferenceUpdate({ ageRange: { min: 35, max: 25 } }),
  err => err.statusCode === 400
);
assert.throws(
  () => preferenceService.buildPreferenceUpdate({ personaStyle: 'INVALID_STYLE' }),
  err => err.statusCode === 400
);
console.log('✓ Preference validation verified');

// 8. Controller robustness: HingeBot contract, AI comment/persona, keyword toggle, Groq fallback
(async () => {
  const origResolve = preferenceService.resolvePreferencesForEvaluation;
  const origAnalyzeAI = groqService.analyzeProfileWithAI;
  const origUpsertAnalysis = ProfileAnalysis.findOneAndUpdate;

  try {
    preferenceService.resolvePreferencesForEvaluation = async ({ deviceId }) => ({
      deviceId,
      ageRange: { min: 21, max: 35 },
      heightRange: { minInches: 60, maxInches: 78 },
      habits: { smokingDealbreakers: ['yes', 'daily'], drugsDealbreakers: ['often'], alcoholDealbreakers: ['heavily'] },
      promptKeywords: ['hiking'],
      personaStyle: 'AUTO',
      useKeywordPrefs: false
    });
    ProfileAnalysis.findOneAndUpdate = async (_query, update) => ({
      _id: 'analysis_mock_1',
      ...update.$set
    });

    // 8a. Full AI match with HingeBot contract (useKeywordPrefs: false)
    groqService.analyzeProfileWithAI = async () => ({
      detectedPersona: 'Adventurous',
      aiFitScore: 0.9,
      reason: 'Great match with outdoor interests',
      suggestedComment: 'That sounds like an amazing hike! Which national park has been your favorite?',
      matchedKeywords: []
    });

    let aiStatus = null;
    let aiBody = null;
    await evaluationController.evaluateProfile(
      {
        deviceId: 'android-device-id-12345',
        body: {
          sessionId: 'sess_1710000000000',
          hingeProfileId: 'hinge_sess_1710000000000_1_18a2b3c4',
          personaStyle: 'AUTO',
          useKeywordPrefs: false,
          promptKeywords: ['hiking', 'travel', 'coffee'],
          extractedData: {
            age: 26,
            height: '5\'10"',
            habits: { smoking: 'never', drugs: 'no', alcohol: 'socially' },
            prompts: [{ question: 'My ideal Sunday', answer: 'Hiking in national parks' }]
          }
        }
      },
      {
        status(code) { aiStatus = code; return this; },
        json(payload) { aiBody = payload; }
      },
      (err) => { throw err; }
    );
    assert.strictEqual(aiStatus, 200);
    assert.strictEqual(aiBody.success, true);
    assert.strictEqual(aiBody.data.decision, undefined, 'Backend must not return decision');
    assert(aiBody.data.score >= 0.9 && aiBody.data.score <= 1.0, 'Score must be normalized 0.0-1.0');
    assert.strictEqual(aiBody.data.detectedPersona, 'Adventurous');
    assert.strictEqual(aiBody.data.matchMode, 'GENUINE_AI');
    assert.strictEqual(typeof aiBody.data.reason, 'string');
    assert(Array.isArray(aiBody.data.reasons));
    assert(aiBody.data.suggestedComment.includes('national park'));

    // 8b. When useKeywordPrefs: true and zero keywords match -> LEFT
    groqService.analyzeProfileWithAI = async () => ({
      detectedPersona: 'Chill',
      aiFitScore: 0.9,
      reason: 'Relaxed vibe',
      suggestedComment: 'Nice Sunday routine!',
      matchedKeywords: []
    });
    let kwStatus = null;
    let kwBody = null;
    await evaluationController.evaluateProfile(
      {
        deviceId: 'android-device-id-12345',
        body: {
          sessionId: 'sess_1710000000000',
          hingeProfileId: 'prof_kw_miss',
          useKeywordPrefs: true,
          promptKeywords: ['astronomy'],
          extractedData: {
            age: 26,
            height: '5\'10"',
            habits: { smoking: 'never', drugs: 'no', alcohol: 'socially' },
            prompts: [{ question: 'Sunday', answer: 'Sleeping in and reading' }]
          }
        }
      },
      {
        status(code) { kwStatus = code; return this; },
        json(payload) { kwBody = payload; }
      },
      (err) => { throw err; }
    );
    assert.strictEqual(kwStatus, 200);
    assert.strictEqual(kwBody.data.decision, undefined);
    assert(kwBody.data.score < 0.6);
    assert.strictEqual(typeof kwBody.data.suggestedComment, 'string');

    // 8c. Groq outage fallback + null fields
    groqService.analyzeProfileWithAI = async () => {
      const err = new Error('Simulated Groq outage');
      err.code = 'GROQ_TIMEOUT';
      err.statusCode = 504;
      throw err;
    };

    let fallbackStatus = null;
    let fallbackBody = null;
    await evaluationController.evaluateProfile(
      {
        deviceId: '2e95601829b8bd57',
        body: {
          sessionId: 'sess_1',
          hingeProfileId: 'prof_2',
          useKeywordPrefs: true,
          extractedData: {
            age: 26,
            height: '5’6”',
            habits: { smoking: 'never', drugs: 'never', alcohol: 'socially' },
            prompts: ['Love weekend hiking']
          }
        }
      },
      {
        status(code) { fallbackStatus = code; return this; },
        json(payload) { fallbackBody = payload; }
      },
      (err) => { throw err; }
    );
    assert.strictEqual(fallbackStatus, 200);
    assert.strictEqual(fallbackBody.data.matchMode, 'LOCAL_FALLBACK');
    assert(fallbackBody.data.score >= 0.9 && fallbackBody.data.score <= 1.0);
    assert.strictEqual(fallbackBody.data.decision, undefined);
    assert.strictEqual(typeof fallbackBody.data.suggestedComment, 'string');

    const emptyBatch = await sessionService.recordBatchEvents({
      sessionId: 'sess_1',
      deviceId: '2e95601829b8bd57',
      events: [null, { eventType: 'UNKNOWN_EVENT' }, {}]
    });
    assert.deepStrictEqual(emptyBatch, { insertedCount: 0, skippedCount: 3 });

    console.log('✓ HingeBot contract, AI persona/comment, keyword toggle, and Groq fallback verified');
    console.log('--- All Integrity Tests Passed! ---');
  } finally {
    preferenceService.resolvePreferencesForEvaluation = origResolve;
    groqService.analyzeProfileWithAI = origAnalyzeAI;
    ProfileAnalysis.findOneAndUpdate = origUpsertAnalysis;
  }
})().catch(err => {
  console.error(err);
  process.exit(1);
});
