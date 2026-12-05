const mongoose = require('mongoose');

const matchingPreferenceSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  deviceId: {
    type: String,
    trim: true
  },
  ageRange: {
    min: { type: Number, default: 18 },
    max: { type: Number, default: 99 }
  },
  heightRange: {
    minInches: { type: Number, default: 48 },
    maxInches: { type: Number, default: 84 }
  },
  habits: {
    smokingDealbreakers: { type: [String], default: () => [] },
    drugsDealbreakers: { type: [String], default: () => [] },
    alcoholDealbreakers: { type: [String], default: () => [] }
  },
  promptKeywords: {
    type: [String],
    default: () => []
  },
  personaStyle: {
    type: String,
    enum: ['AUTO', 'JOLLY', 'ADVENTUROUS', 'WITTY', 'CHILL', 'INTELLECTUAL', 'CUSTOM'],
    default: 'AUTO',
    uppercase: true,
    trim: true
  },
  useKeywordPrefs: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

matchingPreferenceSchema.pre('validate', function () {
  if (!this.userId && !this.deviceId) {
    this.invalidate('userId', 'Either userId or deviceId is required');
  }
});

matchingPreferenceSchema.index({ userId: 1 }, { unique: true, sparse: true });
matchingPreferenceSchema.index({ deviceId: 1 }, { unique: true, sparse: true });

module.exports = mongoose.model('MatchingPreference', matchingPreferenceSchema);
