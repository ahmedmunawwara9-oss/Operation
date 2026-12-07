import { THEME_TOKENS } from '../config/themeTokens';

export const TRIP_TYPE_PALETTE: string[] = [
  THEME_TOKENS.categories['مزارات مكة'],
  THEME_TOKENS.categories['مزارات المدينة'],
  THEME_TOKENS.categories['مغادرة مطار'],
  THEME_TOKENS.categories['استقبال مطار'],
  THEME_TOKENS.categories['تنقل بين المدينتين'],
  THEME_TOKENS.categories['التنعيم'],
  THEME_TOKENS.categories['الجعرانة'],
  THEME_TOKENS.categories['الحديبية'],
  THEME_TOKENS.categories['بدر'],
  THEME_TOKENS.categories['سوريا'],
  THEME_TOKENS.categories['الطائف'],
  THEME_TOKENS.categories['قطار'],
];

const KNOWN_TYPE_DEFAULTS: Record<string, string> = {
  'مزارات المدينة': THEME_TOKENS.categories['مزارات المدينة'],
  'مزارات مكة': THEME_TOKENS.categories['مزارات مكة'],
  'مغادرات سوريا': THEME_TOKENS.categories['سوريا'],
  'استقبال': THEME_TOKENS.categories['استقبال مطار'],
  'مغادرة': THEME_TOKENS.categories['مغادرة مطار'],
  'نقل ترددي': THEME_TOKENS.categories['تنقل بين المدينتين'],
};

export const UNSPECIFIED_TRIP_TYPE = 'غير مصنف';

export function normalizeTripType(rawType?: string): string {
  const cleaned = (rawType || '').trim();
  return cleaned || UNSPECIFIED_TRIP_TYPE;
}

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function getTripTypeColor(
  tripType: string,
  customColors?: Record<string, string>,
  indexHint?: number
): string {
  const normalized = normalizeTripType(tripType);
  if (customColors && customColors[normalized]) {
    return customColors[normalized];
  }
  if (KNOWN_TYPE_DEFAULTS[normalized]) {
    return KNOWN_TYPE_DEFAULTS[normalized];
  }
  const idx =
    typeof indexHint === 'number'
      ? indexHint % TRIP_TYPE_PALETTE.length
      : hashString(normalized) % TRIP_TYPE_PALETTE.length;
  return TRIP_TYPE_PALETTE[idx];
}

export function buildTripTypeColorMap(
  tripTypes: string[],
  customColors?: Record<string, string>
): Record<string, string> {
  const result: Record<string, string> = {};
  const used = new Set<string>();

  tripTypes.forEach((rawType, idx) => {
    const type = normalizeTripType(rawType);
    if (customColors && customColors[type]) {
      result[type] = customColors[type];
      used.add(customColors[type].toLowerCase());
      return;
    }
    if (KNOWN_TYPE_DEFAULTS[type] && !used.has(KNOWN_TYPE_DEFAULTS[type].toLowerCase())) {
      result[type] = KNOWN_TYPE_DEFAULTS[type];
      used.add(KNOWN_TYPE_DEFAULTS[type].toLowerCase());
      return;
    }
    const candidate = getTripTypeColor(type, undefined, idx);
    if (!used.has(candidate.toLowerCase())) {
      result[type] = candidate;
      used.add(candidate.toLowerCase());
      return;
    }
    const unused = TRIP_TYPE_PALETTE.find((c) => !used.has(c.toLowerCase()));
    const chosen = unused || candidate;
    result[type] = chosen;
    used.add(chosen.toLowerCase());
  });

  return result;
}
