const mongoose = require('mongoose');

const profileAnalysisSchema = new mongoose.Schema({
  deviceId: {
    type: String,
    required: true
  },
  sessionId: {
    type: String,
    required: true,
    index: true
  },
  hingeProfileId: {
    type: String,
    required: true
  },
  extractedData: {
    type: mongoose.Schema.Types.Mixed,
    default: () => ({})
  },
  score: {
    type: Number
  },
  decision: {
    type: String,
    enum: ['RIGHT', 'LEFT']
  },
  reasons: {
    type: [String],
    default: () => []
  },
  evaluatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

profileAnalysisSchema.index({ deviceId: 1, hingeProfileId: 1 }, { unique: true });

module.exports = mongoose.model('ProfileAnalysis', profileAnalysisSchema);
