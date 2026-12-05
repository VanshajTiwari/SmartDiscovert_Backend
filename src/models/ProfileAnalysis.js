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
  rawScore: {
    type: Number
  },
  decision: {
    type: String,
    enum: ['RIGHT', 'LEFT']
  },
  reason: {
    type: String
  },
  reasons: {
    type: [String],
    default: () => []
  },
  suggestedComment: {
    type: String,
    default: null
  },
  detectedPersona: {
    type: String,
    default: null
  },
  personaStyle: {
    type: String,
    default: 'AUTO'
  },
  useKeywordPrefs: {
    type: Boolean,
    default: false
  },
  matchMode: {
    type: String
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
