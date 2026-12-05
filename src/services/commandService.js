const mongoose = require('mongoose');
const CommandQueue = require('../models/CommandQueue');
const { sendSocketCommand } = require('../websocket/socketHandler');

const createValidationError = (message) => {
  const err = new Error(message);
  err.statusCode = 400;
  return err;
};

class CommandService {
  /**
   * Queue and push a command to a device
   */
  async queueCommand({ deviceId, command, payload = {} }) {
    if (typeof deviceId !== 'string' || !deviceId.trim()) {
      throw createValidationError('deviceId must be a non-empty string');
    }
    if (typeof command !== 'string' || !command.trim()) {
      throw createValidationError('command must be a non-empty string');
    }

    const validCommands = ['START', 'PAUSE', 'RESUME', 'STOP', 'RESET'];
    const normalizedCommand = command.trim().toUpperCase();
    if (!validCommands.includes(normalizedCommand)) {
      throw createValidationError(`Invalid command: ${command}. Must be one of: ${validCommands.join(', ')}`);
    }

    const cleanDeviceId = deviceId.trim();
    const commandDoc = await CommandQueue.create({
      deviceId: cleanDeviceId,
      command: normalizedCommand,
      payload: payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {},
      status: 'PENDING'
    });

    // Try delivering via real-time WebSocket
    const deliveredViaSocket = sendSocketCommand(
      cleanDeviceId,
      commandDoc.command,
      commandDoc.payload,
      commandDoc._id.toString()
    );

    if (deliveredViaSocket) {
      commandDoc.status = 'SENT';
      await commandDoc.save();
    }

    return {
      command: commandDoc,
      deliveredViaSocket
    };
  }

  /**
   * Retrieve pending commands for HTTP polling fallback
   */
  async getPendingCommands(deviceId) {
    const commands = await CommandQueue.find({
      deviceId,
      status: { $in: ['PENDING', 'SENT'] }
    }).sort({ createdAt: 1 }).limit(10);

    return commands;
  }

  /**
   * Acknowledge execution outcome from device
   */
  async acknowledgeCommand(commandId, status = 'EXECUTED', resultMessage = '') {
    if (!mongoose.isValidObjectId(commandId)) {
      throw createValidationError('Invalid commandId format');
    }

    const validStatuses = ['EXECUTED', 'FAILED'];
    const normalizedStatus = typeof status === 'string' ? status.trim().toUpperCase() : '';
    const finalStatus = validStatuses.includes(normalizedStatus) ? normalizedStatus : 'EXECUTED';

    const command = await CommandQueue.findByIdAndUpdate(
      commandId,
      {
        status: finalStatus,
        resultMessage: typeof resultMessage === 'string' ? resultMessage : '',
        executedAt: new Date()
      },
      { new: true }
    );

    return command;
  }
}

module.exports = new CommandService();
