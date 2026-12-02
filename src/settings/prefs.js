/**
 * User preferences: defaults and loading, including migration from the legacy gg_theme format.
 */
export const ACCENT_COLORS = ["#7C5CF0", "#12A5A0", "#F59E2B", "#F05B7C", "#4E7CF6", "#2EA860"];

const LEGACY_ACCENTS = {
  classic: "#7C5CF0",
  ocean: "#12A5A0",
  sunset: "#F59E2B",
  rose: "#F05B7C",
  sky: "#4E7CF6",
  meadow: "#2EA860",
};

const DEFAULT_PREFS = {
  theme: "light",
  accent: "#7C5CF0",
  anim: true,
  sound: true,
  haptics: true,
  notif: false,
  unit: "km",
  showDir: true,
  lang: "English",
};

export function loadPrefs() {
  try {
    const saved = JSON.parse(localStorage.getItem("gg_prefs") || "null");
    if (saved) {
      return ((prefs) => {
        try {
          if (!localStorage.getItem("gg_notif_v2")) {
            localStorage.setItem("gg_notif_v2", "1");
            return {
              ...prefs,
              notif: false,
            };
          }
        } catch {}
        return prefs;
      })({
        ...DEFAULT_PREFS,
        ...saved,
      });
    }
    const legacy = JSON.parse(localStorage.getItem("gg_theme") || "null");
    if (legacy) {
      return {
        ...DEFAULT_PREFS,
        theme: legacy.nightMode ? "dark" : "light",
        unit: legacy.milesMode ? "mi" : "km",
        showDir: legacy.directionsMode !== false,
        accent: LEGACY_ACCENTS[legacy.accent] || DEFAULT_PREFS.accent,
      };
    }
  } catch {}
  return DEFAULT_PREFS;
}
