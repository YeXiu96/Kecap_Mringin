export const AppTheme = {
  colors: {
    bg: "#F8F6F1",           // Soft warm artisan stone
    bgSubtle: "#F2ECE1",     // Slightly darker cream for contrast
    surface: "#FFFFFF",      // Pure white card surface
    surfaceAlt: "#FCFAF6",   // Warm white card
    border: "#E8E2D5",       // Delicate warm border
    borderLight: "#F0EBE1",

    primary: "#3D1700",      // Deep molasses / dark soy sauce
    primaryDark: "#2E1508",  // Espresso dark header/pill
    primaryLight: "#5C2607", // Roasted brown
    accent: "#C2410C",       // Warm terracotta / spicy amber
    accentHover: "#9A3412",
    accentLight: "#FFEDD5",  // Soft apricot badge background

    gold: "#D97706",
    goldLight: "#FEF3C7",

    textPrimary: "#1C1917",  // High-contrast deep stone
    textSecondary: "#6A625B",
    textMuted: "#9E978E",

    success: "#0D9488",      // Teal/Emerald for confirm
    successBg: "#F0FDFA",
    successBorder: "#CCFBF1",

    danger: "#E11D48",       // Modern crimson for cancel/error
    dangerBg: "#FFF1F2",
    dangerBorder: "#FFE4E6",
  },

  radius: {
    xs: 6,
    sm: 10,
    md: 14,
    lg: 18,
    xl: 24,
    pill: 9999,
  },

  shadows: {
    sm: {
      shadowColor: "#2A1805",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 3,
      elevation: 1,
    },
    md: {
      shadowColor: "#2A1805",
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.07,
      shadowRadius: 8,
      elevation: 3,
    },
    lg: {
      shadowColor: "#2A1805",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.1,
      shadowRadius: 16,
      elevation: 6,
    },
  },
} as const;
