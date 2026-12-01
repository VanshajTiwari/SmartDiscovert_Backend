const DEFAULT_AGE_RANGE = { min: 18, max: 99 };
const DEFAULT_HEIGHT_RANGE = { minInches: 48, maxInches: 84 };

const parseHeightToInches = (height) => {
  if (typeof height === 'number') {
    return Number.isFinite(height) && height > 0 ? height : null;
  }

  if (typeof height !== 'string' || !height.trim()) {
    return null;
  }

  const value = height.trim();
  const centimeters = value.match(/^(\d+(?:\.\d+)?)\s*cm$/i);
  if (centimeters) {
    const inches = Number(centimeters[1]) / 2.54;
    return Number.isFinite(inches) && inches > 0 ? Number(inches.toFixed(2)) : null;
  }

  const meters = value.match(/^(\d+(?:\.\d+)?)\s*m$/i);
  if (meters) {
    const inches = Number(meters[1]) * 100 / 2.54;
    return Number.isFinite(inches) && inches > 0 ? Number(inches.toFixed(2)) : null;
  }

  const feetAndInches = value.match(/^(\d+)\s*(?:'|ft|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?)?$/i);
  if (feetAndInches) {
    const inches = Number(feetAndInches[1]) * 12 + Number(feetAndInches[2] || 0);
    return Number.isFinite(inches) && inches > 0 ? inches : null;
  }

  const inches = value.match(/^(\d+(?:\.\d+)?)\s*(?:"|in|inch|inches)?$/i);
  if (inches) {
    const totalInches = Number(inches[1]);
    return Number.isFinite(totalInches) && totalInches > 0 ? totalInches : null;
  }

  return null;
};

const normalizeStrings = (values) => {
  const list = Array.isArray(values) ? values : [values];
  return list
    .filter(value => typeof value === 'string')
    .map(value => value.trim().toLowerCase())
    .filter(Boolean);
};

const getPromptText = (prompts) => {
  if (typeof prompts === 'string') {
    return prompts.toLowerCase();
  }

  if (!Array.isArray(prompts)) {
    return '';
  }

  return prompts.map(prompt => {
    if (typeof prompt === 'string') {
      return prompt;
    }

    if (prompt && typeof prompt === 'object') {
      return [prompt.question, prompt.answer, prompt.text]
        .filter(value => typeof value === 'string')
        .join(' ');
    }

    return '';
  }).join(' ').toLowerCase();
};

class EvaluationService {
  evaluateProfile(extractedData, preferences, semanticPromptMatches) {
    const profile = extractedData || {};
    const matchingPreferences = preferences || {};
    let score = 0;
    const reasons = [];

    const ageValue = profile.age;
    if (ageValue !== undefined && ageValue !== null && ageValue !== '') {
      const age = Number(ageValue);
      const range = matchingPreferences.ageRange || DEFAULT_AGE_RANGE;
      const minAge = Number(range.min ?? DEFAULT_AGE_RANGE.min);
      const maxAge = Number(range.max ?? DEFAULT_AGE_RANGE.max);

      if (age >= minAge && age <= maxAge) {
        score += 20;
        reasons.push(`Age ${age} is within the preferred range (${minAge}-${maxAge}): +20.`);
      } else {
        score -= 50;
        reasons.push(`Age ${age} is outside the preferred range (${minAge}-${maxAge}): -50.`);
      }
    } else {
      reasons.push('Age was not provided; no age points were added.');
    }

    const heightValue = profile.height;
    if (heightValue !== undefined && heightValue !== null && heightValue !== '') {
      const heightInches = parseHeightToInches(heightValue);
      const range = matchingPreferences.heightRange || DEFAULT_HEIGHT_RANGE;
      const minHeight = Number(range.minInches ?? DEFAULT_HEIGHT_RANGE.minInches);
      const maxHeight = Number(range.maxInches ?? DEFAULT_HEIGHT_RANGE.maxInches);

      if (heightInches !== null && heightInches >= minHeight && heightInches <= maxHeight) {
        score += 15;
        reasons.push(`Height ${heightInches} inches is within the preferred range (${minHeight}-${maxHeight}): +15.`);
      } else if (heightInches !== null) {
        score -= 50;
        reasons.push(`Height ${heightInches} inches is outside the preferred range (${minHeight}-${maxHeight}): -50.`);
      } else {
        reasons.push('Height could not be parsed; no height points were added.');
      }
    } else {
      reasons.push('Height was not provided; no height points were added.');
    }

    const profileHabits = profile.habits || {};
    const preferredHabits = matchingPreferences.habits || {};
    const habitCategories = [
      { key: 'smoking', label: 'Smoking', dealbreakers: preferredHabits.smokingDealbreakers },
      { key: 'drugs', label: 'Drugs', dealbreakers: preferredHabits.drugsDealbreakers },
      { key: 'alcohol', label: 'Alcohol', dealbreakers: preferredHabits.alcoholDealbreakers }
    ];

    for (const category of habitCategories) {
      const profileValues = normalizeStrings(
        profileHabits[category.key] ?? profile[category.key]
      );
      if (profileValues.length === 0) {
        continue;
      }

      const dealbreakers = normalizeStrings(category.dealbreakers);
      const matchedDealbreaker = profileValues.find(value => dealbreakers.includes(value));

      if (matchedDealbreaker) {
        score -= 100;
        reasons.push(`${category.label} value "${matchedDealbreaker}" matches a dealbreaker: -100.`);
      } else {
        score += 10;
        reasons.push(`${category.label} is acceptable based on the configured dealbreakers: +10.`);
      }
    }

    const prompts = profile.prompts ?? profile.promptAnswers ?? [];
    const promptText = getPromptText(prompts);
    const keywords = [...new Set(normalizeStrings(matchingPreferences.promptKeywords))];
    const matchedKeywords = semanticPromptMatches === undefined
      ? keywords.filter(keyword => promptText.includes(keyword)).slice(0, 3)
      : [...new Set(normalizeStrings(semanticPromptMatches)
        .map(match => keywords.find(keyword => keyword === match))
        .filter(Boolean))].slice(0, 3);

    score += matchedKeywords.length * 5;
    if (matchedKeywords.length > 0) {
      reasons.push(`Prompt keywords matched (${matchedKeywords.join(', ')}): +${matchedKeywords.length * 5}.`);
    } else {
      reasons.push('No configured prompt keywords matched: +0.');
    }

    return {
      score,
      decision: score >= 60 ? 'RIGHT' : 'LEFT',
      reasons
    };
  }
}

const evaluationService = new EvaluationService();
evaluationService.parseHeightToInches = parseHeightToInches;

module.exports = evaluationService;
