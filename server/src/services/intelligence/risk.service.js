const { INTELLIGENCE_RISK_LEVELS } = require('../../utils/constants');

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function hasAny(techniques, values) {
  return values.some((value) => techniques.includes(value));
}

/**
 * Transparent, evidence-oriented risk assessment. Similarity is never treated
 * as proof of malicious intent, and registration/TLS alone cannot produce a
 * High result. Unknown evidence stays Unknown rather than being overstated.
 */
function assessRisk(candidate = {}, original = {}) {
  const techniques = Array.isArray(candidate.techniques) ? candidate.techniques : [];
  const similarity = Number(candidate.similarityScore) || 0;
  const registrationStatus = candidate.registrationStatus || 'Unknown';
  const tlsStatus = candidate.tls?.status || 'Unknown';
  const reasons = [];
  const evidence = [];
  let score = Math.round(similarity * 0.45);

  const homoglyph = hasAny(techniques, ['homoglyph']);
  const substitution = hasAny(techniques, ['substitution']);
  const transposition = hasAny(techniques, ['transposition']);
  const omission = hasAny(techniques, ['omission']);
  const addition = hasAny(techniques, ['addition']);
  const keyword = hasAny(techniques, ['keyword']);
  const tldVariation = hasAny(techniques, ['tld-variation']);
  const highSimilarity = similarity >= 85;
  const mediumSimilarity = similarity >= 65;

  if (highSimilarity) {
    score += 12;
    reasons.push('High name similarity to the original domain');
    evidence.push(`Similarity score ${similarity}/100.`);
  } else if (mediumSimilarity) {
    score += 5;
    reasons.push('Moderate name similarity to the original domain');
    evidence.push(`Similarity score ${similarity}/100.`);
  }

  if (homoglyph) {
    score += 18;
    reasons.push('Uses mixed-script homoglyph characters');
    evidence.push('One or more characters were replaced with visually similar characters from another script.');
  }
  if (substitution) {
    score += 12;
    reasons.push('Uses a character substitution');
    evidence.push('A letter was replaced with a lookalike digit or character.');
  }
  if (transposition) {
    score += 9;
    reasons.push('Uses adjacent character transposition');
    evidence.push('Two adjacent characters are swapped.');
  }
  if (omission) {
    score += 7;
    reasons.push('Omits a character from the original name');
    evidence.push('One character was removed from the registrable label.');
  }
  if (addition) {
    score += 6;
    reasons.push('Adds a character to the original name');
    evidence.push('One character was duplicated in the registrable label.');
  }
  if (keyword) {
    score += 12;
    reasons.push('Adds a suspicious keyword such as login, secure, or verification');
    evidence.push('The name includes a keyword commonly used in phishing or impersonation campaigns.');
  }
  if (tldVariation) {
    score += 3;
    reasons.push('Uses an alternative TLD');
    evidence.push('The registrable label matches the original but the TLD differs.');
  }

  if (registrationStatus === 'Registered') {
    score += 10;
    reasons.push('The candidate domain is registered');
    evidence.push('RDAP confirms the candidate is registered. Registration alone is not proof of malicious activity.');
  } else if (registrationStatus === 'Unregistered') {
    reasons.push('The candidate domain is not registered');
    evidence.push('RDAP returned a definitive not-found response.');
  } else if (registrationStatus === 'Rate Limited') {
    reasons.push('Registration status could not be verified because RDAP was rate-limited');
    evidence.push('A rate limit is not proof that the domain is unregistered.');
  } else if (registrationStatus === 'Unsupported TLD') {
    reasons.push('RDAP is not available for the candidate TLD');
    evidence.push('Registration status is unknown for this TLD.');
  } else if (registrationStatus === 'Lookup Failed' || registrationStatus === 'Unknown') {
    reasons.push('Registration status could not be verified');
    evidence.push('A lookup failure is not proof that the domain is unregistered.');
  }

  if (tlsStatus === 'Valid') {
    score += 2;
    evidence.push('A valid TLS certificate was observed. This does not establish legitimacy or safety.');
  } else if (tlsStatus === 'Expiring Soon') {
    score += 2;
    evidence.push('The TLS certificate is nearing expiry.');
  } else if (['Expired', 'Invalid'].includes(tlsStatus)) {
    score += 3;
    evidence.push(`TLS certificate status is ${tlsStatus}. This is a technical signal, not proof of malicious intent.`);
  } else if (tlsStatus === 'Unreachable') {
    evidence.push('TLS could not be checked.');
  }

  score = Math.max(0, Math.min(100, Math.round(score)));

  const registered = registrationStatus === 'Registered';
  const strongTechnique = homoglyph || substitution || keyword;
  const techniqueCount = techniques.length;
  // High risk needs a registered domain plus a strong impersonation signal.
  // A single typo or an alternative TLD is not enough on its own.
  const suspiciousCombination =
    registered &&
    (homoglyph ||
      (highSimilarity && keyword) ||
      (techniqueCount >= 2 && mediumSimilarity && (substitution || transposition || keyword)));
  const insufficientEvidence =
    !registered &&
    similarity < 55 &&
    !strongTechnique &&
    !mediumSimilarity &&
    registrationStatus !== 'Unregistered';

  let level;
  if (insufficientEvidence) {
    level = 'Unknown';
  } else if (suspiciousCombination) {
    level = 'High';
  } else if (registered && (highSimilarity || strongTechnique || transposition)) {
    level = 'Medium';
  } else if (score >= 55) {
    level = 'Medium';
  } else if (score >= 30) {
    level = 'Low';
  } else {
    level = 'Unknown';
  }

  if (!INTELLIGENCE_RISK_LEVELS.includes(level)) level = 'Unknown';

  let classification;
  if (level === 'High') classification = 'Suspicious';
  else if (registered) classification = 'Registered';
  else if (registrationStatus === 'Unregistered') classification = 'Unregistered';
  else if (level === 'Unknown') classification = 'Unknown';
  else if (level === 'Low') classification = 'No Evidence of Malicious Activity';
  else classification = 'Potential Lookalike';

  if (!reasons.length) {
    reasons.push('Limited evidence was available for this candidate');
  }
  if (!evidence.length) {
    evidence.push('No additional evidence was available.');
  }

  return {
    level,
    score,
    reasons: unique(reasons).slice(0, 12),
    evidence: unique(evidence).slice(0, 12),
    classification,
  };
}

module.exports = { assessRisk };
