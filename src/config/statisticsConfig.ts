/**
 * Centralized configuration for the multi-day route statistics & planning dashboard.
 */
export const STATISTICS_CONFIG = {
  /** Automatic planning window length in consecutive days (Today + 9 = 10 days). */
  DEFAULT_PLANNING_DAYS: 10,
  /** Default daily segment threshold for triggering Peak Day alerts. */
  DEFAULT_PEAK_SEGMENT_THRESHOLD: 75,
  /** Operational timezone for all date/day grouping (Saudi Arabia UTC+3). */
  SAUDI_TIMEZONE: 'Asia/Riyadh',
  /** Fallback category name when no keyword rule matches. */
  OTHER_CATEGORY: 'أخرى',
} as const;
