export const TRIP_TYPE_PALETTE: string[] = [
  '#31037F', // Brand Purple
  '#2E7CF6', // Ocean Blue
  '#22A06B', // Emerald Green
  '#7C3AED', // Vivid Violet
  '#0891B2', // Cyan Teal
  '#0D9488', // Deep Teal
  '#4F46E5', // Indigo
  '#D97706', // Amber
  '#BE185D', // Berry Rose
  '#475569', // Cool Slate
  '#15803D', // Forest Green
  '#1D4ED8', // Royal Blue
];

const KNOWN_TYPE_DEFAULTS: Record<string, string> = {
  'مزارات المدينة': '#31037F',
  'مزارات مكة': '#2E7CF6',
  'مغادرات سوريا': '#22A06B',
  'استقبال': '#0891B2',
  'مغادرة': '#7C3AED',
  'نقل ترددي': '#4F46E5',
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
