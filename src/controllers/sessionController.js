const sessionService = require('../services/sessionService');

const VALID_SESSION_STATES = new Set(['IDLE', 'RUNNING', 'PAUSED', 'STOPPED', 'ERROR']);

const toNonNegativeInt = (value, fallback = 0) => {
  if (value === undefined || value === null || value === '') return fallback;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.floor(num);
};

/**
 * Create or initialize a session
 * POST /api/v1/sessions/start
 */
const startSession = async (req, res, next) => {
  try {
    const deviceId = req.body?.deviceId 
      || req.body?.device_id 
      || req.deviceId 
      || req.device?.deviceId 
      || 'android_device_bot';

    const sessionId = req.body?.sessionId || req.body?.session_id;

    const session = await sessionService.startSession({ sessionId, deviceId });

    res.status(201).json({
      success: true,
      message: 'Session started successfully',
      data: session
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Heartbeat update from Android automation service
 * POST /api/v1/sessions/heartbeat
 */
const heartbeat = async (req, res, next) => {
  try {
    const deviceId = req.body?.deviceId 
      || req.body?.device_id 
      || req.deviceId 
      || req.device?.deviceId 
      || 'android_device_bot';

    const sessionId = req.body?.sessionId 
      || req.body?.session_id 
      || `sess_${deviceId}`;

    const rawState = typeof (req.body?.state || req.body?.sessionState) === 'string'
      ? (req.body?.state || req.body?.sessionState).trim().toUpperCase()
      : 'RUNNING';
    const state = VALID_SESSION_STATES.has(rawState) ? rawState : 'RUNNING';
    const rightCount = toNonNegativeInt(req.body?.rightCount ?? req.body?.right_count, 0);
    const leftCount = toNonNegativeInt(req.body?.leftCount ?? req.body?.left_count, 0);
    const totalCount = toNonNegativeInt(
      req.body?.totalCount ?? req.body?.total_count,
      rightCount + leftCount
    );
    const durationSeconds = toNonNegativeInt(
      req.body?.durationSeconds ?? req.body?.duration_seconds ?? req.body?.duration,
      0
    );

    const session = await sessionService.processHeartbeat({
      sessionId,
      deviceId,
      state,
      rightCount,
      leftCount,
      totalCount,
      durationSeconds
    });

    res.status(200).json({
      success: true,
      data: session
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Stop and finalize a session
 * POST /api/v1/sessions/stop
 */
const stopSession = async (req, res, next) => {
  try {
    const deviceId = req.body?.deviceId 
      || req.body?.device_id 
      || req.deviceId 
      || req.device?.deviceId 
      || 'android_device_bot';

    const sessionId = req.body?.sessionId 
      || req.body?.session_id 
      || `sess_${deviceId}`;

    const stopReason = req.body?.stopReason || req.body?.stop_reason || 'COMPLETED';
    const rawDuration = req.body?.durationSeconds ?? req.body?.duration_seconds ?? req.body?.duration;
    const durationSeconds = rawDuration !== undefined && rawDuration !== null && rawDuration !== ''
      ? toNonNegativeInt(rawDuration, undefined)
      : undefined;

    const session = await sessionService.stopSession({
      sessionId,
      deviceId,
      stopReason,
      durationSeconds
    });

    res.status(200).json({
      success: true,
      message: 'Session stopped successfully',
      data: session
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Bulk upload of logged SessionEvents
 * POST /api/v1/events/batch
 */
const recordBatchEvents = async (req, res, next) => {
  try {
    const deviceId = req.body?.deviceId 
      || req.body?.device_id 
      || req.deviceId 
      || req.device?.deviceId 
      || 'android_device_bot';

    const sessionId = req.body?.sessionId 
      || req.body?.session_id 
      || `sess_${deviceId}`;

    const events = req.body?.events || req.body?.eventList || [];

    if (!Array.isArray(events)) {
      return res.status(400).json({
        success: false,
        error: 'events must be an array'
      });
    }

    const result = await sessionService.recordBatchEvents({
      sessionId,
      deviceId,
      events
    });

    res.status(201).json({
      success: true,
      message: `Processed ${result.insertedCount} events successfully`,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Get detailed session info with event logs
 * GET /api/v1/sessions/:sessionId
 */
const getSession = async (req, res, next) => {
  try {
    const { sessionId } = req.params;
    const session = await sessionService.getSessionWithEvents(sessionId);

    if (!session) {
      return res.status(404).json({
        success: false,
        error: `Session not found with id: ${sessionId}`
      });
    }

    res.status(200).json({
      success: true,
      data: session
    });
  } catch (error) {
    next(error);
  }
};

/**
 * List all sessions with pagination
 * GET /api/v1/sessions
 */
const listSessions = async (req, res, next) => {
  try {
    const { deviceId, state, page, limit } = req.query;
    const parsedPage = parseInt(page || '1', 10);
    const parsedLimit = parseInt(limit || '20', 10);
    const result = await sessionService.listSessions({
      deviceId,
      state,
      page: Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1,
      limit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 20
    });

    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  startSession,
  heartbeat,
  stopSession,
  recordBatchEvents,
  getSession,
  listSessions
};
