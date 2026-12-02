/**
 * The three games: ids, display names, colours, icons.
 */
import { Capacitor } from "@capacitor/core";
export const GAME_IDS = ["globle", "worldle", "flagle"];
export const GAME_NAMES =
  Capacitor.getPlatform() === "android"
    ? {
        globle: "Globle",
        worldle: "Worldle",
        flagle: "Flagle",
      }
    : {
        globle: "Globe",
        worldle: "Shape",
        flagle: "Flag",
      };
export const GAME_TAGLINES = {
  globle: "Guess the country on the globe",
  worldle: "Guess the country by its shape",
  flagle: "Guess the country from its flag",
};
export const GAME_COLORS = {
  globle: "#4E7CF6",
  worldle: "#2EA860",
  flagle: "#F05B7C",
};
export const GAME_ICONS = {
  globle: "game-globe.png",
  worldle: "game-world.png",
  flagle: "game-flag.png",
};
export const GAME_EMOJI = {
  globle: "🌍",
  worldle: "🗺️",
  flagle: "🚩",
};
