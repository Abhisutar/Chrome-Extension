/**
 * Agent 6 — Sensitive Topic Detector (local heuristic layer).
 *
 * Runs before any AI call as a fast, free first pass. The AI's own
 * `isSensitive` verdict is merged with this scan in the background service;
 * whichever is more cautious wins. The UI gates suggestions behind an
 * explicit user confirmation when confidence exceeds the configured threshold.
 */

export interface SensitiveScan {
  categories: string[];
  confidence: number; // 0-100
}

const CATEGORY_PATTERNS: Record<string, RegExp[]> = {
  politics: [
    /\b(election|senat(e|or)|congress|parliament|president(ial)?|democrat|republican|liberal|conservative|ballot|legislation|policy\s+debate)\b/i,
    /\b(left[- ]wing|right[- ]wing|far[- ](left|right))\b/i,
  ],
  religion: [/\b(god|allah|jesus|christian(ity)?|islam(ic)?|muslim|hindu(ism)?|buddhis[mt]|atheis[mt]|church|mosque|temple|scripture|quran|bible)\b/i],
  war: [/\b(war|invasion|airstrike|missile|troops|ceasefire|military\s+operation|frontline|artillery)\b/i],
  violence: [/\b(shooting|murder|assault|stabbing|massacre|terroris[mt]|bomb(ing)?|killed?|lynch)\b/i],
  'hate speech': [/\b(racis[mt]|sexis[mt]|bigot(ry)?|slur|xenophob|homophob|transphob)\b/i],
  health: [/\b(vaccine|cancer|diagnos(is|ed)|mental\s+health|suicide|depression|epidemic|pandemic|medication|treatment\s+plan)\b/i],
  finance: [/\b(invest(ment|ing)?\s+advice|stock\s+tips?|guaranteed\s+returns?|crypto\s+(pump|signal)|day\s+trading|financial\s+advice)\b/i],
  legal: [/\b(lawsuit|indicted?|felony|criminal\s+charges?|court\s+ruling|subpoena|litigation|legal\s+advice)\b/i],
};

export function scanSensitiveTopics(text: string): SensitiveScan {
  const categories: string[] = [];
  let hits = 0;

  for (const [category, patterns] of Object.entries(CATEGORY_PATTERNS)) {
    const matched = patterns.filter((p) => p.test(text)).length;
    if (matched > 0) {
      categories.push(category);
      hits += matched;
    }
  }

  if (categories.length === 0) return { categories, confidence: 0 };

  // One keyword match is weak evidence; multiple categories/patterns compound.
  const confidence = Math.min(95, 35 + hits * 15 + (categories.length - 1) * 10);
  return { categories, confidence };
}
