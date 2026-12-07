import { CategoryConfig, ClassificationRule, RouteMetaState, RouteSegment } from '../types';
import { STATISTICS_CONFIG } from '../config/statisticsConfig';
import { THEME_TOKENS } from '../config/themeTokens';

const LEGACY_UMRAH_CATEGORY = 'مواقيت وعمرة';

const BRAND_CATEGORY_COLORS: Record<string, string> = {
  'مزارات مكة': THEME_TOKENS.categories['مزارات مكة'],
  'مزارات المدينة': THEME_TOKENS.categories['مزارات المدينة'],
  'مغادرة مطار': THEME_TOKENS.categories['مغادرة مطار'],
  'استقبال مطار': THEME_TOKENS.categories['استقبال مطار'],
  'تنقل بين المدينتين': THEME_TOKENS.categories['تنقل بين المدينتين'],
  'التنعيم': THEME_TOKENS.categories['التنعيم'],
  'الجعرانة': THEME_TOKENS.categories['الجعرانة'],
  'الحديبية': THEME_TOKENS.categories['الحديبية'],
  'بدر': THEME_TOKENS.categories['بدر'],
  'الطائف': THEME_TOKENS.categories['الطائف'],
  'قطار': THEME_TOKENS.categories['قطار'],
  'سوريا (مغادرة)': THEME_TOKENS.categories['سوريا (مغادرة)'],
  'سوريا (قدوم)': THEME_TOKENS.categories['سوريا (قدوم)'],
  'سوريا': THEME_TOKENS.categories['سوريا'],
  'أخرى': THEME_TOKENS.categories['أخرى'],
};

const LEGACY_DEFAULT_HEXES = new Set([
  '#31037F',
  '#2E7CF6',
  '#0891B2',
  '#0D9488',
  '#7C3AED',
  '#4F46E5',
  '#D97706',
  '#DC2626',
  '#65A30D',
  '#22A06B',
  '#15803D',
  '#BE185D',
  '#0284C7',
  '#6366F1',
  '#64748B',
]);

const SPLIT_UMRAH_CATEGORIES: CategoryConfig[] = [
  { name: 'التنعيم', color: THEME_TOKENS.categories['التنعيم'] },
  { name: 'الجعرانة', color: THEME_TOKENS.categories['الجعرانة'] },
  { name: 'الحديبية', color: THEME_TOKENS.categories['الحديبية'] },
];

const SPLIT_UMRAH_RULES: ClassificationRule[] = [
  { id: 'r-taneem-1', keyword: 'التنعيم', matchPosition: 'contains', category: 'التنعيم', priority: 100 },
  { id: 'r-jiranah-1', keyword: 'الجعرانة', matchPosition: 'contains', category: 'الجعرانة', priority: 110 },
  { id: 'r-jiranah-2', keyword: 'جعرانة', matchPosition: 'contains', category: 'الجعرانة', priority: 115 },
  { id: 'r-hudaybiyah-1', keyword: 'الحديبية', matchPosition: 'contains', category: 'الحديبية', priority: 120 },
  { id: 'r-hudaybiyah-2', keyword: 'حديبية', matchPosition: 'contains', category: 'الحديبية', priority: 125 },
  { id: 'r-hudaybiyah-3', keyword: 'حدييبة', matchPosition: 'contains', category: 'الحديبية', priority: 130 },
  { id: 'r-hudaybiyah-4', keyword: 'حديبة', matchPosition: 'contains', category: 'الحديبية', priority: 135 },
];

export const DEFAULT_CATEGORIES: CategoryConfig[] = [
  { name: 'مزارات مكة', color: THEME_TOKENS.categories['مزارات مكة'] },
  { name: 'مزارات المدينة', color: THEME_TOKENS.categories['مزارات المدينة'] },
  { name: 'مغادرة مطار', color: THEME_TOKENS.categories['مغادرة مطار'] },
  { name: 'استقبال مطار', color: THEME_TOKENS.categories['استقبال مطار'] },
  { name: 'تنقل بين المدينتين', color: THEME_TOKENS.categories['تنقل بين المدينتين'] },
  { name: 'التنعيم', color: THEME_TOKENS.categories['التنعيم'] },
  { name: 'الجعرانة', color: THEME_TOKENS.categories['الجعرانة'] },
  { name: 'الحديبية', color: THEME_TOKENS.categories['الحديبية'] },
  { name: 'بدر', color: THEME_TOKENS.categories['بدر'] },
  { name: 'الطائف', color: THEME_TOKENS.categories['الطائف'] },
  { name: 'قطار', color: THEME_TOKENS.categories['قطار'] },
  { name: 'سوريا (مغادرة)', color: THEME_TOKENS.categories['سوريا (مغادرة)'] },
  { name: 'سوريا (قدوم)', color: THEME_TOKENS.categories['سوريا (قدوم)'] },
  { name: 'أخرى', color: THEME_TOKENS.categories['أخرى'] },
];

export const DEFAULT_CLASSIFICATION_RULES: ClassificationRule[] = [
  { id: 'r-makkah-mazarat-1', keyword: 'مكة - مزارات', matchPosition: 'startsWith', category: 'مزارات مكة', priority: 10 },
  { id: 'r-makkah-mazarat-2', keyword: 'عرفة', matchPosition: 'contains', category: 'مزارات مكة', priority: 20 },
  { id: 'r-madinah-mazarat-1', keyword: 'المدينة - مزارات', matchPosition: 'startsWith', category: 'مزارات المدينة', priority: 30 },
  { id: 'r-madinah-mazarat-2', keyword: 'مزارات بدر', matchPosition: 'contains', category: 'مزارات المدينة', priority: 40 },
  { id: 'r-madinah-mazarat-3', keyword: 'قباء', matchPosition: 'contains', category: 'مزارات المدينة', priority: 50 },
  { id: 'r-airport-arr', keyword: 'مطار', matchPosition: 'startsWith', category: 'استقبال مطار', priority: 60 },
  { id: 'r-airport-dep', keyword: 'مطار', matchPosition: 'endsWith', category: 'مغادرة مطار', priority: 70 },
  { id: 'r-intercity-1', keyword: 'مكة - المدينة', matchPosition: 'contains', category: 'تنقل بين المدينتين', priority: 80 },
  { id: 'r-intercity-2', keyword: 'المدينة - مكة', matchPosition: 'contains', category: 'تنقل بين المدينتين', priority: 90 },
  ...SPLIT_UMRAH_RULES,
  { id: 'r-badr', keyword: 'بدر', matchPosition: 'contains', category: 'بدر', priority: 160 },
  { id: 'r-taif-1', keyword: 'الطائف', matchPosition: 'contains', category: 'الطائف', priority: 170 },
  { id: 'r-taif-2', keyword: 'طائف', matchPosition: 'contains', category: 'الطائف', priority: 175 },
  { id: 'r-train', keyword: 'قطار', matchPosition: 'contains', category: 'قطار', priority: 180 },
  { id: 'r-syria-arr', keyword: 'سوريا', matchPosition: 'startsWith', category: 'سوريا (قدوم)', priority: 190 },
  { id: 'r-syria-dep', keyword: 'سوريا', matchPosition: 'endsWith', category: 'سوريا (مغادرة)', priority: 200 },
];

/**
 * Normalizes a routeCode (e.g. "ROUTE/2026/12/01577") into a valid Firestore document ID
 * strictly matching ^[a-zA-Z0-9_-]+$ while remaining deterministic across sessions/users.
 */
export function normalizeRouteSegmentId(routeCode: string): string {
  const trimmed = (routeCode || '').trim();
  const asciiSanitized = trimmed.replace(/[^a-zA-Z0-9_-]+/g, '__').replace(/^_+|_+$/g, '');
  if (asciiSanitized && /^[a-zA-Z0-9_-]{1,120}$/.test(asciiSanitized)) {
    return asciiSanitized;
  }
  // Fallback hash for non-ASCII or unusually long identifiers
  let hash = 2166136261;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36);
  const safePrefix = (asciiSanitized || 'ROUTE').slice(0, 80);
  return `${safePrefix}_${suffix}`;
}

/**
 * Strips leading prefix codes before "#" (e.g. "NY046 # ", "W002 # ", "617 # "),
 * collapses repeated whitespace, and trims edges.
 */
export function cleanSegmentTitle(rawTitle: string): string {
  if (!rawTitle) return '';
  let text = String(rawTitle);
  // Remove prefix codes before '#'
  text = text.replace(/^\s*[^#\r\n]*#\s*/, '');
  // Collapse whitespace & trim edges
  return text.replace(/\s+/g, ' ').trim();
}

function normalizeForMatch(input: string): string {
  return (input || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/\s*[-–—]\s*/g, ' - ')
    .replace(/\s+/g, ' ')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .trim()
    .toLowerCase();
}

function matchesRule(normalizedTitle: string, rule: ClassificationRule): boolean {
  const kw = normalizeForMatch(rule.keyword);
  if (!kw || !normalizedTitle) return false;

  if (rule.matchPosition === 'startsWith') {
    return normalizedTitle.startsWith(kw);
  }
  if (rule.matchPosition === 'endsWith') {
    if (normalizedTitle.endsWith(kw)) return true;
    // Handle destination segment formats like "مكة - مطار جدة" where the destination side after "-" starts with or ends with keyword
    const dashParts = normalizedTitle.split(/\s*[-–—←]\s*/).filter(Boolean);
    if (dashParts.length >= 2) {
      const destinationSide = dashParts.slice(1).join(' - ').trim();
      if (destinationSide.startsWith(kw) || destinationSide.endsWith(kw)) {
        return true;
      }
    }
    return false;
  }
  return normalizedTitle.includes(kw);
}

/**
 * Classifies a cleaned title against priority-sorted keyword rules.
 */
export function classifySegmentTitle(
  cleanedTitle: string,
  rules: ClassificationRule[] = DEFAULT_CLASSIFICATION_RULES
): string {
  const normalizedTitle = normalizeForMatch(cleanedTitle);
  if (!normalizedTitle) return STATISTICS_CONFIG.OTHER_CATEGORY;

  const sortedRules = [...rules].sort((a, b) => a.priority - b.priority);
  for (const rule of sortedRules) {
    if (matchesRule(normalizedTitle, rule)) {
      return rule.category;
    }
  }
  return STATISTICS_CONFIG.OTHER_CATEGORY;
}

/**
 * Automatically migrates legacy RouteMetaState ("مواقيت وعمرة" + r-miqat-* rules)
 * to the three independent categories (التنعيم, الجعرانة, الحديبية) while preserving
 * all custom categories, custom rules (including future assignments of حزرة/الميقات), and logs.
 */
export function migrateRouteMetaToSplitUmrah(meta: RouteMetaState): {
  meta: RouteMetaState;
  migrated: boolean;
} {
  const hasLegacyCategory = meta.categories.some((c) => c.name === LEGACY_UMRAH_CATEGORY);
  const hasLegacyRules = meta.classificationRules.some(
    (r) => r.category === LEGACY_UMRAH_CATEGORY || r.id.startsWith('r-miqat-')
  );
  const hasAnySplitCategory = SPLIT_UMRAH_CATEGORIES.some((sc) =>
    meta.categories.some((c) => c.name === sc.name)
  );

  const hasAnyLegacyDefaultColor = meta.categories.some((c) => {
    const targetColor = BRAND_CATEGORY_COLORS[c.name];
    return Boolean(targetColor && LEGACY_DEFAULT_HEXES.has(c.color.toUpperCase()) && c.color.toUpperCase() !== targetColor.toUpperCase());
  });

  if (!hasLegacyCategory && !hasLegacyRules && hasAnySplitCategory && !hasAnyLegacyDefaultColor) {
    return { meta, migrated: false };
  }

  // 1. Update categories: remove legacy "مواقيت وعمرة", ensure the 3 split categories exist,
  //    and upgrade any legacy default palette hexes to the logo-derived palette (preserving user-customized colors).
  const nextCategories: CategoryConfig[] = [];
  let insertedSplit = false;
  for (const cat of meta.categories) {
    if (cat.name === LEGACY_UMRAH_CATEGORY) {
      if (!insertedSplit) {
        for (const sc of SPLIT_UMRAH_CATEGORIES) {
          if (!meta.categories.some((existing) => existing.name === sc.name)) {
            nextCategories.push({ ...sc });
          }
        }
        insertedSplit = true;
      }
      continue;
    }
    const targetColor = BRAND_CATEGORY_COLORS[cat.name];
    const shouldUpgradeColor =
      Boolean(targetColor) && LEGACY_DEFAULT_HEXES.has((cat.color || '').toUpperCase());
    nextCategories.push({
      ...cat,
      color: shouldUpgradeColor ? targetColor : cat.color,
    });
  }
  for (const sc of SPLIT_UMRAH_CATEGORIES) {
    if (!nextCategories.some((c) => c.name === sc.name)) {
      const otherIdx = nextCategories.findIndex((c) => c.name === STATISTICS_CONFIG.OTHER_CATEGORY);
      if (otherIdx >= 0) {
        nextCategories.splice(otherIdx, 0, { ...sc });
      } else {
        nextCategories.push({ ...sc });
      }
    }
  }

  // 2. Update rules: drop legacy r-miqat-* and any rule pointing to "مواقيت وعمرة"
  const filteredRules = meta.classificationRules
    .filter((r) => r.category !== LEGACY_UMRAH_CATEGORY && !r.id.startsWith('r-miqat-'))
    .map((r) => ({ ...r }));

  // Guarantee "مكة - مزارات" startsWith rule keeps precedence (priority <= 10)
  const existingMakkahRuleIdx = filteredRules.findIndex(
    (r) => r.id === 'r-makkah-mazarat-1' || (r.category === 'مزارات مكة' && normalizeForMatch(r.keyword) === 'مكه - مزارات' && r.matchPosition === 'startsWith')
  );
  if (existingMakkahRuleIdx >= 0) {
    if (filteredRules[existingMakkahRuleIdx].priority > 10) {
      filteredRules[existingMakkahRuleIdx] = {
        ...filteredRules[existingMakkahRuleIdx],
        priority: 10,
      };
    }
  } else {
    filteredRules.unshift({ ...DEFAULT_CLASSIFICATION_RULES[0] });
  }

  // Ensure all split rules are present
  for (const sr of SPLIT_UMRAH_RULES) {
    const exists = filteredRules.some(
      (r) =>
        r.id === sr.id ||
        (r.category === sr.category &&
          normalizeForMatch(r.keyword) === normalizeForMatch(sr.keyword) &&
          r.matchPosition === sr.matchPosition)
    );
    if (!exists) {
      filteredRules.push({ ...sr });
    }
  }

  return {
    meta: {
      ...meta,
      categories: nextCategories,
      classificationRules: filteredRules,
    },
    migrated: true,
  };
}

export function buildCategoryColorMap(
  categoryNames: string[],
  configuredCategories: CategoryConfig[] = DEFAULT_CATEGORIES
): Record<string, string> {
  const map: Record<string, string> = {};
  const configuredMap = new Map<string, string>();
  for (const c of configuredCategories) {
    configuredMap.set(c.name, c.color);
  }
  const fallbackColors = [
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
    THEME_TOKENS.categories['أخرى'],
  ];

  categoryNames.forEach((name, idx) => {
    map[name] =
      configuredMap.get(name) ||
      BRAND_CATEGORY_COLORS[name] ||
      fallbackColors[idx % fallbackColors.length];
  });
  return map;
}

export function reclassifySegments(
  segments: RouteSegment[],
  rules: ClassificationRule[]
): { nextSegments: RouteSegment[]; changedSegments: RouteSegment[] } {
  const changedSegments: RouteSegment[] = [];
  const nextSegments = segments.map((seg) => {
    const recomputedClean = cleanSegmentTitle(seg.rawTitle || seg.cleanedTitle);
    const nextCategory = classifySegmentTitle(recomputedClean, rules);
    if (nextCategory !== seg.category || recomputedClean !== seg.cleanedTitle) {
      const updated: RouteSegment = {
        ...seg,
        cleanedTitle: recomputedClean,
        category: nextCategory,
      };
      changedSegments.push(updated);
      return updated;
    }
    return seg;
  });
  return { nextSegments, changedSegments };
}
