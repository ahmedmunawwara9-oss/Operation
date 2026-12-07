/**
 * Single Source of Truth for DMTC Brand & Status Color Tokens.
 * Mirrors CSS custom properties in src/index.css.
 */
export const THEME_TOKENS = {
  primary: '#2D0184',
  primary600: '#5B33B8',
  primary300: '#9B84D6',
  primary100: '#E4DCF5',
  primary50: '#F4F0FB',

  // Decorative brand orange (top bars, icons, heading underlines, large badges ONLY)
  brandOrange: '#FC6801',
  // Primary CTA button orange
  button: '#E85D04',
  buttonHover: '#D45500',

  // Links, informational elements & "على الطريق"
  blue: '#2E76C1',

  // Surfaces, borders & dividers
  bgPage: '#F6F3FB',
  bgCard: '#FFFFFF',
  border: '#DDD6EE',
  divider: '#E8E3F3',

  // Typography
  textPrimary: '#1F1840',
  textSecondary: '#5B5670',

  // Strictly separated semantic status colors (never orange/amber)
  status: {
    ok: '#1E9E63',
    warn: '#E5A100',
    critical: '#D92D20',
    info: '#2E76C1',
  },

  // Category colors (for chart series & dots ONLY)
  categories: {
    'مزارات مكة': '#2D0184',
    'مزارات المدينة': '#2E76C1',
    'مغادرة مطار': '#FC6801',
    'استقبال مطار': '#FCA616',
    'تنقل بين المدينتين': '#690D60',
    'التنعيم': '#6FB0B5',
    'الجعرانة': '#1921A3',
    'الحديبية': '#8A63D2',
    'بدر': '#7FB2E5',
    'الطائف': '#4F9A8A',
    'قطار': '#B83B7E',
    'سوريا (مغادرة)': '#B25C9F',
    'سوريا (قدوم)': '#944283',
    'سوريا': '#B25C9F',
    'أخرى': '#5B5670',
  },
} as const;
