/**
 * localStorage persistence: per-game stats, streaks, archive progress, practice sessions, discovered countries.
 */
import { NAME_FIXES } from "../game/countries";
import { GAME_IDS } from "../game/games";
import { TODAY, daysBetween } from "../utils/dates";

export function readJSON(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null");
  } catch {
    return null;
  }
}

export function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function getYesterday() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toLocaleDateString("en-CA");
}

const statKey = (game, field) => {
  if (game === "worldle") {
    return `worldle${field.charAt(0).toUpperCase()}${field.slice(1)}`;
  }
  return field;
};

export function loadStats(game) {
  const raw = readJSON(`${game}Statistics`) || {};
  return {
    gamesPlayed: raw[statKey(game, "gamesPlayed")] || 0,
    gamesWon: raw[statKey(game, "gamesWon")] || 0,
    lastWin: raw[statKey(game, "lastWin")] || new Date(0).toLocaleDateString("en-CA"),
    currentStreak: raw[statKey(game, "currentStreak")] || 0,
    maxStreak: raw[statKey(game, "maxStreak")] || 0,
    usedGuesses: raw[statKey(game, "usedGuesses")] || [],
  };
}

export function saveStats(game, stats) {
  const raw = readJSON(`${game}Statistics`) || {};
  raw[statKey(game, "gamesPlayed")] = stats.gamesPlayed;
  raw[statKey(game, "gamesWon")] = stats.gamesWon;
  raw[statKey(game, "lastWin")] = stats.lastWin;
  raw[statKey(game, "currentStreak")] = stats.currentStreak;
  raw[statKey(game, "maxStreak")] = stats.maxStreak;
  raw[statKey(game, "usedGuesses")] = stats.usedGuesses;
  writeJSON(`${game}Statistics`, raw);
}

export function resetDailyStats() {
  for (const game of GAME_IDS) {
    saveStats(game, {
      gamesPlayed: 0,
      gamesWon: 0,
      lastWin: new Date(0).toLocaleDateString("en-CA"),
      currentStreak: 0,
      maxStreak: 0,
      usedGuesses: [],
    });
  }
  writeJSON("gg_streak", {
    n: 0,
    day: "",
  });
  writeJSON("gg_win_log", {});
  writeJSON("gg_archive", {});
  writeJSON("gg_archive_prog", {});
}

/**
 * Manually add results to the saved stats.
 * @param {"daily"|"practice"} mode
 * @param {string} game  one of GAME_IDS
 * @param {{ winsByGuess: number[], losses: number, currentStreak?: number|null, bestStreak?: number|null }} entry
 *   winsByGuess[i] = how many wins took (i + 1) guesses (index 9 = 10 or more).
 */
export function addManualStats(mode, game, { winsByGuess, losses, currentStreak, bestStreak }) {
  const usedGuesses = [];
  winsByGuess.forEach((count, index) => {
    for (let i = 0; i < count; i++) usedGuesses.push(index + 1);
  });
  const played = usedGuesses.length + losses;
  if (mode === "practice") {
    const all = readJSON("gg_practice_stats") || {};
    const stats = loadPracticeStats(game);
    all[game] = {
      gamesPlayed: stats.gamesPlayed + played,
      gamesWon: stats.gamesWon + usedGuesses.length,
      usedGuesses: [...stats.usedGuesses, ...usedGuesses],
    };
    writeJSON("gg_practice_stats", all);
    return;
  }
  const stats = loadStats(game);
  let lastWin = stats.lastWin;
  let current = stats.currentStreak;
  if (currentStreak != null) {
    current = currentStreak;
    // Keep the streak alive so today's win continues it.
    if (current > 0 && lastWin !== TODAY && lastWin !== getYesterday()) lastWin = getYesterday();
  }
  saveStats(game, {
    gamesPlayed: stats.gamesPlayed + played,
    gamesWon: stats.gamesWon + usedGuesses.length,
    lastWin,
    currentStreak: current,
    maxStreak: Math.max(stats.maxStreak, current, bestStreak || 0),
    usedGuesses: [...stats.usedGuesses, ...usedGuesses],
  });
}

/** Local YYYY-MM-DD for every day from `from` to `to` inclusive. */
export function daysInRange(from, to) {
  const days = [];
  const cursor = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  while (cursor <= end) {
    days.push(cursor.toLocaleDateString("en-CA"));
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

/**
 * Mark every day in [from, to] as solved for the given games in the Archive calendar.
 * Days that are already solved are left alone. Today is skipped (it follows the daily puzzle).
 * With countInStats the days also count as played/won in the statistics and in the
 * all-three-games streak log; without it they only colour the calendar.
 * @returns {number} how many calendar days were newly marked
 */
export function markDaysSolved({ games, from, to, guesses, countInStats }) {
  const archive = loadArchive();
  const winLog = readJSON("gg_win_log") || {};
  let added = 0;
  for (const day of daysInRange(from, to)) {
    if (day >= TODAY || day < "2022-08-01") continue;
    for (const game of games) {
      const key = archiveKey(day, game);
      if (archive[key]) continue;
      archive[key] = countInStats ? { n: guesses } : { n: guesses, d: 1 };
      added++;
    }
    if (countInStats) winLog[day] = Array.from(new Set([...(winLog[day] || []), ...games]));
  }
  writeJSON("gg_archive", archive);
  if (countInStats) writeJSON("gg_win_log", winLog);
  return added;
}

export function resetPracticeStats() {
  writeJSON("gg_practice_stats", {});
}

export function loadTodaysGuesses(game) {
  const saved = readJSON(`${game}Guesses`);
  if (saved && saved.day === TODAY && Array.isArray(saved.countries)) {
    return saved;
  }
  return {
    day: TODAY,
    countries: [],
  };
}

export function getDailyStatus(game) {
  const stats = loadStats(game);
  const guesses = loadTodaysGuesses(game);
  const done = stats.lastWin === TODAY;
  return {
    done: done,
    n: done ? guesses.countries.length : 0,
    tries: guesses.countries.length,
    recs: guesses.countries,
  };
}

export function getCurrentStreak() {
  const streak = readJSON("gg_streak") || {
    n: 0,
    day: "",
  };
  if (streak.day === TODAY || streak.day === getYesterday()) {
    return streak.n;
  }
  return 0;
}

export function getBestStreak() {
  const streak = readJSON("gg_streak") || {
    n: 0,
    day: "",
  };
  const winLog = readJSON("gg_win_log") || {};
  const fullDays = Object.keys(winLog)
    .filter((key) => winLog[key].length === 3)
    .sort();
  let run = 0;
  let best = 0;
  for (let i = 0; i < fullDays.length; i++) {
    run = i > 0 && daysBetween(fullDays[i - 1], fullDays[i]) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return Math.max(streak.best || 0, streak.n || 0, best);
}

export const archiveKey = (day, game) => `${day}-${game}`;

export const loadArchive = () => readJSON("gg_archive") || {};

export const loadArchiveProgress = () => readJSON("gg_archive_prog") || {};

export function clearPracticeSession(game) {
  const sessions = readJSON("gg_practice_sess") || {};
  if (sessions[game]) {
    delete sessions[game];
    writeJSON("gg_practice_sess", sessions);
  }
}

export function loadPracticeStats(game) {
  const raw = (readJSON("gg_practice_stats") || {})[game] || {};
  return {
    gamesPlayed: raw.gamesPlayed || 0,
    gamesWon: raw.gamesWon || 0,
    usedGuesses: raw.usedGuesses || [],
  };
}

export function markDiscovered(name) {
  const discovered = readJSON("gg_discovered") || [];
  if (!discovered.includes(name)) {
    discovered.push(name);
    writeJSON("gg_discovered", discovered);
  }
}

export const getDiscoveredCountries = () => {
  const discovered = readJSON("gg_discovered") || [];
  return Array.from(new Set(discovered.map((item) => NAME_FIXES[item] || item)));
};
// The 3D globe (three.js + react-globe.gl) is large, so it is code-split.
