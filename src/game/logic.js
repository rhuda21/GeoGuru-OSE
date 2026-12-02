/**
 * Core game logic: distance/direction scoring, name matching and search, hints, share text.
 */
import { getCompassDirection, getRhumbLineBearing } from "geolib";
import { LatLng, computeDistanceBetween } from "spherical-geometry-js";
import polylabel from "polylabel";
import alternateNames from "../data/alternate-names.json";
import { countries, getCountryForDate, getDailyCountry } from "./countries.js";
import { GAME_EMOJI, GAME_NAMES } from "./games.js";
export { GAME_EMOJI } from "./games.js";
/** GeoJSON positions are [lng, lat]; LatLng wants (lat, lng). */
function toLatLng([lng, lat]) {
  return new LatLng(lat, lng);
}
function getOutlinePoints({ geometry }) {
  switch (geometry.type) {
    case "Polygon":
      return geometry.coordinates[0];
    case "MultiPolygon":
      let points = [];
      for (const polygon of geometry.coordinates) {
        points = [...points, ...polygon[0]];
      }
      return points;
    default:
      throw new Error("Country data error");
  }
}
function getBorderDistance(country, other) {
  const nameA = country.properties.NAME;
  const nameB = other.properties.NAME;
  if (nameA === "South Africa" && nameB === "Lesotho") {
    return 0;
  }
  if (nameA === "Lesotho" && nameB === "South Africa") {
    return 0;
  }
  if (nameA === "Italy" && nameB === "Vatican") {
    return 0;
  }
  if (nameA === "Vatican" && nameB === "Italy") {
    return 0;
  }
  if (nameA === "Italy" && nameB === "San Marino") {
    return 0;
  }
  if (nameA === "San Marino" && nameB === "Italy") {
    return 0;
  }
  const pointsA = getOutlinePoints(country);
  const pointsB = getOutlinePoints(other);
  if (nameA === nameB) {
    return 0;
  }
  return ((a, b) => {
    let min = 20037500;
    for (let i = 0; i < a.length; i++) {
      const pointA = toLatLng(a[i]);
      for (let j = 0; j < b.length; j++) {
        const dist = computeDistanceBetween(pointA, toLatLng(b[j]));
        min = Math.min(min, dist);
      }
    }
    return min;
  })(pointsA, pointsB);
}
function getDirection(country, other) {
  const polysA =
    country.geometry.type === "MultiPolygon"
      ? country.geometry.coordinates.flat()
      : country.geometry.coordinates;
  const polysB =
    other.geometry.type === "MultiPolygon"
      ? other.geometry.coordinates.flat()
      : other.geometry.coordinates;
  const labelA = polylabel(polysA, 1);
  const labelB = polylabel(polysB, 1);
  const from = toLatLng([labelA[0], labelA[1]]);
  const to = toLatLng([labelB[0], labelB[1]]);
  return getCompassDirection(
    from,
    to,
    (p1, p2) => 45 * Math.round(getRhumbLineBearing(p1, p2) / 45),
  );
}
const LOCALE = "en-CA";
function stripAccents(e3) {
  return e3.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function getNameVariants({ properties }) {
  return [
    properties.NAME,
    properties.NAME_LONG,
    properties.ADMIN,
    properties.ABBREV,
    properties.ABBREV.replace(/\./g, ""),
    properties.NAME.replace(/-/g, " "),
    properties.BRK_NAME,
    properties.NAME_SORT,
    properties.NAME_EN,
    ...(properties.LEGACY_NAME ? [properties.LEGACY_NAME] : []),
  ];
}
function findCountry(input, list) {
  const normalized = ((name) => {
    const alias = alternateNames[LOCALE].find((item) => stripAccents(item.alternative) === name);
    if (alias) {
      return stripAccents(alias.real.toLowerCase());
    }
    return name;
  })(stripAccents(input.trim().toLowerCase()).replace(/&/g, "and").replace(/^st\s/g, "st. "));
  return list.find((c) =>
    getNameVariants(c).some((variant) => stripAccents(variant.toLowerCase()) === normalized),
  );
}
function getSearchTerms(country) {
  const names = getNameVariants(country).map((nameVariant) => nameVariant.toLowerCase());
  const plain = names.map(stripAccents);
  const aliases = alternateNames[LOCALE].filter(
    (item) => plain.indexOf(stripAccents(item.real.toLowerCase())) > -1,
  ).map((item) => item.alternative.toLowerCase());
  const all = [...names, ...plain, ...aliases, ...aliases.map(stripAccents)];
  const undotted = all
    .filter((item) => item.indexOf(".") > -1)
    .map((item) => item.replace(/\./g, ""));
  const terms = [...all, ...undotted];
  return terms.filter((term, index) => terms.indexOf(term) === index);
}
const SHUFFLE_KEYS = {
  globle: "1",
  worldle: "3",
  flagle: "2",
};
export function getHeatColor(km) {
  if (km === 0) {
    return "#2EA860";
  }
  if (km < 600) {
    return "#E5484D";
  }
  if (km < 1500) {
    return "#F0563C";
  }
  if (km < 3000) {
    return "#F98E2B";
  }
  if (km < 6000) {
    return "#DFAE2B";
  }
  if (km < 10000) {
    return "#B9AE6E";
  }
  return "#93A6B3";
}
const R = {
  N: "↑",
  NNE: "↗",
  NE: "↗",
  ENE: "↗",
  E: "→",
  ESE: "↘",
  SE: "↘",
  SSE: "↘",
  S: "↓",
  SSW: "↙",
  SW: "↙",
  WSW: "↙",
  W: "←",
  WNW: "↖",
  NW: "↖",
  NNW: "↖",
};
export function getCountryCenter({ geometry }) {
  const polygons =
    geometry.type === "MultiPolygon" ? geometry.coordinates.flat() : geometry.coordinates;
  const center = polylabel(polygons, 1);
  return {
    lat: center[1],
    lon: center[0],
  };
}
export function scoreGuess(guess, target) {
  const correct = guess.properties.NAME === target.properties.NAME;
  const meters = correct ? 0 : getBorderDistance(guess, target);
  const km = Math.round(meters / 1000);
  const center = getCountryCenter(guess);
  return {
    n: guess.properties.NAME,
    code: guess.properties.FLAG,
    d: km,
    ar: correct ? "✓" : R[getDirection(guess, target)],
    prox: correct ? 100 : Math.max(0, Math.min(99, Math.round(100 - km / 200))),
    heat: getHeatColor(correct ? 0 : km === 0 ? 1 : km),
    lat: center.lat,
    lon: center.lon,
    country: guess,
  };
}
export function formatDistance(km, unit) {
  if (km === 0) {
    if (unit === "km") {
      return "0 km";
    }
    return "0 mi";
  }
  if (unit === "km") {
    return `${km.toLocaleString("en-US")} km`;
  }
  return `${Math.round(0.621371 * km).toLocaleString("en-US")} mi`;
}
export const findCountryByName = (name) => findCountry(name, countries);
export function searchCountries(query, exclude) {
  const q = query.trim().toLowerCase();
  if (!q) {
    return [];
  }
  const remaining = countries.filter((country) => !exclude.includes(country.properties.NAME));
  const prefixMatches = remaining
    .filter((item) => item.properties.NAME.toLowerCase().startsWith(q))
    .sort((a, b) => a.properties.NAME.localeCompare(b.properties.NAME));
  if (prefixMatches.length) {
    return prefixMatches.slice(0, 10);
  }
  return remaining
    .filter((item) => getSearchTerms(item).some((searchTerm) => searchTerm.includes(q)))
    .map((country) => ({
      c: country,
      r: getSearchTerms(country).some((searchTerm) => searchTerm.startsWith(q)) ? 0 : 1,
    }))
    .sort((a, b) => a.r - b.r || a.c.properties.NAME.localeCompare(b.c.properties.NAME))
    .slice(0, 10)
    .map((item) => item.c);
}
export const getTodaysAnswer = (game) => getDailyCountry(SHUFFLE_KEYS[game]);
export const getAnswerForDate = (game, day) => getCountryForDate(day, SHUFFLE_KEYS[game]);
export function getRandomCountry(e3) {
  return countries[Math.floor(Math.random() * countries.length)];
}
export function seededShuffle(seed, length) {
  let hash = 2166136261;
  for (let o2 = 0; o2 < seed.length; o2++) {
    hash = (hash ^ seed.charCodeAt(o2)) >>> 0;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  if (hash === 0) {
    hash = 7;
  }
  const order = Array.from(
    {
      length,
    },
    (e4, t4) => t4,
  );
  for (let o2 = order.length - 1; o2 > 0; o2--) {
    hash ^= hash << 13;
    hash >>>= 0;
    hash ^= hash >> 17;
    hash ^= hash << 5;
    hash >>>= 0;
    const j = hash % (o2 + 1);
    const swap = [order[j], order[o2]];
    order[o2] = swap[0];
    order[j] = swap[1];
  }
  return order;
}
function getContinent(country) {
  const t3 = getCountryCenter(country);
  const { lat, lon } = t3;
  if (lon < -30) {
    if (lat > 12) {
      return "North America";
    }
    return "South America";
  }
  if (lat < 0 && lon > 110) {
    return "Oceania";
  }
  if (lon >= 45 || (lat < 42 && lon > 25 && lat > 12 && lon > 33)) {
    return "Asia";
  }
  if (lat < 36 && lon > -20 && lon < 52) {
    return "Africa";
  }
  return "Europe";
}
export function getHints(country) {
  const name = country.properties.NAME;
  const hints = [
    `It’s in ${getContinent(country)}`,
    `The name has ${name.replace(/ /g, "").length} letters`,
    `It starts with “${name[0]}”`,
  ];
  return seededShuffle(`hints·${name}`, 3).map((item) => hints[item]);
}
export function buildEmojiGrid(state) {
  return state.guesses.slice(-6).map((guess) => {
    if (guess.n === state.target.properties.NAME) {
      return "🟩🟩🟩🟩🟩";
    }
    const blocks = Math.max(1, Math.min(5, Math.round(guess.prox / 20)));
    return ((e4) => {
      if (e4.d < 600) {
        return "🟥";
      }
      if (e4.d < 3000) {
        return "🟧";
      }
      if (e4.d < 10000) {
        return "🟨";
      }
      return "⬜";
    })(guess).repeat(blocks);
  });
}
export function buildShareTitle(state, dayNumber) {
  const modeLabel =
    state.mode === "daily"
      ? `Daily #${dayNumber}`
      : state.mode === "archive"
        ? `Archive · ${state.label}`
        : "Practice";
  return `${GAME_EMOJI[state.game]} GeoGuru ${GAME_NAMES[state.game]} · ${modeLabel}`;
}
export const SHARE_FOOTER = "Play GeoGuru — https://geoguru.org/";
export function buildShareText(state, dayNumber, streak) {
  const count = state.guesses.length;
  const summary =
    state.status === "won"
      ? `✅ Solved in ${count} ${count === 1 ? "guess" : "guesses"}` +
        (state.mode === "daily" && streak > 0 ? ` · 🔥 ${streak}-day streak` : "")
      : "❌ Not this time — the answer got away";
  const grid = buildEmojiGrid(state).join("\n");
  const note =
    count > 6
      ? `
(last 6 of ${count} guesses)`
      : "";
  return `${buildShareTitle(state, dayNumber)}
${summary}
${grid}${note}
${SHARE_FOOTER}`;
}
export function getDailyNumber() {
  const launch = Date.UTC(2022, 7, 1);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(1, Math.floor((today - launch) / 86400000));
}
