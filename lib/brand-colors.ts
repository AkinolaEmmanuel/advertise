function luminance(hex: string): number | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  let value = match[1];
  if (value.length === 3) value = value.split("").map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const channel = parseInt(value.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The colour to paint brand buttons with, plus readable text on top of it.
 * A near-white brand colour on the light theme (the old database default was #ffffff)
 * or a near-black one on the dark theme would make buttons disappear, so those fall
 * back to black / white.
 */
export function brandColors(primaryColor: string | null | undefined, isDark: boolean) {
  let primary = primaryColor || (isDark ? "#ffffff" : "#000000");
  let lum = luminance(primary);

  if (lum === null) {
    primary = isDark ? "#ffffff" : "#000000";
    lum = isDark ? 1 : 0;
  } else if (!isDark && lum > 0.85) {
    primary = "#000000";
    lum = 0;
  } else if (isDark && lum < 0.03) {
    primary = "#ffffff";
    lum = 1;
  }

  return { primary, onPrimary: lum > 0.45 ? "#000000" : "#ffffff" };
}

import type { ThemeSettings } from "./types";

const DEFAULT_THEME: ThemeSettings = { theme: "light", primaryColor: "#000000", fontFamily: "Inter" };

/** Brand theme with defaults for any missing keys (older rows may have partial settings). */
export function withThemeDefaults(settings: Partial<ThemeSettings> | null | undefined): ThemeSettings {
  return { ...DEFAULT_THEME, ...(settings ?? {}) };
}
