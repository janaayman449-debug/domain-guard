const net = require('node:net');
const { domainToASCII, domainToUnicode } = require('node:url');
const config = require('../../config/env');
const AppError = require('../../utils/AppError');
const { INTELLIGENCE_TECHNIQUES } = require('../../utils/constants');

const DOMAIN_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/;

const SUBSTITUTIONS = Object.freeze({
  a: ['4'],
  b: ['8'],
  e: ['3'],
  g: ['9'],
  i: ['1', 'l'],
  l: ['1', 'i'],
  o: ['0'],
  s: ['5', '$'],
  t: ['7'],
  z: ['2'],
});

// Visually similar characters from other scripts. The candidate is stored in
// Unicode for display and converted to Punycode/ASCII for real RDAP and TLS
// lookups.
const HOMOGLYPHS = Object.freeze({
  a: ['\u0430'], // Cyrillic a
  c: ['\u0441'], // Cyrillic es
  e: ['\u0435'], // Cyrillic ie
  i: ['\u0456'], // Cyrillic dotted i
  j: ['\u0458'], // Cyrillic je
  o: ['\u043e'], // Cyrillic o
  p: ['\u0440'], // Cyrillic er
  s: ['\u0455'], // Cyrillic dze
  x: ['\u0445'], // Cyrillic ha
  y: ['\u0443'], // Cyrillic u
  h: ['\u04bb'], // Cyrillic shha
  k: ['\u043a'], // Cyrillic ka
  m: ['\u043c'], // Cyrillic em
  n: ['\u043d'], // Cyrillic en
  r: ['\u0433'], // Cyrillic ge (visually close in many fonts)
  t: ['\u0442'], // Cyrillic te
  u: ['\u03c5'], // Greek upsilon
});

const DEFAULT_TLDS = ['net', 'org', 'co', 'info', 'biz', 'xyz', 'online', 'site', 'top', 'club'];
const DEFAULT_KEYWORDS = [
  'login',
  'secure',
  'account',
  'support',
  'verification',
  'verify',
  'signin',
  'portal',
  'wallet',
  'update',
];

const TECHNIQUE_LABELS = {
  substitution: 'Character substitution',
  omission: 'Character omission',
  addition: 'Character addition',
  transposition: 'Adjacent character transposition',
  homoglyph: 'Homoglyph / mixed-script characters',
  'tld-variation': 'Alternative TLD',
  keyword: 'Suspicious keyword addition',
  hyphenation: 'Hyphenated keyword variation',
};

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

/**
 * Normalize user input to a lower-case ASCII domain. Unicode/IDN input is
 * converted with the WHATWG domain-to-ASCII implementation, so the scan works
 * against the actual Punycode name that RDAP and TLS understand.
 */
function normalizeDomain(value) {
  let raw = String(value || '').trim().toLowerCase();
  if (!raw) {
    throw new AppError(422, 'Enter a domain name to scan', { code: 'INVALID_DOMAIN_NAME' });
  }

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    try {
      raw = new URL(raw).hostname;
    } catch (_error) {
      throw new AppError(422, 'Enter a valid domain name (for example example.com)', {
        code: 'INVALID_DOMAIN_NAME',
      });
    }
  }
  raw = raw.split('/')[0].split('?')[0].split('#')[0].replace(/\.$/, '');

  if (net.isIP(raw)) {
    throw new AppError(422, 'IP addresses are not supported as domains', {
      code: 'INVALID_DOMAIN_NAME',
    });
  }

  const ascii = domainToASCII(raw);
  if (!ascii || !DOMAIN_RE.test(ascii)) {
    throw new AppError(422, 'Enter a valid domain name (for example example.com)', {
      code: 'INVALID_DOMAIN_NAME',
    });
  }

  const tld = ascii.split('.').pop();
  if (/^\d+$/.test(tld)) {
    throw new AppError(422, 'IP addresses are not supported as domains', {
      code: 'INVALID_DOMAIN_NAME',
    });
  }

  return {
    ascii,
    unicode: domainToUnicode(ascii) || ascii,
    input: String(value || '').trim(),
  };
}

function splitDomain(ascii) {
  const labels = ascii.split('.');
  const tld = labels[labels.length - 1];
  const baseLabel = labels[labels.length - 2] || '';
  const prefix = labels.slice(0, -2).join('.');
  return { labels, tld, baseLabel, prefix };
}

function joinDomain(prefix, baseLabel, tld) {
  return [prefix, baseLabel, tld].filter(Boolean).join('.');
}

function isValidAscii(ascii) {
  return Boolean(ascii) && DOMAIN_RE.test(ascii) && ascii.length <= 253;
}

function levenshtein(a, b) {
  const left = [...String(a)];
  const right = [...String(b)];
  if (!left.length) return right.length;
  if (!right.length) return left.length;
  let previous = Array.from({ length: right.length + 1 }, (_v, i) => i);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[right.length];
}

function similarityPercent(originalBase, candidateBase) {
  const left = [...String(originalBase || '')];
  const right = [...String(candidateBase || '')];
  const max = Math.max(left.length, right.length);
  if (!max) return 0;
  return Math.max(0, Math.min(100, Math.round((1 - levenshtein(left.join(''), right.join('')) / max) * 100)));
}

function similarityBand(score) {
  if (score >= 85) return 'High';
  if (score >= 65) return 'Medium';
  return 'Low';
}

function reasonFor(technique, detail) {
  const label = TECHNIQUE_LABELS[technique] || technique;
  return detail ? `${label}: ${detail}` : label;
}

function buildCandidate(original, baseLabel, tld, prefix, technique, detail, techniques = [technique]) {
  const unicodeDomain = joinDomain(prefix, baseLabel, tld);
  const ascii = domainToASCII(unicodeDomain);
  if (!isValidAscii(ascii) || ascii === original.ascii) return null;
  const originalBaseUnicode = original.baseLabelUnicode || original.baseLabel || baseLabel;
  const candidateBaseUnicode = domainToUnicode(baseLabel) || baseLabel;
  const score = similarityPercent(originalBaseUnicode, candidateBaseUnicode);
  return {
    domain: ascii,
    unicodeDomain: domainToUnicode(ascii) || unicodeDomain,
    similarityScore: score,
    similarityBand: similarityBand(score),
    detectionReasons: [reasonFor(technique, detail)],
    techniques: unique(techniques.filter((value) => INTELLIGENCE_TECHNIQUES.includes(value))),
  };
}

/**
 * Generate a bounded, de-duplicated candidate set. Every candidate carries its
 * detection technique and a human-readable reason; the score is similarity,
 * not a maliciousness verdict.
 */
function generateCandidates(domainValue, options = {}) {
  const original = normalizeDomain(domainValue);
  const { baseLabel, tld, prefix } = splitDomain(original.ascii);
  original.baseLabel = baseLabel;
  original.baseLabelUnicode = domainToUnicode(baseLabel) || baseLabel;
  original.tld = tld;
  original.prefix = prefix;
  const maxCandidates = Math.min(
    Math.max(Number(options.maxCandidates) || config.intelligence.maxCandidates, 1),
    config.intelligence.hardCandidateLimit,
  );
  const tlds = unique(
    (Array.isArray(options.tlds) ? options.tlds : config.intelligence.tlds || DEFAULT_TLDS)
      .map((value) => String(value).toLowerCase().replace(/^\./, ''))
      .filter((value) => /^[a-z0-9-]{2,63}$/.test(value) && value !== tld),
  );
  const keywords = unique(
    (Array.isArray(options.keywords) ? options.keywords : config.intelligence.keywords || DEFAULT_KEYWORDS)
      .map((value) => String(value).toLowerCase())
      .filter((value) => /^[a-z0-9-]{2,30}$/.test(value)),
  );

  const candidates = new Map();
  const add = (candidate) => {
    if (!candidate) return;
    const key = candidate.domain;
    if (!candidates.has(key)) candidates.set(key, candidate);
  };

  // Character substitutions, applied to every occurrence of a mapped letter
  // where that produces a realistic typo such as google -> g00gle.
  for (const [letter, replacements] of Object.entries(SUBSTITUTIONS)) {
    if (!baseLabel.includes(letter)) continue;
    for (const replacement of replacements) {
      add(
        buildCandidate(
          original,
          baseLabel.split(letter).join(replacement),
          tld,
          prefix,
          'substitution',
          `${letter} -> ${replacement}`,
        ),
      );
    }
  }

  // Omission of one character.
  for (let index = 0; index < baseLabel.length; index += 1) {
    if (baseLabel.length <= 2) break;
    const value = baseLabel.slice(0, index) + baseLabel.slice(index + 1);
    add(buildCandidate(original, value, tld, prefix, 'omission', `removed "${baseLabel[index]}"`));
  }

  // Addition by duplicating one character.
  for (let index = 0; index < baseLabel.length; index += 1) {
    const value = baseLabel.slice(0, index + 1) + baseLabel[index] + baseLabel.slice(index + 1);
    add(buildCandidate(original, value, tld, prefix, 'addition', `duplicated "${baseLabel[index]}"`));
  }

  // Adjacent transposition.
  for (let index = 0; index < baseLabel.length - 1; index += 1) {
    if (baseLabel[index] === baseLabel[index + 1]) continue;
    const value =
      baseLabel.slice(0, index) +
      baseLabel[index + 1] +
      baseLabel[index] +
      baseLabel.slice(index + 2);
    add(
      buildCandidate(
        original,
        value,
        tld,
        prefix,
        'transposition',
        `swapped "${baseLabel[index]}${baseLabel[index + 1]}"`,
      ),
    );
  }

  // Homoglyphs, replacing every occurrence of a character with its lookalike.
  for (const [letter, replacements] of Object.entries(HOMOGLYPHS)) {
    if (!baseLabel.includes(letter)) continue;
    for (const replacement of replacements) {
      add(
        buildCandidate(
          original,
          baseLabel.split(letter).join(replacement),
          tld,
          prefix,
          'homoglyph',
          `${letter} -> ${replacement}`,
        ),
      );
    }
  }

  // Alternative TLDs.
  for (const alternative of tlds) {
    add(
      buildCandidate(
        original,
        baseLabel,
        alternative,
        prefix,
        'tld-variation',
        `.${tld} -> .${alternative}`,
        ['tld-variation'],
      ),
    );
  }

  // Keyword and hyphenation variations around the registrable label.
  for (const keyword of keywords) {
    add(
      buildCandidate(
        original,
        `${baseLabel}-${keyword}`,
        tld,
        prefix,
        'keyword',
        `added "${keyword}"`,
        ['keyword', 'hyphenation'],
      ),
    );
    add(
      buildCandidate(
        original,
        `${keyword}-${baseLabel}`,
        tld,
        prefix,
        'keyword',
        `added "${keyword}"`,
        ['keyword', 'hyphenation'],
      ),
    );
    add(
      buildCandidate(
        original,
        `${baseLabel}${keyword}`,
        tld,
        prefix,
        'keyword',
        `added "${keyword}"`,
        ['keyword'],
      ),
    );
  }

  // Keep the result set diverse. Without this cap, alternative TLDs (which
  // have an identical registrable label) would crowd out typo and homoglyph
  // candidates that are more useful to a human reviewer.
  const perTechniqueLimit = {
    homoglyph: 8,
    substitution: 8,
    keyword: 8,
    transposition: 6,
    omission: 6,
    addition: 6,
    'tld-variation': 5,
  };
  const grouped = new Map();
  for (const candidate of candidates.values()) {
    const key = candidate.techniques[0] || 'other';
    const bucket = grouped.get(key) || [];
    const limit = perTechniqueLimit[key] || 6;
    if (bucket.length < limit) bucket.push(candidate);
    grouped.set(key, bucket);
  }

  const techniqueBonus = {
    homoglyph: 20,
    substitution: 16,
    keyword: 10,
    transposition: 8,
    omission: 6,
    addition: 5,
    'tld-variation': -20,
  };
  const ordered = [...grouped.values()]
    .flat()
    .sort((a, b) => {
      const weight = (value) =>
        value.similarityScore + (techniqueBonus[value.techniques[0]] || 0);
      return weight(b) - weight(a) || b.similarityScore - a.similarityScore;
    })
    .slice(0, maxCandidates);

  return { original, candidates: ordered };
}

module.exports = {
  normalizeDomain,
  splitDomain,
  similarityPercent,
  similarityBand,
  levenshtein,
  generateCandidates,
  TECHNIQUE_LABELS,
  SUBSTITUTIONS,
  HOMOGLYPHS,
};
