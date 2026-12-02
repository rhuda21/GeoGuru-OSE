/**
 * GeoGuru app shell: tab screens, the game screen and all bottom sheets.
 * (The original was a single large React component, so it is kept as one here; sections are marked with ── comments.)
 */
import { InAppReview } from "@capacitor-community/in-app-review";
import { FirebaseAnalytics } from "@capacitor-firebase/analytics";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { Keyboard } from "@capacitor/keyboard";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Share } from "@capacitor/share";
import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { BackIcon, BulbIcon, Icon, PlayIcon } from "./components/icons";
import { SplashAnimation } from "./components/SplashAnimation";
import { ASSET_BASE, FOOTER_LINKS } from "./config";
import { GEO_FACTS } from "./data/geoFacts";
import { GAME_COLORS, GAME_ICONS, GAME_IDS, GAME_NAMES, GAME_TAGLINES } from "./game/games";
import {
  GAME_EMOJI,
  SHARE_FOOTER,
  buildEmojiGrid,
  buildShareText,
  buildShareTitle,
  findCountryByName,
  formatDistance,
  getAnswerForDate,
  getDailyNumber,
  getHints,
  getRandomCountry,
  getTodaysAnswer,
  scoreGuess,
  searchCountries,
  seededShuffle,
} from "./game/logic";
import { analyticsEnabled, logEvent } from "./services/analytics";
import { IS_ANDROID, WinHaptics } from "./services/haptics";
import {
  cancelAllReminders,
  getNotificationPermission,
  notificationIdForDate,
  requestNotificationPermission,
  scheduleDailyReminders,
} from "./services/notifications";
import { playSound } from "./services/sound";
import { ACCENT_COLORS, loadPrefs } from "./settings/prefs";
import {
  archiveKey,
  clearPracticeSession,
  getBestStreak,
  getCurrentStreak,
  getDailyStatus,
  getDiscoveredCountries,
  getYesterday,
  loadArchive,
  loadArchiveProgress,
  loadPracticeStats,
  loadStats,
  loadTodaysGuesses,
  markDiscovered,
  readJSON,
  resetDailyStats,
  addManualStats,
  daysInRange,
  markDaysSolved,
  resetPracticeStats,
  saveStats,
  writeJSON,
} from "./storage/storage";
import { shadeColor } from "./utils/color";
import { TODAY, daysBetween, getLocalDateString } from "./utils/dates";

// The 3D globe (three.js + react-globe.gl) is large, so it is code-split.
const GlobeView = lazy(() => import("./components/GlobeView"));
export default function GeoGuruApp() {
  const [prefs, setPrefs] = useState(loadPrefs);
  const [tab, setTab] = useState("home");
  const [overlay, setOverlay] = useState(null);
  const [game, setGame] = useState(null);
  const [toast, setToast] = useState("");
  const [statsGame, setStatsGame] = useState("all");
  const [statsMode, setStatsMode] = useState("daily");
  const [archiveGame, setArchiveGame] = useState("globle");
  const [archiveMonthOffset, setArchiveMonthOffset] = useState(0);
  const [showHintModal, setShowHintModal] = useState(false);
  const [archiveSheet, setArchiveSheet] = useState(null);
  const [splashStage, setSplashStage] = useState(1);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const emptyStatsDraft = (gameId) => ({
    game: gameId,
    wins: Array(10).fill(0),
    losses: 0,
    current: "",
    best: "",
  });
  const [addStatsDraft, setAddStatsDraft] = useState(null);
  const [markDraft, setMarkDraft] = useState(null);
  const [showRevealConfirm, setShowRevealConfirm] = useState(false);
  const openMarkSolved = () => {
    const yesterday = getYesterday();
    setMarkDraft({
      games: [archiveGame],
      from: yesterday,
      to: yesterday,
      guesses: 4,
      count: true,
    });
  };
  const [showHowToPlay, setShowHowToPlay] = useState(false);
  const [showLanguage, setShowLanguage] = useState(false);
  const [focus, setFocus] = useState(null);
  const [guessSort, setGuessSort] = useState("order");
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef(null);
  const [showNotifPrompt, setShowNotifPrompt] = useState(false);
  const notifPromptTimerRef = useRef(null);
  const [showRatePrompt, setShowRatePrompt] = useState(false);
  const ratePromptTimerRef = useRef(null);
  const [showFact, setShowFact] = useState(false);
  const [flagAspect, setFlagAspect] = useState(2 / 3);
  const flagCode =
    game && game.game === "flagle" ? game.target.properties.FLAG.toLowerCase() : null;
  useEffect(() => {
    if (!flagCode) {
      return;
    }
    setFlagAspect(2 / 3);
    const image = new Image();
    image.onload = () => {
      if (image.naturalWidth > 0) {
        setFlagAspect(Math.min(1.25, Math.max(0.45, image.naturalHeight / image.naturalWidth)));
      }
    };
    image.src = `${ASSET_BASE}/images/flags/${flagCode}.svg`;
  }, [flagCode]);
  const [, forceUpdate] = useState(0);
  const toastTimerRef = useRef(null);
  const [canDismissResult, setCanDismissResult] = useState(true);
  const dismissTimerRef = useRef(null);
  const dark = ((p) =>
    p.theme === "dark" ||
    (p.theme !== "light" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches))(prefs);
  const colors = dark
    ? {
        bg: "#16151D",
        card: "#211F2B",
        card2: "#2A2837",
        ink: "#F2F0FA",
        sub: "#9B97AC",
        line: "#332F41",
      }
    : {
        bg: "#FAF7F2",
        card: "#FFFFFF",
        card2: "#F4F0E8",
        ink: "#28243A",
        sub: "#8A8698",
        line: "#ECE6DA",
      };
  const { accent, anim } = prefs;
  function dismissNotifPrompt() {
    try {
      localStorage.setItem("gg_notif_prompted", "1");
    } catch {}
    setShowNotifPrompt(false);
  }
  async function toggleNotifications() {
    if (prefs.notif) {
      setPrefs((prev) => ({
        ...prev,
        notif: false,
      }));
      cancelAllReminders();
      return;
    }
    if (await requestNotificationPermission()) {
      setPrefs((prev) => ({
        ...prev,
        notif: true,
      }));
      scheduleDailyReminders(getCurrentStreak());
      showToast("Daily reminders on ⏰");
    } else {
      showToast("Notifications are blocked — allow them in system Settings");
    }
  }
  useEffect(() => {
    ((p) => {
      try {
        localStorage.setItem("gg_prefs", JSON.stringify(p));
      } catch {}
    })(prefs);
  }, [prefs]);
  useEffect(() => {
    document.body.classList.toggle("gg-dark", dark);
  }, [dark]);
  useEffect(() => {
    const timer = setTimeout(() => setSplashStage(2), 2600);
    const hideTimer = setTimeout(() => setSplashStage(0), 3050);
    return () => {
      clearTimeout(timer);
      clearTimeout(hideTimer);
    };
  }, []);
  useEffect(
    () => () => {
      clearTimeout(toastTimerRef.current);
      clearTimeout(dismissTimerRef.current);
      clearTimeout(closeTimerRef.current);
      clearTimeout(notifPromptTimerRef.current);
      clearTimeout(ratePromptTimerRef.current);
    },
    [],
  );
  useEffect(() => {
    const isIOS = Capacitor.getPlatform() === "ios";
    let listeners = [];
    const resetScroll = () => {
      const scroller = document.scrollingElement || document.documentElement;
      if (scroller.scrollTop !== 0) {
        scroller.scrollTop = 0;
      }
      if (window.scrollY !== 0) {
        window.scrollTo(0, 0);
      }
    };
    if (Capacitor.isNativePlatform()) {
      window.addEventListener("scroll", resetScroll, true);
    }
    (async () => {
      try {
        listeners.push(
          await Keyboard.addListener("keyboardWillShow", (info) => {
            if (isIOS) {
              document.documentElement.style.setProperty(
                "--gg-kbh",
                `${info.keyboardHeight || 0}px`,
              );
            }
            document.body.classList.add("gg-kb");
            resetScroll();
          }),
        );
        listeners.push(
          await Keyboard.addListener("keyboardWillHide", () => {
            document.body.classList.remove("gg-kb");
            resetScroll();
          }),
        );
      } catch {}
    })();
    return () => {
      listeners.forEach((item) => item.remove());
      if (Capacitor.isNativePlatform()) {
        window.removeEventListener("scroll", resetScroll, true);
      }
    };
  }, []);
  useEffect(() => {
    (async () => {
      if (prefs.notif && (await getNotificationPermission()) === "granted") {
        scheduleDailyReminders(getCurrentStreak());
      }
    })();
  }, []);
  const [viewportWidth, setViewportWidth] = useState(() => window.innerWidth || 375);
  const isWide = viewportWidth >= 700;
  const maxWidth = isWide ? 660 : 520;
  function showToast(message) {
    clearTimeout(toastTimerRef.current);
    setToast(message);
    toastTimerRef.current = setTimeout(() => setToast(""), 1900);
  }
  function applyGuess(state, country) {
    state.guesses = [...state.guesses, scoreGuess(country, state.target)];
    if (country.properties.NAME === state.target.properties.NAME) {
      state.status = "won";
      state.conf = (() => {
        const palette = ["#4E7CF6", "#2EA860", "#F05B7C", "#F59E2B", "#7C5CF0"];
        return Array.from(
          {
            length: 18,
          },
          (_, i) => ({
            st: {
              position: "absolute",
              left: `${4 + 5.2 * i}%`,
              top: "-6%",
              width: `${i % 2 ? 8 : 11}px`,
              height: `${i % 3 ? 11 : 8}px`,
              background: palette[i % 5],
              borderRadius: i % 2 ? "50%" : "2px",
              animation: anim ? "conf 2.6s ease-in forwards" : "none",
              animationDelay: `${0.09 * i}s`,
              animationDuration: `${2 + (i % 5) * 0.3}s`,
            },
          }),
        );
      })();
    }
  }
  function startGame(gameId, mode, options = {}) {
    let target;
    let label;
    logEvent("game_start", {
      game: gameId,
      mode,
    });
    let savedSession = null;
    if (mode === "daily") {
      target = getTodaysAnswer(gameId);
      label = `Daily #${getDailyNumber()}`;
    } else if (mode === "practice") {
      label = "Practice";
      if (options.fresh) {
        clearPracticeSession(gameId);
      }
      const session = options.fresh
        ? null
        : ((id) => {
            const s = (readJSON("gg_practice_sess") || {})[id];
            if (s && typeof s.target === "string" && Array.isArray(s.guesses)) {
              return s;
            }
            return null;
          })(gameId);
      const savedTarget = session ? findCountryByName(session.target) : undefined;
      if (session && savedTarget) {
        target = savedTarget;
        savedSession = {
          guesses: session.guesses,
          hintN: session.hintN || 0,
        };
      } else {
        target = getRandomCountry(gameId);
      }
    } else {
      target = getAnswerForDate(gameId, options.day);
      label = options.label;
    }
    const state = {
      game: gameId,
      mode,
      label: label,
      target,
      guesses: [],
      input: "",
      status: "playing",
      recap: false,
      dismissed: false,
      loading: true,
      archKey: options.key,
      conf: null,
      extended: false,
      hintN: 0,
    };
    if (mode === "daily") {
      const status = getDailyStatus(gameId);
      let previous = loadTodaysGuesses(gameId).countries;
      const targetName = target.properties.NAME;
      if (previous.includes(targetName) && previous[previous.length - 1] !== targetName) {
        previous = [...previous].reverse();
      }
      previous.forEach((item) => {
        const country = findCountryByName(item);
        if (country) {
          applyGuess(state, country);
        }
      });
      if (status.done) {
        state.recap = true;
        state.conf = null;
      }
      state.hintN = ((id) => {
        const saved = (readJSON("gg_daily_hints") || {})[id];
        return (saved && saved.day === TODAY && saved.hintN) || 0;
      })(gameId);
    }
    if (mode === "archive") {
      if (options.resume) {
        options.resume.forEach((item) => {
          const country = findCountryByName(item);
          if (country) {
            applyGuess(state, country);
          }
        });
      }
      if (options.key && state.status === "playing") {
        state.hintN = loadArchiveProgress()[options.key]?.hintN || 0;
      }
    }
    if (savedSession) {
      savedSession.guesses.forEach((guess) => {
        const country = findCountryByName(guess);
        if (country) {
          applyGuess(state, country);
        }
      });
      state.hintN = savedSession.hintN;
      if (state.status !== "playing") {
        clearPracticeSession(gameId);
        state.target = getRandomCountry(gameId);
        state.guesses = [];
        state.status = "playing";
        state.conf = null;
        state.hintN = 0;
      }
    }
    setGuessSort(gameId === "globle" ? "distance" : "order");
    clearTimeout(dismissTimerRef.current);
    setCanDismissResult(true);
    setGame(state);
    setOverlay({
      name: "game",
    });
    setShowHowToPlay(false);
    setTimeout(() => {
      setGame((prev) => {
        if (prev === state) {
          state.loading = false;
          return {
            ...state,
          };
        }
        return prev;
      });
    }, 650);
  }
  function recordResult(result) {
    logEvent(result.status === "won" ? "game_win" : "game_giveup", {
      game: result.game,
      mode: result.mode,
      guesses: result.guesses.length,
    });
    if (result.status === "won") {
      if (!localStorage.getItem("gg_rate_prompted")) {
        clearTimeout(ratePromptTimerRef.current);
        ratePromptTimerRef.current = setTimeout(() => {
          try {
            localStorage.setItem("gg_rate_prompted", "1");
          } catch {}
          setShowRatePrompt(true);
        }, 5000);
      }
    }
    if (result.mode === "daily") {
      if (result.status === "won") {
        ((gameId, guessCount) => {
          const stats = loadStats(gameId);
          if (stats.lastWin === TODAY) {
            return;
          }
          const currentStreak =
            daysBetween(stats.lastWin, TODAY) === 1 ? stats.currentStreak + 1 : 1;
          saveStats(gameId, {
            gamesPlayed: stats.gamesPlayed + 1,
            gamesWon: stats.gamesWon + 1,
            lastWin: TODAY,
            currentStreak,
            maxStreak: Math.max(stats.maxStreak, currentStreak),
            usedGuesses: [...stats.usedGuesses, guessCount],
          });
          const winLog = readJSON("gg_win_log") || {};
          winLog[TODAY] = Array.from(new Set([...(winLog[TODAY] || []), gameId]));
          const days = Object.keys(winLog).sort();
          while (days.length > 40) {
            delete winLog[days.shift()];
          }
          writeJSON("gg_win_log", winLog);
        })(result.game, result.guesses.length);
        ((gameId, guessCount) => {
          const archive = loadArchive();
          const key = archiveKey(TODAY, gameId);
          if (!archive[key]) {
            archive[key] = {
              n: guessCount,
              d: 1,
            };
            writeJSON("gg_archive", archive);
          }
        })(result.game, result.guesses.length);
        markDiscovered(result.target.properties.NAME);
        result.extended = (() => {
          if (!GAME_IDS.every((gameId) => loadStats(gameId).lastWin === TODAY)) {
            return false;
          }
          const streak = readJSON("gg_streak") || {
            n: 0,
            day: "",
          };
          if (streak.day === TODAY) {
            return false;
          }
          const next = streak.day === getYesterday() ? streak.n + 1 : 1;
          writeJSON("gg_streak", {
            n: next,
            day: TODAY,
            best: Math.max(streak.best || 0, next),
          });
          return true;
        })();
        if (GAME_IDS.every((gameId) => loadStats(gameId).lastWin === TODAY)) {
          (async () => {
            try {
              await LocalNotifications.cancel({
                notifications: [
                  {
                    id: notificationIdForDate(new Date()),
                  },
                ],
              });
            } catch {}
          })();
        }
      } else {
        ((gameId) => {
          const stats = loadStats(gameId);
          saveStats(gameId, {
            ...stats,
            gamesPlayed: stats.gamesPlayed + 1,
          });
        })(result.game);
      }
    }
    if (result.mode === "archive" && result.archKey && result.status === "won") {
      ((key, guessCount) => {
        const archive = loadArchive();
        archive[key] = {
          n: guessCount,
        };
        writeJSON("gg_archive", archive);
        const progress = loadArchiveProgress();
        if (progress[key]) {
          delete progress[key];
          writeJSON("gg_archive_prog", progress);
        }
      })(result.archKey, result.guesses.length);
      markDiscovered(result.target.properties.NAME);
    }
    if (result.mode === "practice") {
      ((gameId, won, guessCount) => {
        const all = readJSON("gg_practice_stats") || {};
        const stats = loadPracticeStats(gameId);
        all[gameId] = {
          gamesPlayed: stats.gamesPlayed + 1,
          gamesWon: stats.gamesWon + (won ? 1 : 0),
          usedGuesses: won ? [...stats.usedGuesses, guessCount] : stats.usedGuesses,
        };
        writeJSON("gg_practice_stats", all);
      })(result.game, result.status === "won", result.guesses.length);
      if (result.status === "won") {
        markDiscovered(result.target.properties.NAME);
        clearPracticeSession(result.game);
      }
    }
  }
  function submitGuess(name) {
    const state = game;
    if (!state || state.status !== "playing") {
      return;
    }
    const country = findCountryByName(name);
    if (!country) {
      playSound("wrong", prefs.sound);
      if (prefs.haptics) {
        if (IS_ANDROID) {
          Haptics.vibrate({
            duration: 90,
          }).catch(() => {});
        } else {
          Haptics.notification({
            type: NotificationType.Error,
          }).catch(() => {});
        }
      }
      showToast("Hmm, that one's not on our map 🤔");
      return;
    }
    if (state.guesses.some((guess) => guess.n === country.properties.NAME)) {
      showToast("Already guessed that one!");
      return;
    }
    state.input = "";
    applyGuess(state, country);
    const status = state.status;
    playSound(status === "won" ? "win" : "guess", prefs.sound);
    if (status === "won") {
      ((enabled) => {
        if (enabled) {
          if (Capacitor.getPlatform() !== "ios") {
            if (IS_ANDROID) {
              Haptics.vibrate({
                duration: 40,
              }).catch(() => {});
              setTimeout(
                () =>
                  Haptics.vibrate({
                    duration: 140,
                  }).catch(() => {}),
                120,
              );
              return;
            }
            Haptics.notification({
              type: NotificationType.Success,
            }).catch(() => {});
            return;
          }
          WinHaptics.play().catch(() =>
            Haptics.notification({
              type: NotificationType.Success,
            }).catch(() => {}),
          );
        }
      })(prefs.haptics);
    } else {
      ((enabled) => {
        if (enabled) {
          if (IS_ANDROID) {
            Haptics.vibrate({
              duration: 25,
            }).catch(() => {});
          } else {
            Haptics.impact({
              style: ImpactStyle.Light,
            }).catch(() => {});
          }
        }
      })(prefs.haptics);
    }
    if (state.mode === "daily") {
      ((gameId, countries) => {
        const saved = readJSON(`${gameId}Guesses`) || {};
        writeJSON(`${gameId}Guesses`, {
          ...saved,
          day: TODAY,
          countries,
        });
      })(
        state.game,
        state.guesses.map((guess) => guess.n),
      );
    }
    if (status !== "playing") {
      recordResult(state);
      setCanDismissResult(false);
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = setTimeout(() => setCanDismissResult(true), 1500);
    } else {
      if (state.guesses.length === 3) {
        if (!localStorage.getItem("gg_notif_prompted")) {
          (async () => {
            if ((await getNotificationPermission()) === "prompt") {
              clearTimeout(notifPromptTimerRef.current);
              notifPromptTimerRef.current = setTimeout(() => setShowNotifPrompt(true), 700);
            }
          })();
        }
      }
    }
    setGame({
      ...state,
    });
  }
  /** Show the answer on screen so it can be typed in. The round keeps going. */
  function revealAnswer() {
    setShowRevealConfirm(false);
    setGame((prev) => (prev && prev.status === "playing" ? { ...prev, revealed: true } : prev));
  }
  function submitInput() {
    const state = game;
    if (!state) {
      return;
    }
    const matches = searchCountries(
      state.input,
      state.guesses.map((guess) => guess.n),
    );
    if (matches[0]) {
      submitGuess(matches[0].properties.NAME);
    } else if (state.input.trim()) {
      submitGuess(state.input);
    }
  }
  function closeOverlay() {
    if (closing) {
      return;
    }
    const close = () => {
      setOverlay(null);
      setGame(null);
      setShowHowToPlay(false);
      setClosing(false);
    };
    if (prefs.anim) {
      setClosing(true);
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(close, 220);
    } else {
      close();
    }
  }
  useEffect(() => {
    const syncViewport = () => {
      if (window.innerHeight) {
        document.documentElement.style.setProperty("--gg-h", `${window.innerHeight}px`);
      }
      if (window.innerWidth) {
        setViewportWidth(window.innerWidth);
      }
    };
    syncViewport();
    window.addEventListener("resize", syncViewport);
    const timer = setTimeout(syncViewport, 300);
    return () => {
      window.removeEventListener("resize", syncViewport);
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    const screenName = overlay ? overlay.name : tab;
    if (analyticsEnabled) {
      FirebaseAnalytics.setCurrentScreen({
        screenName: screenName,
        screenClassOverride: screenName,
      }).catch(() => {});
    }
  }, [tab, overlay]);
  useEffect(() => {
    (() => {
      const winLog = readJSON("gg_win_log") || {};
      const archive = loadArchive();
      let changed = false;
      for (const day of Object.keys(winLog)) {
        for (const gameId of winLog[day]) {
          const key = archiveKey(day, gameId);
          if (!archive[key]) {
            archive[key] = {
              n: 0,
              d: 1,
            };
            changed = true;
          }
        }
      }
      if (changed) {
        writeJSON("gg_archive", archive);
      }
    })();
  }, []);
  useEffect(() => {
    const checkDayChange = () => {
      if (getLocalDateString() !== TODAY) {
        window.location.reload();
      }
    };
    document.addEventListener("visibilitychange", checkDayChange);
    const timer = setInterval(checkDayChange, 60000);
    return () => {
      document.removeEventListener("visibilitychange", checkDayChange);
      clearInterval(timer);
    };
  }, []);
  const backHandlerRef = useRef(() => {});
  function requestHint() {
    const state = game;
    if (state && state.status === "playing") {
      if (state.hintN >= 3) {
        showToast("That’s all the hints for this one!");
      } else {
        setShowHintModal(true);
      }
    }
  }
  function unlockHint() {
    setGame((prev) => {
      if (prev) {
        return {
          ...prev,
          hintN: Math.min(3, prev.hintN + 1),
        };
      }
      return prev;
    });
    logEvent(
      "hint_unlocked",
      game
        ? {
            game: game.game,
            mode: game.mode,
          }
        : undefined,
    );
    showToast("Hint unlocked! 💡");
  }
  async function shareText(text, toastMessage) {
    logEvent("share");
    try {
      if ((await Share.canShare()).value) {
        try {
          await Share.share({
            text: text,
          });
        } catch {}
        return;
      }
    } catch {}
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      showToast(toastMessage);
    } catch {
      showToast(toastMessage);
    }
  }
  backHandlerRef.current = () => {
    if (showFact) {
      setShowFact(false);
      return;
    }
    if (showRatePrompt) {
      setShowRatePrompt(false);
      return;
    }
    if (showNotifPrompt) {
      dismissNotifPrompt();
      return;
    }
    if (showHintModal) {
      setShowHintModal(false);
      return;
    }
    if (showHowToPlay) {
      setShowHowToPlay(false);
      return;
    }
    if (showRevealConfirm) {
      setShowRevealConfirm(false);
      return;
    }
    if (markDraft) {
      setMarkDraft(null);
      return;
    }
    if (addStatsDraft) {
      setAddStatsDraft(null);
      return;
    }
    if (showResetConfirm) {
      setShowResetConfirm(false);
      return;
    }
    if (showLanguage) {
      setShowLanguage(false);
      return;
    }
    if (archiveSheet) {
      setArchiveSheet(null);
      return;
    }
    const state = game;
    if (state && state.status !== "playing" && !state.dismissed && canDismissResult) {
      state.dismissed = true;
      setGame({
        ...state,
      });
      return;
    }
    if (overlay) {
      closeOverlay();
    } else if (tab === "home") {
      CapacitorApp.exitApp().catch(() => {});
    } else {
      setTab("home");
    }
  };
  useEffect(() => {
    let listener;
    (async () => {
      try {
        listener = await CapacitorApp.addListener("backButton", () => backHandlerRef.current());
      } catch {}
    })();
    return () => {
      if (listener) {
        listener.remove();
      }
    };
  }, []);
  useEffect(() => {
    const state = game;
    if (state && state.status === "playing") {
      if (!(state.guesses.length === 0 && state.hintN === 0)) {
        if (state.mode === "practice") {
          ((gameId, session) => {
            const sessions = readJSON("gg_practice_sess") || {};
            sessions[gameId] = session;
            writeJSON("gg_practice_sess", sessions);
          })(state.game, {
            target: state.target.properties.NAME,
            guesses: state.guesses.map((guess) => guess.n),
            hintN: state.hintN,
          });
        } else if (state.mode === "daily") {
          if (state.hintN > 0) {
            ((gameId, hintN) => {
              const all = readJSON("gg_daily_hints") || {};
              all[gameId] = {
                day: TODAY,
                hintN: hintN,
              };
              writeJSON("gg_daily_hints", all);
            })(state.game, state.hintN);
          }
        } else if (state.mode === "archive" && state.archKey) {
          ((key, recs, hintN = 0) => {
            const progress = loadArchiveProgress();
            progress[key] = {
              recs,
              hintN: hintN,
            };
            writeJSON("gg_archive_prog", progress);
          })(
            state.archKey,
            state.guesses.map((guess) => guess.n),
            state.hintN,
          );
        }
      }
    }
  }, [
    game ? `${game.mode}·${game.guesses.length}·${game.hintN}·${game.target.properties.NAME}` : "",
  ]);
  const dailyStatus = useMemo(() => {
    const result = {};
    GAME_IDS.forEach((gameId) => {
      const status = getDailyStatus(gameId);
      result[gameId] = {
        done: status.done,
        n: status.n,
        tries: status.tries,
      };
    });
    return result;
  }, [tab, overlay, game && game.status, splashStage]);
  const streak = getCurrentStreak();
  const now = new Date();
  const solvedCount = GAME_IDS.filter((gameId) => dailyStatus[gameId].done).length;
  const unsolvedNames = GAME_IDS.filter((gameId) => !dailyStatus[gameId].done).map(
    (gameId) => GAME_NAMES[gameId],
  );
  const streakMessage =
    unsolvedNames.length === 0
      ? "All three solved — see you tomorrow! 🌟"
      : `${solvedCount} of 3 solved — ${unsolvedNames.join(" & ")} left to keep the streak.`;
  const progressMessage = [
    "Fresh puzzles just dropped.",
    "Nice start — keep going.",
    "Almost there — one to go.",
    "Clean sweep. World tour complete!",
  ][solvedCount];
  const todaysFact = GEO_FACTS[getDailyNumber() % GEO_FACTS.length];
  useEffect(() => {
    if (overlay || tab !== "home" || solvedCount !== 3 || splashStage > 0) {
      return;
    }
    if (localStorage.getItem("gg_fact_seen") === TODAY) {
      return;
    }
    const timer = setTimeout(() => {
      try {
        localStorage.setItem("gg_fact_seen", TODAY);
      } catch {}
      setShowFact(true);
    }, 450);
    return () => clearTimeout(timer);
  }, [tab, overlay, solvedCount, splashStage]);
  const stats = useMemo(() => {
    const per = {};
    GAME_IDS.forEach((gameId) => {
      const daily = loadStats(gameId);
      const archive = ((gameId) => {
        const all = loadArchive();
        const usedGuesses = Object.keys(all)
          .filter((key) => key.endsWith(`-${gameId}`) && !all[key].d)
          .map((key) => all[key].n);
        return {
          gamesPlayed: usedGuesses.length,
          gamesWon: usedGuesses.length,
          usedGuesses,
        };
      })(gameId);
      per[gameId] = {
        ...daily,
        gamesPlayed: daily.gamesPlayed + archive.gamesPlayed,
        gamesWon: daily.gamesWon + archive.gamesWon,
        usedGuesses: [...daily.usedGuesses, ...archive.usedGuesses],
      };
    });
    const played = GAME_IDS.reduce((acc, item) => acc + per[item].gamesPlayed, 0);
    const won = GAME_IDS.reduce((acc, item) => acc + per[item].gamesWon, 0);
    const practice = {};
    GAME_IDS.forEach((gameId) => {
      practice[gameId] = loadPracticeStats(gameId);
    });
    const pPlayed = GAME_IDS.reduce((acc, item) => acc + practice[item].gamesPlayed, 0);
    const pWon = GAME_IDS.reduce((acc, item) => acc + practice[item].gamesWon, 0);
    return {
      per,
      played,
      won,
      rate: played ? `${Math.round((won / played) * 100)}%` : "—",
      practice,
      pPlayed,
      pWon,
      pRate: pPlayed ? `${Math.round((pWon / pPlayed) * 100)}%` : "—",
    };
  }, [
    tab,
    overlay,
    game && game.status,
    showResetConfirm,
    addStatsDraft === null,
    markDraft === null,
  ]);
  const sectionLabelStyle = {
    fontSize: 11,
    fontWeight: 900,
    letterSpacing: "1.6px",
    color: colors.sub,
  };
  const cardStyle = {
    background: colors.card,
    border: `1.5px solid ${colors.line}`,
    boxShadow: `0 3px 0 ${colors.line}`,
    borderRadius: 24,
  };
  const headingStyle = (fontSize) => ({
    fontFamily: "'Baloo 2',sans-serif",
    fontSize,
    fontWeight: 800,
  });
  const sheetStyle = {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    background: colors.card,
    borderRadius: "30px 30px 0 0",
    padding: "14px 22px 30px",
    animation: anim ? "rise .38s cubic-bezier(.2,1.1,.3,1) both" : "none",
    boxShadow: "0 -12px 40px rgba(0,0,0,.2)",
  };
  const backdropStyle = {
    position: "absolute",
    inset: 0,
    background: "rgba(22,17,34,.45)",
    animation: anim ? "fade .3s ease both" : "none",
  };
  const sheetHandle = (
    <div
      style={{
        width: 42,
        height: 5,
        borderRadius: 99,
        background: colors.line,
        margin: "0 auto 14px",
      }}
    />
  );
  const buttonStyle = (background, shadow) => ({
    border: "none",
    cursor: "pointer",
    fontFamily: "'Nunito',sans-serif",
    fontWeight: 900,
    color: "#fff",
    background,
    boxShadow: `0 4px 0 ${shadow}`,
    borderRadius: 16,
    "--hb": shadow,
  });
  const HEADER_TOP = "calc(env(safe-area-inset-top, 24px) + 34px)";
  const activeGame = game;
  const themeColor = activeGame ? GAME_COLORS[activeGame.game] : accent;
  const themeShadow = shadeColor(themeColor, 0.74);
  const themeTint = `${themeColor}1F`;
  const isPlaying = !!activeGame && activeGame.status === "playing";
  const suggestions =
    activeGame && isPlaying
      ? searchCountries(
          activeGame.input,
          activeGame.guesses.map((guess) => guess.n),
        )
      : [];
  function renderArchiveScreen() {
    const monthStart = new Date(now.getFullYear(), now.getMonth() + archiveMonthOffset, 1);
    const month = monthStart.getMonth();
    const year = monthStart.getFullYear();
    const monthShort = monthStart.toLocaleString("en-US", {
      month: "short",
    });
    const firstWeekday = monthStart.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const archive = loadArchive();
    const progress = loadArchiveProgress();
    const launchDate = new Date(2022, 7, 1);
    const canGoBack = new Date(year, month - 1, 1) >= launchDate;
    const gameColor = GAME_COLORS[archiveGame];
    const cellBase = {
      height: 40,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 13,
      fontSize: 13,
      fontWeight: 800,
      cursor: "pointer",
    };
    const cells = [];
    for (let day = 0; day < firstWeekday; day++) {
      cells.push({
        txt: "",
        st: {},
        onTap: () => {},
      });
    }
    const todayDate = now.getDate();
    let solvedDays = 0;
    let waitingDays = 0;
    for (let dayOfMonth = 1; dayOfMonth <= daysInMonth; dayOfMonth++) {
      const day = `${year}-${String(month + 1).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`;
      const isToday = archiveMonthOffset === 0 && dayOfMonth === todayDate;
      const isLocked = (archiveMonthOffset === 0 && dayOfMonth > todayDate) || day < "2022-08-01";
      const key = archiveKey(day, archiveGame);
      let cellState;
      let cellStyle;
      let guessCount = 0;
      if (isLocked) {
        cellState = "future";
      } else if (isToday) {
        cellState = dailyStatus[archiveGame].done ? "won" : "miss";
      } else if (archive[key]) {
        cellState = "won";
        guessCount = archive[key].n;
      } else {
        cellState = progress[key] ? "prog" : "miss";
      }
      if (!isLocked) {
        if (cellState === "won") {
          solvedDays++;
        } else {
          waitingDays++;
        }
      }
      cellStyle =
        cellState === "won"
          ? {
              ...cellBase,
              background: gameColor,
              color: "#fff",
              boxShadow: `0 2px 0 ${shadeColor(gameColor, 0.74)}`,
            }
          : cellState === "prog"
            ? {
                ...cellBase,
                background: `${gameColor}14`,
                border: `2px dashed ${gameColor}`,
                color: gameColor,
                fontWeight: 900,
              }
            : cellState === "future"
              ? {
                  ...cellBase,
                  color: colors.line,
                  cursor: "default",
                }
              : {
                  ...cellBase,
                  border: `1.5px solid ${colors.line}`,
                  color: colors.sub,
                };
      if (isToday) {
        cellStyle = {
          ...cellStyle,
          boxShadow: `0 0 0 2.5px ${gameColor}`,
        };
      }
      const label = `${monthShort} ${dayOfMonth}`;
      const onTap = isLocked
        ? () => showToast("No time travel — come back soon! ⏳")
        : isToday
          ? () => startGame(archiveGame, "daily")
          : cellState === "prog"
            ? () =>
                setArchiveSheet({
                  mode: "prog",
                  key: key,
                  game: archiveGame,
                  label,
                  day,
                  recs: progress[key].recs,
                })
            : cellState === "won"
              ? () =>
                  setArchiveSheet({
                    mode: "won",
                    key: key,
                    game: archiveGame,
                    label,
                    day,
                    n: guessCount || (isToday ? dailyStatus[archiveGame].n : 0),
                  })
              : () =>
                  setArchiveSheet({
                    mode: "new",
                    key: key,
                    game: archiveGame,
                    label,
                    day,
                  });
      cells.push({
        txt: String(dayOfMonth),
        st: cellStyle,
        onTap,
      });
    }
    const isPushed = !(!overlay || overlay.name !== "archive");
    return (
      <div
        style={{
          height: "100%",
          display: "flex",
          flexDirection: "column",
          animation:
            closing && isPushed ? "pushout .22s ease both" : anim ? "screenin .3s both" : "none",
        }}
      >
        <div
          style={{
            padding: `${HEADER_TOP} 20px 0`,
            display: "flex",
            alignItems: "center",
            gap: 12,
          }}
        >
          {isPushed && (
            <button
              className="pa2"
              onClick={closeOverlay}
              style={{
                width: 40,
                height: 40,
                borderRadius: 14,
                background: colors.card,
                border: `1.5px solid ${colors.line}`,
                boxShadow: `0 2px 0 ${colors.line}`,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: colors.ink,
                flexShrink: 0,
              }}
            >
              <BackIcon color={colors.ink} />
            </button>
          )}
          <div style={headingStyle(30)}>Archive</div>
        </div>
        <div
          className="gg-scroll"
          style={{
            flex: 1,
            overflow: "auto",
            padding: "8px 20px 130px",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: 8,
            }}
          >
            {GAME_IDS.map((gameId) => {
              const selected = archiveGame === gameId;
              const color = GAME_COLORS[gameId];
              return (
                <button
                  key={gameId}
                  onClick={() => setArchiveGame(gameId)}
                  style={{
                    border: `1.5px solid ${selected ? color : colors.line}`,
                    cursor: "pointer",
                    fontFamily: "'Nunito',sans-serif",
                    fontSize: 13,
                    fontWeight: 900,
                    padding: "9px 16px",
                    borderRadius: 999,
                    background: selected ? color : colors.card,
                    color: selected ? "#fff" : colors.sub,
                    transition: "all .2s",
                  }}
                >
                  {GAME_NAMES[gameId]}
                </button>
              );
            })}
          </div>
          <div
            style={{
              ...cardStyle,
              marginTop: 14,
              padding: 16,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <button
                className="pa1"
                onClick={() => canGoBack && setArchiveMonthOffset(archiveMonthOffset - 1)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 12,
                  border: "none",
                  cursor: canGoBack ? "pointer" : "default",
                  background: colors.card2,
                  color: canGoBack ? colors.ink : colors.line,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg width={14} height={14}>
                  <path
                    d="M9 2.5 L4.5 7 L9 11.5"
                    fill="none"
                    stroke="currentColor"
                    style={{
                      strokeWidth: 2.2,
                      strokeLinecap: "round",
                      strokeLinejoin: "round",
                    }}
                  />
                </svg>
              </button>
              <div
                style={{
                  flex: 1,
                  textAlign: "center",
                  ...headingStyle(17),
                }}
              >
                {monthStart.toLocaleString("en-US", {
                  month: "long",
                })}{" "}
                {year}
              </div>
              <button
                onClick={() =>
                  archiveMonthOffset < 0 && setArchiveMonthOffset(archiveMonthOffset + 1)
                }
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 12,
                  border: "none",
                  cursor: archiveMonthOffset < 0 ? "pointer" : "default",
                  background: colors.card2,
                  color: archiveMonthOffset < 0 ? colors.ink : colors.line,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg width={14} height={14}>
                  <path
                    d="M5 2.5 L9.5 7 L5 11.5"
                    fill="none"
                    stroke="currentColor"
                    style={{
                      strokeWidth: 2.2,
                      strokeLinecap: "round",
                      strokeLinejoin: "round",
                    }}
                  />
                </svg>
              </button>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(7,1fr)",
                gap: 6,
                marginTop: 14,
              }}
            >
              {["S", "M", "T", "W", "T", "F", "S"].map((item, index) => (
                <div
                  key={index}
                  style={{
                    textAlign: "center",
                    fontSize: 10.5,
                    fontWeight: 900,
                    color: colors.sub,
                  }}
                >
                  {item}
                </div>
              ))}
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(7,1fr)",
                gap: 6,
                marginTop: 8,
              }}
            >
              {cells.map((cell, index) => (
                <div key={index} onClick={cell.onTap} style={cell.st}>
                  {cell.txt}
                </div>
              ))}
            </div>
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              gap: 16,
              marginTop: 14,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 11.5,
                fontWeight: 800,
                color: colors.sub,
              }}
            >
              <div
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 4,
                  background: gameColor,
                }}
              />
              <span>Solved</span>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 11.5,
                fontWeight: 800,
                color: colors.sub,
              }}
            >
              <div
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 4,
                  background: `${gameColor}14`,
                  border: `1.5px dashed ${gameColor}`,
                }}
              />
              <span>In progress</span>
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 11.5,
                fontWeight: 800,
                color: colors.sub,
              }}
            >
              <div
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: 4,
                  border: `1.5px solid ${colors.line}`,
                }}
              />
              <span>Waiting</span>
            </div>
          </div>
          <div
            style={{
              marginTop: 14,
              background: colors.card2,
              borderRadius: 18,
              padding: 14,
              textAlign: "center",
              fontSize: 13,
              fontWeight: 800,
              color: colors.sub,
            }}
          >
            {solvedDays} of {solvedDays + waitingDays} days solved
            {waitingDays > 0 ? ` — ${waitingDays} waiting for you` : " — perfect month! 🎉"}
          </div>
          <div style={{ display: "flex", justifyContent: "center", marginTop: 6 }}>
            <button
              onClick={openMarkSolved}
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                fontFamily: "'Nunito',sans-serif",
                fontSize: 12.5,
                fontWeight: 900,
                color: gameColor,
                padding: "8px 10px",
              }}
            >
              + Mark days as solved
            </button>
          </div>
        </div>
      </div>
    );
  }
  const renderTabIcon = (tabName) => {
    switch (tabName) {
      case "home":
        return (
          <svg width={22} height={22} viewBox="0 0 22 22">
            <path
              d="M3 9.8 A2 2 0 0 1 3.8 8.2 L9.8 3.6 A2 2 0 0 1 12.2 3.6 L18.2 8.2 A2 2 0 0 1 19 9.8 V17 A2.5 2.5 0 0 1 16.5 19.5 H13.8 V15 A2.8 2.8 0 0 0 8.2 15 V19.5 H5.5 A2.5 2.5 0 0 1 3 17 Z"
              fill="currentColor"
            />
          </svg>
        );
      case "archive":
        return (
          <svg width={22} height={22} viewBox="0 0 22 22">
            <path
              d="M2.5 8.5 V16 A3.5 3.5 0 0 0 6 19.5 H16 A3.5 3.5 0 0 0 19.5 16 V8.5 Z"
              fill="currentColor"
            />
            <path
              d="M6 4.5 A3.5 3.5 0 0 0 2.5 8 V8.5 H19.5 V8 A3.5 3.5 0 0 0 16 4.5 Z"
              fill="currentColor"
              style={{
                opacity: 0.45,
              }}
            />
            <path
              d="M7 2.8 V6.2 M15 2.8 V6.2"
              stroke="currentColor"
              style={{
                strokeWidth: 2.2,
                strokeLinecap: "round",
              }}
              fill="none"
            />
          </svg>
        );
      case "stats":
        return (
          <svg width={22} height={22}>
            <rect x={3} y={11} width={4.4} height={8} rx={1.6} fill="currentColor" />
            <rect x={8.9} y={5} width={4.4} height={14} rx={1.6} fill="currentColor" />
            <rect x={14.8} y={8.5} width={4.4} height={10.5} rx={1.6} fill="currentColor" />
          </svg>
        );
      case "awards":
        return (
          <svg width={22} height={22} viewBox="0 0 22 22">
            <path
              d="M7.2 12.9 L5.8 19 A.7 .7 0 0 0 6.85 19.75 L11 17.4 L15.15 19.75 A.7 .7 0 0 0 16.2 19 L14.8 12.9 Z"
              fill="currentColor"
              style={{
                opacity: 0.45,
              }}
            />
            <circle cx={11} cy={8} r={6} fill="currentColor" />
            <path
              d="M11 4.9 L11.95 6.8 L14.05 7.1 L12.5 8.55 L12.9 10.6 L11 9.6 L9.1 10.6 L9.5 8.55 L7.95 7.1 L10.05 6.8 Z"
              fill={colors.card}
            />
          </svg>
        );
      default:
        return (
          <svg width={22} height={22}>
            <path
              d="M3 6 H19 M3 11.5 H19 M3 17 H19"
              stroke="currentColor"
              style={{
                strokeWidth: 2.2,
                strokeLinecap: "round",
              }}
              fill="none"
            />
            <circle
              cx={8.5}
              cy={6}
              r={2.6}
              fill={colors.card}
              stroke="currentColor"
              style={{
                strokeWidth: 2.2,
              }}
            />
            <circle
              cx={14.5}
              cy={11.5}
              r={2.6}
              fill={colors.card}
              stroke="currentColor"
              style={{
                strokeWidth: 2.2,
              }}
            />
            <circle
              cx={7}
              cy={17}
              r={2.6}
              fill={colors.card}
              stroke="currentColor"
              style={{
                strokeWidth: 2.2,
              }}
            />
          </svg>
        );
    }
  };
  const onMainTabs = !overlay;
  return (
    <div
      style={{
        height: "var(--gg-h, 100vh)",
        maxWidth,
        margin: "0 auto",
        boxSizing: "border-box",
        borderLeft: isWide ? `1.5px solid ${colors.line}` : "none",
        borderRight: isWide ? `1.5px solid ${colors.line}` : "none",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
        background: colors.bg,
        color: colors.ink,
        fontFamily: "'Nunito',system-ui,sans-serif",
        transition: "background .3s,color .3s",
      }}
    >
      {/* ── Main tabs (Home / Archive / Stats / Awards / Settings) ── */}
      {onMainTabs && (
        <div
          className="gg-scroll"
          style={{
            height: "100%",
            overflowY: tab === "archive" ? "hidden" : "auto",
          }}
        >
          {/* ── Home tab: streak, today's three puzzles, geo fact ── */}
          {tab === "home" && (
            <div
              style={{
                padding: `${HEADER_TOP} 20px 130px`,
                animation: anim ? "screenin .3s cubic-bezier(.2,.8,.3,1) both" : "none",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                }}
              >
                <span
                  style={{
                    fontFamily: "'Baloo 2',sans-serif",
                    fontSize: 26,
                    fontWeight: 800,
                    lineHeight: 1,
                    color: accent,
                    letterSpacing: ".2px",
                  }}
                >
                  GeoGuru
                </span>
                {(() => {
                  const hasStreak = streak > 0;
                  const allDone = solvedCount === 3;
                  return (
                    <div
                      className="pa2"
                      onClick={() => setTab("stats")}
                      role="button"
                      title={
                        allDone
                          ? "Today is locked in — come back tomorrow!"
                          : hasStreak
                            ? `Solve all three today to keep your ${streak}-day streak`
                            : "Solve all three dailies to start a streak"
                      }
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 7,
                        cursor: "pointer",
                        flexShrink: 0,
                        borderRadius: 999,
                        padding: "6px 13px 6px 10px",
                        background: hasStreak
                          ? `linear-gradient(135deg,${accent},${shadeColor(accent, 0.78)})`
                          : colors.card2,
                        border: `1.5px solid ${hasStreak ? shadeColor(accent, 0.86) : colors.line}`,
                        boxShadow: hasStreak
                          ? `0 3px 0 ${shadeColor(accent, 0.68)}` +
                            (allDone && anim ? `, 0 0 14px ${accent}66` : "")
                          : `0 3px 0 ${colors.line}`,
                        transition: "all .3s",
                      }}
                    >
                      <svg
                        width={17}
                        height={17}
                        viewBox="0 0 24 24"
                        style={{
                          display: "block",
                          animation: anim
                            ? allDone
                              ? "flick 1.6s ease-in-out infinite"
                              : hasStreak
                                ? "pulse 2.4s ease-in-out infinite"
                                : "none"
                            : "none",
                        }}
                      >
                        <path
                          d="M12 2C13.5 5 17 7.5 17 12.5A5 5 0 0 1 7 12.5C7 10.5 8.2 9 9.2 7.8C9.6 9.3 10.4 10.2 11.4 10.4C10.6 7.8 11 5 12 2Z"
                          fill={hasStreak ? "#FFFFFF" : colors.sub}
                          opacity={hasStreak ? 1 : 0.55}
                        />
                        {hasStreak && (
                          <path
                            d="M12 13.2C12.7 14.4 14 15.4 14 16.8A2 2 0 0 1 10 16.8C10 15.6 11.2 14.6 12 13.2Z"
                            fill={accent}
                          />
                        )}
                      </svg>
                      <span
                        style={{
                          fontFamily: "'Baloo 2',sans-serif",
                          fontSize: 16,
                          fontWeight: 800,
                          lineHeight: 1,
                          color: hasStreak ? "#fff" : colors.sub,
                        }}
                      >
                        {streak}
                        <span
                          style={{
                            fontFamily: "'Nunito',sans-serif",
                            fontSize: 10.5,
                            fontWeight: 900,
                            letterSpacing: ".4px",
                            marginLeft: 4,
                            opacity: 0.85,
                          }}
                        >
                          {streak === 1 ? "DAY" : "DAYS"}
                        </span>
                      </span>
                    </div>
                  );
                })()}
              </div>
              <div
                style={{
                  ...headingStyle(22),
                  lineHeight: 1.15,
                  marginTop: 14,
                }}
              >
                {progressMessage}
              </div>
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: colors.sub,
                  marginTop: 3,
                }}
              >
                {streakMessage}
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  marginTop: 12,
                }}
              >
                {GAME_IDS.map((gameId) => {
                  const done = dailyStatus[gameId].done;
                  const answer = done ? getTodaysAnswer(gameId) : null;
                  return (
                    <div
                      key={gameId}
                      style={{
                        flex: 1,
                        height: 56,
                        borderRadius: 14,
                        position: "relative",
                        border: `1.5px solid ${done ? `${GAME_COLORS[gameId]}55` : colors.line}`,
                        background: done ? `${GAME_COLORS[gameId]}14` : colors.card2,
                        boxShadow: done ? `0 2px 0 ${GAME_COLORS[gameId]}33` : "none",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        transition: "all .3s",
                      }}
                    >
                      <div
                        style={{
                          position: "absolute",
                          top: 5,
                          right: 6,
                          width: 6,
                          height: 6,
                          borderRadius: "50%",
                          background: GAME_COLORS[gameId],
                          opacity: 0.7,
                        }}
                      />
                      {done && answer ? (
                        <img
                          src={`${ASSET_BASE}/images/flags/${answer.properties.FLAG.toLowerCase()}.svg`}
                          alt={answer.properties.NAME}
                          title={answer.properties.NAME}
                          style={{
                            width: 44,
                            height: 30,
                            objectFit: "cover",
                            borderRadius: 6,
                            boxShadow: "0 1px 4px rgba(0,0,0,.25)",
                            animation: anim ? "pop .4s cubic-bezier(.2,1.6,.4,1) both" : "none",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 44,
                            height: 30,
                            borderRadius: 6,
                            border: `2px dashed ${colors.sub}66`,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: colors.sub,
                            fontFamily: "'Baloo 2',sans-serif",
                            fontSize: 17,
                            fontWeight: 800,
                            lineHeight: 1,
                          }}
                        >
                          ?
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div
                style={{
                  ...sectionLabelStyle,
                  margin: "18px 0 10px",
                }}
              >
                TODAY'S PUZZLES
              </div>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                {GAME_IDS.map((gameId) => {
                  const status = dailyStatus[gameId];
                  const color = GAME_COLORS[gameId];
                  return (
                    <div
                      key={gameId}
                      style={{
                        ...cardStyle,
                        padding: 15,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 14,
                        }}
                      >
                        <div
                          style={{
                            width: 54,
                            height: 54,
                            borderRadius: 18,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background: `${color}1F`,
                            flexShrink: 0,
                          }}
                        >
                          <img
                            src={`${ASSET_BASE}/images/${GAME_ICONS[gameId]}`}
                            alt=""
                            style={{
                              width: 38,
                              height: 38,
                              objectFit: "contain",
                            }}
                          />
                        </div>
                        <div
                          style={{
                            flex: 1,
                            minWidth: 0,
                          }}
                        >
                          <div
                            style={{
                              ...headingStyle(21),
                              lineHeight: 1.15,
                            }}
                          >
                            {GAME_NAMES[gameId]}
                          </div>
                          <div
                            style={{
                              fontSize: 12.5,
                              fontWeight: 600,
                              color: colors.sub,
                              marginTop: 2,
                            }}
                          >
                            {GAME_TAGLINES[gameId]}
                          </div>
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 900,
                            padding: "5px 10px",
                            borderRadius: 999,
                            background: status.done ? `${color}22` : colors.card2,
                            color: status.done || status.tries > 0 ? color : colors.sub,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {status.done
                            ? `✓ Solved in ${status.n}`
                            : status.tries > 0
                              ? status.tries + (status.tries === 1 ? " try in" : " tries in")
                              : "Not started"}
                        </div>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          gap: 10,
                          marginTop: 13,
                        }}
                      >
                        <button
                          className="pa3"
                          onClick={() => startGame(gameId, "daily")}
                          style={{
                            ...buttonStyle(color, shadeColor(color, 0.74)),
                            flex: 1,
                            fontSize: 14.5,
                            padding: "13px 10px",
                            transition: "transform .08s",
                          }}
                        >
                          {status.done ? "Recap" : status.tries > 0 ? "Continue" : "Play daily"}
                        </button>
                        <button
                          className="pa2"
                          onClick={() => startGame(gameId, "practice")}
                          style={{
                            flex: 1,
                            cursor: "pointer",
                            fontFamily: "'Nunito',sans-serif",
                            fontSize: 14.5,
                            fontWeight: 900,
                            color: color,
                            background: "transparent",
                            border: `2px solid ${color}55`,
                            borderRadius: 16,
                            padding: "12px 10px",
                          }}
                        >
                          Practice
                        </button>
                        <button
                          className="pa2"
                          title="Archive"
                          onClick={() => {
                            setArchiveGame(gameId);
                            setOverlay({
                              name: "archive",
                            });
                          }}
                          style={{
                            width: 48,
                            cursor: "pointer",
                            background: "transparent",
                            border: `2px solid ${colors.line}`,
                            borderRadius: 16,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: colors.sub,
                          }}
                        >
                          <svg width={20} height={20}>
                            <rect
                              x={2.5}
                              y={4}
                              width={15}
                              height={13.5}
                              rx={3}
                              fill="none"
                              stroke="currentColor"
                              style={{
                                strokeWidth: 2,
                              }}
                            />
                            <path
                              d="M6.5 2.5 V6 M13.5 2.5 V6 M2.5 8.5 H17.5"
                              stroke="currentColor"
                              style={{
                                strokeWidth: 2,
                                strokeLinecap: "round",
                              }}
                              fill="none"
                            />
                          </svg>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                style={{
                  marginTop: 18,
                  background: colors.card2,
                  borderRadius: 20,
                  padding: "16px 18px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 10.5,
                    fontWeight: 900,
                    letterSpacing: "1.4px",
                    color: colors.sub,
                  }}
                >
                  <svg width={14} height={14} viewBox="0 0 24 24">
                    <circle
                      cx={12}
                      cy={9.5}
                      r={5.5}
                      fill="none"
                      stroke="currentColor"
                      style={{
                        strokeWidth: 2,
                      }}
                    />
                    <path
                      d="M10 18h4 M10.5 21h3"
                      stroke="currentColor"
                      fill="none"
                      style={{
                        strokeWidth: 2,
                        strokeLinecap: "round",
                      }}
                    />
                  </svg>
                  <span>GEO FACT OF THE DAY</span>
                </div>
                {solvedCount === 3 ? (
                  <div
                    style={{
                      fontSize: 13.5,
                      fontWeight: 700,
                      marginTop: 6,
                      lineHeight: 1.45,
                    }}
                  >
                    {todaysFact}
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      marginTop: 8,
                    }}
                  >
                    <svg
                      width={18}
                      height={18}
                      viewBox="0 0 24 24"
                      style={{
                        flexShrink: 0,
                      }}
                    >
                      <rect
                        x={5}
                        y={10.5}
                        width={14}
                        height={9.5}
                        rx={2.5}
                        fill="none"
                        stroke={colors.sub}
                        style={{
                          strokeWidth: 2,
                        }}
                      />
                      <path
                        d="M8 10.5V7.5a4 4 0 0 1 8 0v3"
                        fill="none"
                        stroke={colors.sub}
                        style={{
                          strokeWidth: 2,
                          strokeLinecap: "round",
                        }}
                      />
                    </svg>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: colors.sub,
                        lineHeight: 1.45,
                      }}
                    >
                      Solve all three daily puzzles to unlock today's geo fact — {3 - solvedCount}{" "}
                      to go!
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
          {/* ── Stats tab: totals, guess histogram, per-game filter ── */}
          {tab === "stats" &&
            (() => {
              const isPractice = statsMode === "practice";
              const perGame = isPractice ? stats.practice : stats.per;
              const gamesPlayed = isPractice ? stats.pPlayed : stats.played;
              const gamesWon = isPractice ? stats.pWon : stats.won;
              const solveRate = isPractice ? stats.pRate : stats.rate;
              const selection =
                statsGame === "all"
                  ? {
                      gamesPlayed,
                      gamesWon,
                      usedGuesses: GAME_IDS.flatMap((gameId) => perGame[gameId].usedGuesses),
                      maxStreak: isPractice
                        ? 0
                        : Math.max(...GAME_IDS.map((gameId) => stats.per[gameId].maxStreak)),
                    }
                  : {
                      maxStreak: 0,
                      ...perGame[statsGame],
                    };
              const selectionColor = statsGame === "all" ? accent : GAME_COLORS[statsGame];
              const histogram = Array(10).fill(0);
              selection.usedGuesses.forEach((usedGuess) => {
                histogram[Math.min(Math.max(1, usedGuess), 10) - 1]++;
              });
              const histogramMax = Math.max(1, ...histogram);
              const tiles = isPractice
                ? [
                    {
                      v: String(gamesPlayed),
                      l: "Practice games",
                      icon: <Icon name="globe" size={20} color={GAME_COLORS.globle} />,
                      tint: `${GAME_COLORS.globle}1F`,
                    },
                    {
                      v: solveRate,
                      l: "Solve rate",
                      icon: <Icon name="target" size={20} color={GAME_COLORS.worldle} />,
                      tint: `${GAME_COLORS.worldle}1F`,
                    },
                  ]
                : [
                    {
                      v: String(gamesPlayed),
                      l: "Puzzles played",
                      icon: <Icon name="globe" size={20} color={GAME_COLORS.globle} />,
                      tint: `${GAME_COLORS.globle}1F`,
                    },
                    {
                      v: solveRate,
                      l: "Solve rate",
                      icon: <Icon name="target" size={20} color={GAME_COLORS.worldle} />,
                      tint: `${GAME_COLORS.worldle}1F`,
                    },
                    {
                      v: streak + (streak === 1 ? " day" : " days"),
                      l: "Current streak",
                      icon: <Icon name="flame" size={20} color="#F59E2B" />,
                      tint: "#F59E2B1F",
                    },
                    {
                      v: getBestStreak() + (getBestStreak() === 1 ? " day" : " days"),
                      l: "Best streak",
                      icon: <Icon name="trophy" size={20} color={GAME_COLORS.flagle} />,
                      tint: `${GAME_COLORS.flagle}1F`,
                    },
                  ];
              const avgGuesses = selection.usedGuesses.length
                ? (
                    Math.round(
                      (selection.usedGuesses.reduce((acc, usedGuess) => acc + usedGuess, 0) /
                        selection.usedGuesses.length) *
                        10,
                    ) / 10
                  ).toString()
                : "—";
              const summary = [
                {
                  v: String(selection.gamesPlayed),
                  l: "PLAYED",
                },
                {
                  v: selection.gamesPlayed
                    ? `${Math.round((selection.gamesWon / selection.gamesPlayed) * 100)}%`
                    : "—",
                  l: "WIN %",
                },
                {
                  v: avgGuesses,
                  l: "AVG GUESS",
                },
                ...(isPractice
                  ? []
                  : [
                      {
                        v: String(selection.maxStreak),
                        l: "BEST RUN",
                      },
                    ]),
              ];
              const pillStyle = (active, color) => ({
                border: `1.5px solid ${active ? color : colors.line}`,
                cursor: "pointer",
                fontFamily: "'Nunito',sans-serif",
                fontSize: 13,
                fontWeight: 900,
                padding: "9px 16px",
                borderRadius: 999,
                background: active ? color : colors.card,
                color: active ? "#fff" : colors.sub,
                transition: "all .2s",
              });
              return (
                <div
                  style={{
                    padding: `${HEADER_TOP} 20px 130px`,
                    animation: anim ? "screenin .3s both" : "none",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div style={headingStyle(30)}>Statistics</div>
                    <button
                      className="pa2"
                      onClick={() => {
                        const perGame = stats.per;
                        const best = getBestStreak();
                        shareText(
                          [
                            "🌍 My GeoGuru stats",
                            `🏆 ${stats.won} puzzles solved · 🎯 ${stats.rate} solve rate`,
                            `🔥 ${streak}-day streak · best ${best}`,
                            `${GAME_EMOJI.globle} ${GAME_NAMES.globle} ${perGame.globle.gamesWon} · ${GAME_EMOJI.worldle} ${GAME_NAMES.worldle} ${perGame.worldle.gamesWon} · ${GAME_EMOJI.flagle} ${GAME_NAMES.flagle} ${perGame.flagle.gamesWon}`,
                            SHARE_FOOTER,
                          ].join("\n"),
                          "Stats copied — ready to share 📋",
                        );
                      }}
                      style={{
                        ...buttonStyle(accent, shadeColor(accent, 0.74)),
                        display: "flex",
                        alignItems: "center",
                        gap: 7,
                        fontSize: 13,
                        borderRadius: 999,
                        padding: "9px 16px",
                      }}
                    >
                      <svg width={14} height={14} viewBox="0 0 20 20">
                        <path
                          d="M10 12.5 V2.5 M6 6 L10 2.2 L14 6"
                          fill="none"
                          stroke="currentColor"
                          style={{
                            strokeWidth: 2.2,
                            strokeLinecap: "round",
                            strokeLinejoin: "round",
                          }}
                        />
                        <path
                          d="M4 10 V15.5 A2 2 0 0 0 6 17.5 H14 A2 2 0 0 0 16 15.5 V10"
                          fill="none"
                          stroke="currentColor"
                          style={{
                            strokeWidth: 2.2,
                            strokeLinecap: "round",
                            strokeLinejoin: "round",
                          }}
                        />
                      </svg>
                      <span>Share</span>
                    </button>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      marginTop: 14,
                    }}
                  >
                    {["daily", "practice"].map((item) => (
                      <button
                        key={item}
                        onClick={() => setStatsMode(item)}
                        style={{
                          ...pillStyle(statsMode === item, accent),
                          flex: 1,
                        }}
                      >
                        {item === "daily" ? "Daily" : "Practice"}
                      </button>
                    ))}
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 12,
                      marginTop: 14,
                    }}
                  >
                    {tiles.map((item, index) => (
                      <div
                        key={index}
                        style={{
                          ...cardStyle,
                          borderRadius: 20,
                          padding: "14px 16px",
                        }}
                      >
                        <div
                          style={{
                            width: 34,
                            height: 34,
                            borderRadius: 12,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            background: item.tint,
                          }}
                        >
                          {item.icon}
                        </div>
                        <div
                          style={{
                            ...headingStyle(25),
                            marginTop: 10,
                          }}
                        >
                          {item.v}
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 800,
                            color: colors.sub,
                            letterSpacing: ".4px",
                            marginTop: 1,
                          }}
                        >
                          {item.l}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div
                    style={{
                      ...sectionLabelStyle,
                      margin: "24px 0 12px",
                    }}
                  >
                    BY GAME
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                    }}
                  >
                    {["all", ...GAME_IDS].map((item) => (
                      <button
                        key={item}
                        onClick={() => setStatsGame(item)}
                        style={pillStyle(
                          statsGame === item,
                          item === "all" ? accent : GAME_COLORS[item],
                        )}
                      >
                        {item === "all" ? "All" : GAME_NAMES[item]}
                      </button>
                    ))}
                  </div>
                  <div
                    style={{
                      ...cardStyle,
                      marginTop: 12,
                      padding: 18,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                      }}
                    >
                      {summary.map((item, index) => (
                        <div
                          key={index}
                          style={{
                            flex: 1,
                            textAlign: "center",
                            background: colors.card2,
                            borderRadius: 14,
                            padding: "10px 4px",
                          }}
                        >
                          <div
                            style={{
                              ...headingStyle(17),
                              color: selectionColor,
                            }}
                          >
                            {item.v}
                          </div>
                          <div
                            style={{
                              fontSize: 9.5,
                              fontWeight: 900,
                              letterSpacing: ".6px",
                              color: colors.sub,
                            }}
                          >
                            {item.l}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div
                      style={{
                        fontSize: 10.5,
                        fontWeight: 900,
                        letterSpacing: "1.4px",
                        color: colors.sub,
                        margin: "16px 0 10px",
                      }}
                    >
                      GUESS DISTRIBUTION
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: 7,
                      }}
                    >
                      {histogram.map((item, index) => (
                        <div
                          key={index}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <div
                            style={{
                              width: 22,
                              fontSize: 12,
                              fontWeight: 900,
                              color: colors.sub,
                              textAlign: "center",
                            }}
                          >
                            {index === 9 ? "10+" : index + 1}
                          </div>
                          <div
                            style={{
                              flex: 1,
                              height: 23,
                              borderRadius: 8,
                              background: colors.card2,
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                height: "100%",
                                width: `${Math.round((item / histogramMax) * 100)}%`,
                                minWidth: item > 0 ? 26 : 0,
                                background: selectionColor,
                                borderRadius: 8,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "flex-end",
                                paddingRight: 7,
                                color: "#fff",
                                fontSize: 11,
                                fontWeight: 900,
                                transition: "width .4s",
                              }}
                            >
                              {item > 0 ? item : ""}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      marginTop: 22,
                    }}
                  >
                    <button
                      onClick={() =>
                        setAddStatsDraft(
                          emptyStatsDraft(statsGame === "all" ? GAME_IDS[0] : statsGame),
                        )
                      }
                      style={{
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                        fontFamily: "'Nunito',sans-serif",
                        fontSize: 12.5,
                        fontWeight: 900,
                        color: themeColor,
                        padding: "6px 10px",
                      }}
                    >
                      + Add stats manually
                    </button>
                    <button
                      onClick={() => {
                        openMarkSolved();
                      }}
                      style={{
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                        fontFamily: "'Nunito',sans-serif",
                        fontSize: 12.5,
                        fontWeight: 900,
                        color: themeColor,
                        padding: "6px 10px",
                      }}
                    >
                      + Mark days as solved
                    </button>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      marginTop: 4,
                    }}
                  >
                    <button
                      onClick={() => setShowResetConfirm(true)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        background: "transparent",
                        border: "none",
                        cursor: "pointer",
                        fontFamily: "'Nunito',sans-serif",
                        fontSize: 12.5,
                        fontWeight: 900,
                        color: "#E5484D",
                        padding: "6px 10px",
                      }}
                    >
                      <svg width={13} height={13} viewBox="0 0 20 20">
                        <path
                          d="M3.5 5.5 H16.5 M8 5.5 V3.5 A1 1 0 0 1 9 2.5 H11 A1 1 0 0 1 12 3.5 V5.5 M5 5.5 L5.8 16 A1.5 1.5 0 0 0 7.3 17.5 H12.7 A1.5 1.5 0 0 0 14.2 16 L15 5.5"
                          fill="none"
                          stroke="currentColor"
                          style={{
                            strokeWidth: 1.8,
                            strokeLinecap: "round",
                            strokeLinejoin: "round",
                          }}
                        />
                      </svg>
                      <span>
                        {statsMode === "daily"
                          ? "Reset daily statistics"
                          : "Reset practice statistics"}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })()}
          {/* ── Awards tab: achievements and countries discovered ── */}
          {tab === "awards" &&
            (() => {
              const achievements = (() => {
                const daily = {
                  globle: loadStats("globle"),
                  worldle: loadStats("worldle"),
                  flagle: loadStats("flagle"),
                };
                const totalWins = GAME_IDS.reduce((acc, item) => acc + daily[item].gamesWon, 0);
                const stored = readJSON("gg_win_log") || {};
                const winsThisWeek = Object.keys(stored)
                  .filter((key) => daysBetween(key, TODAY) < 7)
                  .reduce((acc, key) => acc + stored[key].length, 0);
                const archive = loadArchive();
                const perMonth = {};
                for (const key of Object.keys(archive)) {
                  const month = key.slice(0, 7);
                  perMonth[month] = (perMonth[month] || 0) + 1;
                }
                const bestMonth = Math.max(0, ...Object.values(perMonth));
                const defs = [
                  {
                    id: "first",
                    e: "globe",
                    n: "First Steps",
                    d: "Solve your first daily puzzle",
                    p: Math.min(1, totalWins),
                    t: 1,
                  },
                  {
                    id: "fire",
                    e: "flame",
                    n: "On Fire",
                    d: "Reach a 7-day streak",
                    p: Math.min(7, getBestStreak()),
                    t: 7,
                  },
                  {
                    id: "unstop",
                    e: "flame",
                    n: "Unstoppable",
                    d: "Reach a 30-day streak",
                    p: Math.min(30, getBestStreak()),
                    t: 30,
                  },
                  {
                    id: "vexi",
                    e: "flag",
                    n: "Vexillologist",
                    d: `Solve ${GAME_NAMES.flagle} 25 times`,
                    p: Math.min(25, daily.flagle.gamesWon),
                    t: 25,
                  },
                  {
                    id: "globet",
                    e: "globe",
                    n: "Globetrotter",
                    d: `Solve ${GAME_NAMES.globle} 25 times`,
                    p: Math.min(25, daily.globle.gamesWon),
                    t: 25,
                  },
                  {
                    id: "hat",
                    e: "star",
                    n: "Hat Trick",
                    d: "Solve all three dailies in one day",
                    p: GAME_IDS.every((gameId) => daily[gameId].lastWin === TODAY)
                      ? 1
                      : Math.max(
                          0,
                          ...Object.values(stored).map((value) => {
                            if (value.length === 3) {
                              return 1;
                            }
                            return 0;
                          }),
                        ),
                    t: 1,
                  },
                  {
                    id: "sharp",
                    e: "target",
                    n: "Sharpshooter",
                    d: "Solve a daily in 3 guesses or fewer",
                    p: GAME_IDS.some((gameId) =>
                      daily[gameId].usedGuesses.some((usedGuess) => usedGuess <= 3),
                    )
                      ? 1
                      : 0,
                    t: 1,
                  },
                  {
                    id: "lucky",
                    e: "sun",
                    n: "Lucky Strike",
                    d: `Solve ${GAME_NAMES.worldle} on the very first guess`,
                    p: daily.worldle.usedGuesses.includes(1) ? 1 : 0,
                    t: 1,
                  },
                  {
                    id: "coll",
                    e: "check",
                    n: "World Collector",
                    d: "Discover 50 different countries",
                    p: Math.min(50, getDiscoveredCountries().length),
                    t: 50,
                  },
                  {
                    id: "master",
                    e: "moon",
                    n: "World Master",
                    d: "Discover 100 different countries",
                    p: Math.min(100, getDiscoveredCountries().length),
                    t: 100,
                  },
                  {
                    id: "expl",
                    e: "compass",
                    n: "Explorer",
                    d: "Solve 100 puzzles",
                    p: Math.min(100, totalWins),
                    t: 100,
                  },
                  {
                    id: "legend",
                    e: "trophy",
                    n: "Living Legend",
                    d: "Solve 500 puzzles",
                    p: Math.min(500, totalWins),
                    t: 500,
                  },
                  {
                    id: "carto",
                    e: "map",
                    n: "Cartographer",
                    d: `Solve ${GAME_NAMES.worldle} 50 times`,
                    p: Math.min(50, daily.worldle.gamesWon),
                    t: 50,
                  },
                  {
                    id: "time",
                    e: "calendar",
                    n: "Time Traveler",
                    d: "Clear a full archive month",
                    p: Math.min(28, bestMonth),
                    t: 28,
                  },
                  {
                    id: "arch",
                    e: "calendar",
                    n: "Archivist",
                    d: "Solve 50 puzzles from the archive",
                    p: Math.min(50, Object.keys(archive).filter((key) => !archive[key].d).length),
                    t: 50,
                  },
                  {
                    id: "week",
                    e: "trophy",
                    n: "Perfect Week",
                    d: "Solve all 21 dailies in one week",
                    p: Math.min(21, winsThisWeek),
                    t: 21,
                  },
                ];
                const unlocked = readJSON("gg_ach") || {};
                let changed = false;
                const list = defs.map((item) => {
                  const done = item.p >= item.t;
                  if (done && !unlocked[item.id]) {
                    unlocked[item.id] = TODAY;
                    changed = true;
                  }
                  return {
                    ...item,
                    done,
                    when: unlocked[item.id]
                      ? `Unlocked ${new Date(`${unlocked[item.id]}T12:00:00`).toLocaleDateString(
                          "en-US",
                          {
                            month: "short",
                            day: "numeric",
                          },
                        )}`
                      : "",
                  };
                });
                if (changed) {
                  writeJSON("gg_ach", unlocked);
                }
                return list;
              })();
              const earned = achievements.filter((item) => item.done);
              const locked = achievements.filter((item) => !item.done);
              const length = getDiscoveredCountries().length;
              const ringCircumference = 2 * Math.PI * 29;
              const strokeDasharray = `${((length / 195) * ringCircumference).toFixed(1)} ${ringCircumference.toFixed(1)}`;
              const badgeColor = (i) =>
                [GAME_COLORS.globle, GAME_COLORS.worldle, GAME_COLORS.flagle, accent][i % 4];
              const renderAchievement = (achievement, i) => (
                <div
                  key={achievement.id}
                  style={
                    achievement.done
                      ? {
                          background: colors.card,
                          border: `1.5px solid ${badgeColor(i)}55`,
                          boxShadow: `0 3px 0 ${badgeColor(i)}33`,
                          borderRadius: 20,
                          padding: 16,
                        }
                      : {
                          background: colors.card,
                          border: `1.5px solid ${colors.line}`,
                          borderRadius: 20,
                          padding: 16,
                        }
                  }
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      justifyContent: "space-between",
                    }}
                  >
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 14,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: `${badgeColor(i)}1F`,
                      }}
                    >
                      <Icon name={achievement.e} size={24} color={badgeColor(i)} />
                    </div>
                    {achievement.done && (
                      <svg width={20} height={20} viewBox="0 0 24 24">
                        <circle cx={12} cy={12} r={10} fill="#2EA860" />
                        <path
                          d="M7.5 12.5l3 3L16.5 9"
                          fill="none"
                          stroke="#fff"
                          style={{
                            strokeWidth: 2.4,
                            strokeLinecap: "round",
                            strokeLinejoin: "round",
                          }}
                        />
                      </svg>
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: 14,
                      fontWeight: 900,
                      marginTop: 10,
                    }}
                  >
                    {achievement.n}
                  </div>
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 600,
                      color: colors.sub,
                      marginTop: 3,
                      lineHeight: 1.4,
                    }}
                  >
                    {achievement.d}
                  </div>
                  {achievement.done ? (
                    <div
                      style={{
                        marginTop: 9,
                        fontSize: 11,
                        fontWeight: 900,
                        color: "#2EA860",
                      }}
                    >
                      {achievement.when}
                    </div>
                  ) : (
                    <div
                      style={{
                        marginTop: 10,
                      }}
                    >
                      <div
                        style={{
                          height: 7,
                          borderRadius: 99,
                          background: colors.card2,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            height: "100%",
                            width: `${Math.round((achievement.p / achievement.t) * 100)}%`,
                            background: badgeColor(i),
                            borderRadius: 99,
                            transition: "width .4s",
                          }}
                        />
                      </div>
                      <div
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          color: colors.sub,
                          marginTop: 5,
                        }}
                      >
                        {achievement.p} of {achievement.t}
                      </div>
                    </div>
                  )}
                </div>
              );
              return (
                <div
                  style={{
                    padding: `${HEADER_TOP} 20px 130px`,
                    animation: anim ? "screenin .3s both" : "none",
                  }}
                >
                  <div style={headingStyle(30)}>Achievements</div>
                  <div
                    style={{
                      ...cardStyle,
                      marginTop: 14,
                      padding: 18,
                      display: "flex",
                      alignItems: "center",
                      gap: 16,
                    }}
                  >
                    <div
                      style={{
                        position: "relative",
                        width: 68,
                        height: 68,
                        flexShrink: 0,
                      }}
                    >
                      <svg
                        width={68}
                        height={68}
                        viewBox="0 0 68 68"
                        style={{
                          transform: "rotate(-90deg)",
                        }}
                      >
                        <circle
                          cx={34}
                          cy={34}
                          r={29}
                          fill="none"
                          stroke={colors.card2}
                          style={{
                            strokeWidth: 8,
                          }}
                        />
                        <circle
                          cx={34}
                          cy={34}
                          r={29}
                          fill="none"
                          stroke={accent}
                          style={{
                            strokeWidth: 8,
                            strokeLinecap: "round",
                            transition: "stroke-dasharray .5s",
                          }}
                          strokeDasharray={strokeDasharray}
                        />
                      </svg>
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          ...headingStyle(16),
                          color: accent,
                        }}
                      >
                        {Math.round((length / 195) * 100)}%
                      </div>
                    </div>
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <div style={headingStyle(19)}>World discovered</div>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: colors.sub,
                          marginTop: 2,
                        }}
                      >
                        {length} of {195} countries solved
                      </div>
                      <div
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: colors.sub,
                          marginTop: 6,
                        }}
                      >
                        Every country you solve lights up your world map.
                      </div>
                    </div>
                  </div>
                  <div
                    style={{
                      ...sectionLabelStyle,
                      margin: "24px 0 12px",
                    }}
                  >
                    UNLOCKED · {earned.length}
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 12,
                    }}
                  >
                    {earned.map(renderAchievement)}
                  </div>
                  <div
                    style={{
                      ...sectionLabelStyle,
                      margin: "24px 0 12px",
                    }}
                  >
                    IN PROGRESS · {locked.length}
                  </div>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 12,
                    }}
                  >
                    {locked.map(renderAchievement)}
                  </div>
                </div>
              );
            })()}
          {/* ── Settings tab: appearance, sound, haptics, reminders, units, reset ── */}
          {tab === "settings" &&
            (() => {
              const rowStyle = {
                display: "flex",
                alignItems: "center",
                minHeight: 56,
                padding: "8px 16px",
                gap: 12,
              };
              const divider = (
                <div
                  style={{
                    height: 1.5,
                    background: colors.line,
                    marginLeft: 16,
                  }}
                />
              );
              const labelStyle = {
                background: colors.card,
                border: `1.5px solid ${colors.line}`,
                borderRadius: 22,
                overflow: "hidden",
              };
              const renderToggle = (key) => {
                const toggle = ((k) => {
                  const on = !!prefs[k];
                  return {
                    bg: on ? accent : colors.line,
                    knob: {
                      position: "absolute",
                      top: 3,
                      left: 3,
                      width: 22,
                      height: 22,
                      borderRadius: "50%",
                      background: "#fff",
                      boxShadow: "0 2px 4px rgba(0,0,0,.25)",
                      transition: "transform .22s cubic-bezier(.3,1.4,.4,1)",
                      transform: on ? "translateX(18px)" : "translateX(0)",
                    },
                    onTap: () =>
                      setPrefs({
                        ...prefs,
                        [k]: !on,
                      }),
                  };
                })(key);
                return (
                  <div
                    onClick={toggle.onTap}
                    role="switch"
                    aria-checked={!!prefs[key]}
                    style={{
                      width: 46,
                      height: 28,
                      borderRadius: 999,
                      position: "relative",
                      cursor: "pointer",
                      transition: "background .25s",
                      flexShrink: 0,
                      background: toggle.bg,
                    }}
                  >
                    <div style={toggle.knob} />
                  </div>
                );
              };
              return (
                <div
                  style={{
                    padding: `${HEADER_TOP} 20px 130px`,
                    animation: anim ? "screenin .3s both" : "none",
                  }}
                >
                  <div style={headingStyle(30)}>Settings</div>
                  <div
                    className="pa2"
                    onClick={() =>
                      setOverlay({
                        name: "appearance",
                      })
                    }
                    style={{
                      ...cardStyle,
                      marginTop: 14,
                      padding: "16px 18px",
                      display: "flex",
                      alignItems: "center",
                      gap: 14,
                      cursor: "pointer",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexShrink: 0,
                      }}
                    >
                      <div
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: "#7C5CF0",
                          border: `2.5px solid ${colors.card}`,
                        }}
                      />
                      <div
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: "#12A5A0",
                          border: `2.5px solid ${colors.card}`,
                          marginLeft: -8,
                        }}
                      />
                      <div
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: "50%",
                          background: "#F59E2B",
                          border: `2.5px solid ${colors.card}`,
                          marginLeft: -8,
                        }}
                      />
                    </div>
                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <div
                        style={{
                          fontSize: 15,
                          fontWeight: 900,
                        }}
                      >
                        Appearance
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: colors.sub,
                        }}
                      >
                        Theme, accent colors & motion
                      </div>
                    </div>
                    <svg width={8} height={14}>
                      <path
                        d="M1 1 L7 7 L1 13"
                        stroke={colors.sub}
                        fill="none"
                        style={{
                          strokeWidth: 2.2,
                          strokeLinecap: "round",
                          strokeLinejoin: "round",
                        }}
                      />
                    </svg>
                  </div>
                  <div
                    style={{
                      ...sectionLabelStyle,
                      margin: "22px 0 10px",
                    }}
                  >
                    GAME
                  </div>
                  <div style={labelStyle}>
                    <div style={rowStyle}>
                      <div
                        style={{
                          flex: 1,
                          fontSize: 14.5,
                          fontWeight: 800,
                        }}
                      >
                        Sound effects
                      </div>
                      {renderToggle("sound")}
                    </div>
                    {divider}
                    <div style={rowStyle}>
                      <div
                        style={{
                          flex: 1,
                          fontSize: 14.5,
                          fontWeight: 800,
                        }}
                      >
                        Haptics
                      </div>
                      {renderToggle("haptics")}
                    </div>
                    {divider}
                    <div style={rowStyle}>
                      <div
                        style={{
                          flex: 1,
                          fontSize: 14.5,
                          fontWeight: 800,
                        }}
                      >
                        Distance unit
                      </div>
                      <div
                        style={{
                          display: "flex",
                          background: colors.card2,
                          borderRadius: 12,
                          padding: 3,
                          gap: 2,
                        }}
                      >
                        {["km", "mi"].map((item) => (
                          <button
                            key={item}
                            onClick={() =>
                              setPrefs({
                                ...prefs,
                                unit: item,
                              })
                            }
                            style={{
                              border: "none",
                              cursor: "pointer",
                              fontFamily: "'Nunito',sans-serif",
                              fontSize: 12.5,
                              fontWeight: 900,
                              padding: "7px 14px",
                              borderRadius: 10,
                              background: prefs.unit === item ? colors.card : "transparent",
                              color: prefs.unit === item ? accent : colors.sub,
                              boxShadow: prefs.unit === item ? "0 2px 5px rgba(0,0,0,.12)" : "none",
                              transition: "all .2s",
                            }}
                          >
                            {item}
                          </button>
                        ))}
                      </div>
                    </div>
                    {divider}
                    <div style={rowStyle}>
                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 14.5,
                            fontWeight: 800,
                          }}
                        >
                          Direction arrows
                        </div>
                        <div
                          style={{
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: colors.sub,
                          }}
                        >
                          Point from each guess toward the answer
                        </div>
                      </div>
                      {renderToggle("showDir")}
                    </div>
                    {divider}
                    <div style={rowStyle}>
                      <div
                        style={{
                          flex: 1,
                          minWidth: 0,
                        }}
                      >
                        <div
                          style={{
                            fontSize: 14.5,
                            fontWeight: 800,
                          }}
                        >
                          Daily reminder
                        </div>
                        {prefs.notif && (
                          <div
                            style={{
                              fontSize: 11.5,
                              fontWeight: 600,
                              color: colors.sub,
                            }}
                          >
                            Every day at 9:00
                          </div>
                        )}
                      </div>
                      <div
                        onClick={toggleNotifications}
                        role="switch"
                        aria-checked={prefs.notif}
                        style={{
                          width: 46,
                          height: 28,
                          borderRadius: 999,
                          position: "relative",
                          cursor: "pointer",
                          transition: "background .25s",
                          flexShrink: 0,
                          background: prefs.notif ? accent : colors.line,
                        }}
                      >
                        <div
                          style={{
                            position: "absolute",
                            top: 3,
                            left: 3,
                            width: 22,
                            height: 22,
                            borderRadius: "50%",
                            background: "#fff",
                            boxShadow: "0 2px 4px rgba(0,0,0,.25)",
                            transition: "transform .22s cubic-bezier(.3,1.4,.4,1)",
                            transform: prefs.notif ? "translateX(18px)" : "translateX(0)",
                          }}
                        />
                      </div>
                    </div>
                  </div>
                  <div
                    style={{
                      ...sectionLabelStyle,
                      margin: "22px 0 10px",
                    }}
                  >
                    ABOUT
                  </div>
                  <div style={labelStyle}>
                    {FOOTER_LINKS.map((footerLink, index) => (
                      <Fragment key={footerLink.label}>
                        {index > 0 && divider}
                        <div
                          onClick={() => {
                            const url = footerLink.url;
                            if (url.startsWith("mailto:")) {
                              window.location.href = url;
                            } else {
                              window.open(url, "_blank", "noopener");
                            }
                          }}
                          style={{
                            ...rowStyle,
                            minHeight: 52,
                            cursor: "pointer",
                          }}
                        >
                          <div
                            style={{
                              flex: 1,
                              fontSize: 14.5,
                              fontWeight: 800,
                            }}
                          >
                            {footerLink.label}
                          </div>
                          <div
                            style={{
                              fontSize: 13,
                              color: colors.sub,
                            }}
                          >
                            ↗
                          </div>
                        </div>
                      </Fragment>
                    ))}
                  </div>
                  <div
                    style={{
                      textAlign: "center",
                      fontSize: 12,
                      fontWeight: 700,
                      color: colors.sub,
                      marginTop: 24,
                    }}
                  >
                    GeoGuru 2.0 · Made for map lovers
                  </div>
                </div>
              );
            })()}
          {/* ── Archive tab: calendar of past daily puzzles ── */}
          {tab === "archive" && renderArchiveScreen()}
        </div>
      )}
      {/* ── Game screen (globe / shape / flag + guess list + input) ── */}
      {overlay &&
        overlay.name === "game" &&
        (() => {
          if (!activeGame) {
            return null;
          }
          const screenWidth = Math.min(viewportWidth, maxWidth);
          const globeSize = Math.min(screenWidth - 64, isWide ? 430 : 340);
          const shapeSize = Math.min(screenWidth - 120, isWide ? 370 : 290);
          const flagWidth = Math.min(screenWidth - 76, isWide ? 480 : 390);
          const flagHeight = Math.round(flagWidth * flagAspect);
          const length = activeGame.guesses.filter(
            (guess) => guess.n !== activeGame.target.properties.NAME,
          ).length;
          const tilesRevealed = isPlaying ? Math.min(length, 6) : 6;
          let seed;
          const revealedTiles =
            ((seed = `${activeGame.target.properties.NAME}·${activeGame.label}`),
            seededShuffle(seed, 6)).slice(0, tilesRevealed);
          const guessCount = activeGame.guesses.length;
          const counterLabel =
            activeGame.status === "won"
              ? `SOLVED IN ${guessCount}`
              : activeGame.status === "lost"
                ? "ANSWER REVEALED"
                : guessCount + (guessCount === 1 ? " GUESS" : " GUESSES");
          const sortedGuesses =
            guessSort === "distance"
              ? [...activeGame.guesses].sort((a, b) => a.d - b.d || b.prox - a.prox)
              : [...activeGame.guesses].reverse();
          const flagCode = activeGame.target.properties.FLAG.toLowerCase();
          const emptyPrompt = {
            globle: "Guess any country to see how warm you are",
            worldle: "What country is this? Take your first shot",
            flagle: "Name the flag — first guess is free!",
          }[activeGame.game];
          const hints = getHints(activeGame.target);
          return (
            <div
              style={{
                height: "100%",
                display: "flex",
                flexDirection: "column",
                position: "relative",
                animation: closing
                  ? "pushout .22s ease both"
                  : anim
                    ? "pushin .32s cubic-bezier(.2,.8,.3,1) both"
                    : "none",
              }}
            >
              <div
                style={{
                  padding: "calc(env(safe-area-inset-top, 24px) + 26px) 16px 10px",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <button
                  className="pa2"
                  onClick={closeOverlay}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 14,
                    background: colors.card,
                    border: `1.5px solid ${colors.line}`,
                    boxShadow: `0 2px 0 ${colors.line}`,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: colors.ink,
                    flexShrink: 0,
                  }}
                >
                  <BackIcon color={colors.ink} />
                </button>
                {activeGame.mode === "practice" && (
                  <div
                    style={{
                      width: 40,
                      flexShrink: 0,
                    }}
                  />
                )}
                <div
                  style={{
                    flex: 1,
                    textAlign: "center",
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      ...headingStyle(19),
                      lineHeight: 1.1,
                    }}
                  >
                    {GAME_NAMES[activeGame.game]}
                  </div>
                  <div
                    style={{
                      display: "inline-block",
                      fontSize: 10.5,
                      fontWeight: 900,
                      letterSpacing: ".8px",
                      padding: "3px 10px",
                      borderRadius: 999,
                      background: themeTint,
                      color: themeColor,
                      marginTop: 3,
                    }}
                  >
                    {activeGame.label}
                  </div>
                </div>
                {activeGame.mode === "practice" && (
                  <button
                    className="pa2"
                    title="New puzzle"
                    onClick={() =>
                      startGame(activeGame.game, "practice", {
                        fresh: true,
                      })
                    }
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 14,
                      background: colors.card,
                      border: `1.5px solid ${colors.line}`,
                      boxShadow: `0 2px 0 ${colors.line}`,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: colors.sub,
                      flexShrink: 0,
                    }}
                  >
                    <svg width={17} height={17} viewBox="0 0 20 20">
                      <path
                        d="M16.5 8.5A7 7 0 1 0 17 11"
                        fill="none"
                        stroke="currentColor"
                        style={{
                          strokeWidth: 2.2,
                          strokeLinecap: "round",
                        }}
                      />
                      <path
                        d="M17 4 V8.5 H12.5"
                        fill="none"
                        stroke="currentColor"
                        style={{
                          strokeWidth: 2.2,
                          strokeLinecap: "round",
                          strokeLinejoin: "round",
                        }}
                      />
                    </svg>
                  </button>
                )}
                <button
                  className="pa2"
                  onClick={() => setShowHowToPlay(true)}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 14,
                    background: colors.card,
                    border: `1.5px solid ${colors.line}`,
                    boxShadow: `0 2px 0 ${colors.line}`,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: colors.sub,
                    fontFamily: "'Nunito',sans-serif",
                    fontSize: 16,
                    fontWeight: 900,
                    flexShrink: 0,
                  }}
                >
                  ?
                </button>
              </div>
              <div
                className="gg-scroll"
                style={{
                  flex: 1,
                  overflow: "auto",
                  padding: "8px 20px 12px",
                }}
              >
                {activeGame.game === "globle" && (
                  <>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "center",
                        padding: "8px 0 4px",
                      }}
                    >
                      <Suspense
                        fallback=<div
                          style={{
                            width: globeSize,
                            height: globeSize,
                            borderRadius: "50%",
                            background:
                              "radial-gradient(circle at 34% 30%,#7FB2F8 0%,#4E7CF6 55%,#3A5FC4 100%)",
                            boxShadow: "0 14px 30px rgba(62,100,205,.35)",
                            animation: anim ? "floaty 5s ease-in-out infinite" : "none",
                          }}
                        />
                      >
                        <GlobeView
                          guesses={activeGame.guesses}
                          dark={dark}
                          focus={focus}
                          size={globeSize}
                        />
                      </Suspense>
                    </div>
                    <div
                      style={{
                        textAlign: "center",
                        fontSize: 12,
                        fontWeight: 700,
                        color: colors.sub,
                        marginTop: 10,
                      }}
                    >
                      Warmer colors mean you're closer 🌡️ Drag, tap and zoom the globe
                    </div>
                  </>
                )}
                {activeGame.game === "worldle" && (
                  <>
                    <div
                      style={{
                        ...cardStyle,
                        padding: 12,
                        display: "flex",
                        justifyContent: "center",
                      }}
                    >
                      <div
                        style={{
                          width: shapeSize,
                          height: shapeSize,
                          background:
                            activeGame.status === "won"
                              ? dark
                                ? "#3BC576"
                                : "#2EA860"
                              : dark
                                ? "#F2F0FA"
                                : "#28243A",
                          transition: "background .45s ease",
                          WebkitMaskImage: `url(${ASSET_BASE}/images/countries/${flagCode}/vector.svg)`,
                          maskImage: `url(${ASSET_BASE}/images/countries/${flagCode}/vector.svg)`,
                          WebkitMaskRepeat: "no-repeat",
                          maskRepeat: "no-repeat",
                          WebkitMaskPosition: "center",
                          maskPosition: "center",
                          WebkitMaskSize: "contain",
                          maskSize: "contain",
                          filter:
                            activeGame.status === "won"
                              ? "drop-shadow(0 6px 12px rgba(46,168,96,.28))"
                              : "drop-shadow(0 6px 12px rgba(0,0,0,.18))",
                        }}
                      />
                    </div>
                    <div
                      style={{
                        textAlign: "center",
                        fontSize: 12,
                        fontWeight: 700,
                        color: colors.sub,
                        marginTop: 10,
                      }}
                    >
                      Which country is this? 🗺️
                    </div>
                  </>
                )}
                {activeGame.game === "flagle" && (
                  <>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "center",
                      }}
                    >
                      <div
                        style={{
                          width: flagWidth,
                          height: flagHeight,
                          borderRadius: 16,
                          position: "relative",
                          overflow: "hidden",
                          border: `1.5px solid ${colors.line}`,
                          boxShadow: "0 10px 24px rgba(0,0,0,.12)",
                        }}
                      >
                        <div
                          style={{
                            position: "absolute",
                            inset: 0,
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr 1fr",
                            gridTemplateRows: "1fr 1fr",
                            perspective: 900,
                          }}
                        >
                          {[0, 1, 2, 3, 4, 5].map((item) => {
                            const revealed = revealedTiles.includes(item);
                            const col = item % 3;
                            const row = Math.floor(item / 3);
                            const faceStyle = {
                              position: "absolute",
                              inset: -1,
                              backfaceVisibility: "hidden",
                              WebkitBackfaceVisibility: "hidden",
                            };
                            return (
                              <div
                                key={item}
                                style={{
                                  position: "relative",
                                  transformStyle: "preserve-3d",
                                  WebkitTransformStyle: "preserve-3d",
                                  transition: anim
                                    ? "transform .6s cubic-bezier(.4,0,.2,1)"
                                    : "none",
                                  transitionDelay: revealed
                                    ? `${90 * Math.max(0, revealedTiles.indexOf(item))}ms`
                                    : "0ms",
                                  transform: revealed ? "rotateY(180deg)" : "rotateY(0deg)",
                                }}
                              >
                                <div
                                  style={{
                                    ...faceStyle,
                                    background: colors.card2,
                                    boxShadow: `inset 0 0 0 1.5px ${colors.line}`,
                                  }}
                                />
                                <div
                                  style={{
                                    ...faceStyle,
                                    transform: "rotateY(180deg)",
                                    backgroundImage: `url(${ASSET_BASE}/images/flags/${flagCode}.svg)`,
                                    backgroundSize: `${flagWidth}px ${flagHeight}px`,
                                    backgroundPosition: `${(-col * flagWidth) / 3 + 1}px ${(-row * flagHeight) / 2 + 1}px`,
                                  }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    <div
                      style={{
                        textAlign: "center",
                        fontSize: 12,
                        fontWeight: 700,
                        color: colors.sub,
                        marginTop: 10,
                      }}
                    >
                      {isPlaying
                        ? `Each miss reveals a tile — ${tilesRevealed} of 6 shown`
                        : `The flag of ${activeGame.target.properties.NAME}`}
                    </div>
                  </>
                )}
                {activeGame.revealed && isPlaying && (
                  <div
                    style={{
                      ...cardStyle,
                      marginTop: 14,
                      padding: "12px 14px",
                      textAlign: "center",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 11,
                        fontWeight: 900,
                        letterSpacing: "1.4px",
                        color: colors.sub,
                      }}
                    >
                      THE ANSWER — TYPE IT IN
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 900, color: colors.ink, marginTop: 2 }}>
                      {activeGame.target.properties.NAME}
                    </div>
                  </div>
                )}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    margin: "16px 0 10px",
                  }}
                >
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 900,
                      letterSpacing: "1.4px",
                      color: colors.sub,
                    }}
                  >
                    {counterLabel}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    {isPlaying && (
                      <button
                        className="pa1"
                        onClick={requestHint}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          cursor: "pointer",
                          fontFamily: "'Nunito',sans-serif",
                          fontSize: 12,
                          fontWeight: 900,
                          color: themeColor,
                          background: themeTint,
                          border: "none",
                          borderRadius: 999,
                          padding: "6px 12px",
                        }}
                      >
                        <BulbIcon size={13} color="currentColor" />
                        <span>{activeGame.hintN >= 3 ? "Hints" : "Hint"}</span>
                      </button>
                    )}
                    {isPlaying && !activeGame.revealed && (
                      <button
                        className="pa1"
                        onClick={() => setShowRevealConfirm(true)}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          cursor: "pointer",
                          fontFamily: "'Nunito',sans-serif",
                          fontSize: 12,
                          fontWeight: 900,
                          color: colors.sub,
                          background: colors.card2,
                          border: "none",
                          borderRadius: 999,
                          padding: "6px 12px",
                        }}
                      >
                        <span>👁 Reveal</span>
                      </button>
                    )}
                    {guessCount >= 2 && (
                      <div
                        style={{
                          display: "flex",
                          background: colors.card2,
                          borderRadius: 10,
                          padding: 2,
                          gap: 2,
                        }}
                      >
                        {["order", "distance"].map((item) => (
                          <button
                            key={item}
                            onClick={() => setGuessSort(item)}
                            aria-pressed={guessSort === item}
                            style={{
                              border: "none",
                              cursor: "pointer",
                              fontFamily: "'Nunito',sans-serif",
                              fontSize: 11,
                              fontWeight: 900,
                              padding: "5px 9px",
                              borderRadius: 8,
                              background: guessSort === item ? colors.card : "transparent",
                              color: guessSort === item ? themeColor : colors.sub,
                              boxShadow: guessSort === item ? "0 1px 3px rgba(0,0,0,.12)" : "none",
                              transition: "all .2s",
                            }}
                          >
                            {item === "order" ? "By order" : "By distance"}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {activeGame.hintN > 0 && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      marginBottom: 10,
                    }}
                  >
                    {hints.slice(0, activeGame.hintN).map((item, index) => (
                      <div
                        key={index}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 9,
                          background: themeTint,
                          borderRadius: 13,
                          padding: "9px 12px",
                          animation: anim ? "pop .4s both" : "none",
                        }}
                      >
                        <BulbIcon size={14} color={themeColor} />
                        <div
                          style={{
                            fontSize: 12.5,
                            fontWeight: 800,
                            color: colors.ink,
                          }}
                        >
                          {item}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {isPlaying && guessCount === 0 && (
                  <div
                    style={{
                      border: `2px dashed ${colors.line}`,
                      borderRadius: 18,
                      padding: "24px 18px",
                      textAlign: "center",
                      color: colors.sub,
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    {emptyPrompt}
                  </div>
                )}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  {sortedGuesses.map((item, index) => {
                    const correct = item.n === activeGame.target.properties.NAME;
                    return (
                      <div
                        key={item.n + index}
                        onClick={
                          activeGame.game === "globle"
                            ? () =>
                                setFocus((prev) => ({
                                  name: item.n,
                                  k: (prev ? prev.k : 0) + 1,
                                }))
                            : undefined
                        }
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 9,
                          padding: "10px 12px",
                          borderRadius: 14,
                          background: correct ? "#2EA86018" : colors.card,
                          border: `1.5px solid ${correct ? "#2EA86066" : colors.line}`,
                          animation: anim ? "pop .4s both" : "none",
                          cursor: activeGame.game === "globle" ? "pointer" : "default",
                        }}
                      >
                        {activeGame.game !== "flagle" && (
                          <img
                            src={`${ASSET_BASE}/images/flags/${item.code.toLowerCase()}.svg`}
                            alt=""
                            style={{
                              width: 27,
                              height: 18,
                              objectFit: "cover",
                              borderRadius: 4,
                              boxShadow: `0 0 0 1px ${colors.line}`,
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <div
                          style={{
                            flex: 1,
                            fontSize: 14,
                            fontWeight: 800,
                            minWidth: 0,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {item.n}
                        </div>
                        {!correct && (
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              color: colors.sub,
                            }}
                          >
                            {formatDistance(item.d, prefs.unit)}
                          </div>
                        )}
                        {(prefs.showDir || item.d === 0) && (
                          <div
                            style={{
                              fontSize: 15,
                            }}
                          >
                            {item.ar}
                          </div>
                        )}
                        <div
                          style={{
                            minWidth: 50,
                            textAlign: "center",
                            fontSize: 11.5,
                            fontWeight: 900,
                            color: "#fff",
                            background: item.heat,
                            borderRadius: 999,
                            padding: "4px 8px",
                          }}
                        >
                          {item.prox}%
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              {isPlaying && (
                <div
                  className="gg-inbar"
                  style={{
                    position: "relative",
                    padding: "12px 16px calc(env(safe-area-inset-bottom, 10px) + 16px)",
                    borderTop: `1.5px solid ${colors.line}`,
                    background: colors.card,
                  }}
                >
                  {suggestions.length > 0 && (
                    <div
                      className="gg-scroll"
                      style={{
                        position: "absolute",
                        bottom: "calc(100% + 8px)",
                        left: 16,
                        right: 16,
                        background: colors.card,
                        border: `1.5px solid ${colors.line}`,
                        borderRadius: 18,
                        overflowY: "auto",
                        maxHeight: "min(384px, calc(var(--gg-h, 100vh) - 170px))",
                        boxShadow: "0 12px 30px rgba(0,0,0,.14)",
                        zIndex: 30,
                      }}
                    >
                      {suggestions.map((suggestion) => (
                        <button
                          key={suggestion.properties.NAME}
                          onClick={() => submitGuess(suggestion.properties.NAME)}
                          style={{
                            display: "flex",
                            width: "100%",
                            alignItems: "center",
                            gap: 10,
                            padding: "9px 14px",
                            background: "transparent",
                            border: "none",
                            cursor: "pointer",
                            fontFamily: "'Nunito',sans-serif",
                            textAlign: "left",
                          }}
                        >
                          {activeGame.game !== "flagle" && (
                            <img
                              src={`${ASSET_BASE}/images/flags/${suggestion.properties.FLAG.toLowerCase()}.svg`}
                              alt=""
                              style={{
                                width: 22,
                                height: 15,
                                objectFit: "cover",
                                borderRadius: 3,
                                boxShadow: `0 0 0 1px ${colors.line}`,
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <span
                            style={{
                              fontSize: 13.5,
                              fontWeight: 800,
                              color: colors.ink,
                            }}
                          >
                            {suggestion.properties.NAME}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      gap: 10,
                    }}
                  >
                    <input
                      value={activeGame.input}
                      onChange={(event) => {
                        activeGame.input = event.target.value;
                        setGame({
                          ...activeGame,
                        });
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          submitInput();
                        }
                      }}
                      placeholder="Type a country…"
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: colors.card2,
                        border: `2px solid ${colors.line}`,
                        borderRadius: 16,
                        padding: "13px 16px",
                        fontFamily: "'Nunito',sans-serif",
                        fontSize: 16,
                        fontWeight: 700,
                        color: colors.ink,
                      }}
                    />
                    <button
                      className="pa3"
                      onClick={submitInput}
                      style={{
                        ...buttonStyle(themeColor, themeShadow),
                        width: 88,
                        fontSize: 14.5,
                      }}
                    >
                      Guess
                    </button>
                  </div>
                </div>
              )}
              {!isPlaying && activeGame.dismissed && (
                <div
                  style={{
                    display: "flex",
                    gap: 10,
                    padding: "12px 16px calc(env(safe-area-inset-bottom, 10px) + 16px)",
                    borderTop: `1.5px solid ${colors.line}`,
                    background: colors.card,
                  }}
                >
                  <button
                    className="pa3"
                    onClick={() => {
                      activeGame.dismissed = false;
                      setGame({
                        ...activeGame,
                      });
                    }}
                    style={{
                      ...buttonStyle(themeColor, themeShadow),
                      flex: 1,
                      fontSize: 15,
                      padding: 14,
                    }}
                  >
                    View results
                  </button>
                  {activeGame.mode === "practice" && (
                    <button
                      className="pa2"
                      onClick={() =>
                        startGame(activeGame.game, "practice", {
                          fresh: true,
                        })
                      }
                      style={{
                        flex: 1,
                        cursor: "pointer",
                        fontFamily: "'Nunito',sans-serif",
                        fontSize: 15,
                        fontWeight: 900,
                        color: themeColor,
                        background: "transparent",
                        border: `2px solid ${themeTint}`,
                        borderRadius: 16,
                        padding: 13,
                      }}
                    >
                      New game
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })()}
      {/* ── Archive opened as an overlay ── */}
      {overlay && overlay.name === "archive" && renderArchiveScreen()}
      {/* ── Appearance overlay: theme and accent colour ── */}
      {overlay &&
        overlay.name === "appearance" &&
        (() => {
          const themeOptions = [
            ["light", "Light"],
            ["dark", "Dark"],
            ["auto", "Auto"],
          ].map((item) => {
            let pair = item;
            let key = pair[0];
            return {
              k: key,
              label: pair[1],
              picked: prefs.theme === key,
              pv: key === "dark" ? "#16151D" : "#FAF7F2",
              pc: key === "dark" ? "#2A2837" : "#fff",
              pl: key === "dark" ? "rgba(255,255,255,.25)" : "rgba(40,36,58,.16)",
            };
          });
          return (
            <div
              style={{
                height: "100%",
                display: "flex",
                flexDirection: "column",
                animation: closing
                  ? "pushout .22s ease both"
                  : anim
                    ? "pushin .32s cubic-bezier(.2,.8,.3,1) both"
                    : "none",
              }}
            >
              <div
                style={{
                  padding: "calc(env(safe-area-inset-top, 24px) + 26px) 16px 10px",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <button
                  className="pa2"
                  onClick={closeOverlay}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 14,
                    background: colors.card,
                    border: `1.5px solid ${colors.line}`,
                    boxShadow: `0 2px 0 ${colors.line}`,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: colors.ink,
                    flexShrink: 0,
                  }}
                >
                  <BackIcon color={colors.ink} />
                </button>
                <div
                  style={{
                    flex: 1,
                    textAlign: "center",
                    ...headingStyle(19),
                  }}
                >
                  Appearance
                </div>
                <div
                  style={{
                    width: 40,
                    flexShrink: 0,
                  }}
                />
              </div>
              <div
                className="gg-scroll"
                style={{
                  flex: 1,
                  overflow: "auto",
                  padding: "8px 20px 40px",
                }}
              >
                <div
                  style={{
                    ...sectionLabelStyle,
                    margin: "10px 0 10px",
                  }}
                >
                  THEME
                </div>
                <div
                  style={{
                    display: "flex",
                    gap: 10,
                  }}
                >
                  {themeOptions.map((item) => (
                    <div
                      key={item.k}
                      onClick={() =>
                        setPrefs({
                          ...prefs,
                          theme: item.k,
                        })
                      }
                      style={{
                        flex: 1,
                        cursor: "pointer",
                        borderRadius: 18,
                        padding: 10,
                        border: `2.5px solid ${item.picked ? accent : colors.line}`,
                        background: colors.card,
                        transition: "border .2s",
                      }}
                    >
                      {item.k !== "auto" ? (
                        <div
                          style={{
                            height: 56,
                            borderRadius: 12,
                            background: item.pv,
                            padding: 7,
                            display: "flex",
                            flexDirection: "column",
                            gap: 5,
                            overflow: "hidden",
                            border: "1px solid rgba(0,0,0,.08)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 4,
                            }}
                          >
                            <div
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: "50%",
                                background: accent,
                                flexShrink: 0,
                              }}
                            />
                            <div
                              style={{
                                flex: 1,
                                height: 5,
                                borderRadius: 99,
                                background: item.pl,
                              }}
                            />
                          </div>
                          <div
                            style={{
                              flex: 1,
                              borderRadius: 7,
                              background: item.pc,
                              boxShadow: "0 2px 5px rgba(0,0,0,.1)",
                              display: "flex",
                              alignItems: "center",
                              paddingLeft: 6,
                            }}
                          >
                            <div
                              style={{
                                width: "55%",
                                height: 4,
                                borderRadius: 99,
                                background: item.pl,
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <div
                          style={{
                            height: 56,
                            borderRadius: 12,
                            position: "relative",
                            overflow: "hidden",
                            border: "1px solid rgba(0,0,0,.08)",
                          }}
                        >
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              padding: 7,
                              display: "flex",
                              flexDirection: "column",
                              gap: 5,
                              background: "#FAF7F2",
                              clipPath: "polygon(0 0,58% 0,44% 100%,0 100%)",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <div
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: "50%",
                                  background: accent,
                                  flexShrink: 0,
                                }}
                              />
                              <div
                                style={{
                                  flex: 1,
                                  height: 5,
                                  borderRadius: 99,
                                  background: "rgba(40,36,58,.16)",
                                }}
                              />
                            </div>
                            <div
                              style={{
                                flex: 1,
                                borderRadius: 7,
                                background: "#fff",
                                boxShadow: "0 2px 5px rgba(0,0,0,.1)",
                                display: "flex",
                                alignItems: "center",
                                paddingLeft: 6,
                              }}
                            >
                              <div
                                style={{
                                  width: "55%",
                                  height: 4,
                                  borderRadius: 99,
                                  background: "rgba(40,36,58,.16)",
                                }}
                              />
                            </div>
                          </div>
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              padding: 7,
                              display: "flex",
                              flexDirection: "column",
                              gap: 5,
                              background: "#16151D",
                              clipPath: "polygon(58% 0,100% 0,100% 100%,44% 100%)",
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 4,
                              }}
                            >
                              <div
                                style={{
                                  width: 7,
                                  height: 7,
                                  borderRadius: "50%",
                                  background: accent,
                                  flexShrink: 0,
                                }}
                              />
                              <div
                                style={{
                                  flex: 1,
                                  height: 5,
                                  borderRadius: 99,
                                  background: "rgba(255,255,255,.25)",
                                }}
                              />
                            </div>
                            <div
                              style={{
                                flex: 1,
                                borderRadius: 7,
                                background: "#2A2837",
                                display: "flex",
                                alignItems: "center",
                                paddingLeft: 6,
                              }}
                            >
                              <div
                                style={{
                                  width: "55%",
                                  height: 4,
                                  borderRadius: 99,
                                  background: "rgba(255,255,255,.25)",
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      )}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 5,
                          marginTop: 8,
                        }}
                      >
                        <Icon
                          name={item.k === "light" ? "sun" : item.k === "dark" ? "moon" : "half"}
                          size={15}
                          color={item.picked ? accent : colors.sub}
                        />
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 900,
                          }}
                        >
                          {item.label}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div
                  style={{
                    ...sectionLabelStyle,
                    margin: "24px 0 10px",
                  }}
                >
                  ACCENT COLOR
                </div>
                <div
                  style={{
                    background: colors.card,
                    border: `1.5px solid ${colors.line}`,
                    borderRadius: 22,
                    padding: 18,
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 6,
                  }}
                >
                  {ACCENT_COLORS.map((accentColor) => (
                    <div
                      key={accentColor}
                      onClick={() =>
                        setPrefs({
                          ...prefs,
                          accent: accentColor,
                        })
                      }
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: "50%",
                        flexShrink: 0,
                        background: accentColor,
                        cursor: "pointer",
                        boxShadow:
                          prefs.accent === accentColor
                            ? `0 0 0 3px ${colors.card}, 0 0 0 6px ${accentColor}`
                            : "none",
                        transition: "box-shadow .2s",
                      }}
                    />
                  ))}
                </div>
                <div
                  style={{
                    ...sectionLabelStyle,
                    margin: "24px 0 10px",
                  }}
                >
                  MOTION
                </div>
                <div
                  style={{
                    background: colors.card,
                    border: `1.5px solid ${colors.line}`,
                    borderRadius: 22,
                    padding: "8px 16px",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    minHeight: 56,
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      minWidth: 0,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 14.5,
                        fontWeight: 800,
                      }}
                    >
                      Animations
                    </div>
                    <div
                      style={{
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: colors.sub,
                      }}
                    >
                      Confetti, transitions & celebrations
                    </div>
                  </div>
                  <div
                    onClick={() =>
                      setPrefs({
                        ...prefs,
                        anim: !prefs.anim,
                      })
                    }
                    role="switch"
                    aria-checked={prefs.anim}
                    style={{
                      width: 46,
                      height: 28,
                      borderRadius: 999,
                      position: "relative",
                      cursor: "pointer",
                      transition: "background .25s",
                      flexShrink: 0,
                      background: prefs.anim ? accent : colors.line,
                    }}
                  >
                    <div
                      style={{
                        position: "absolute",
                        top: 3,
                        left: 3,
                        width: 22,
                        height: 22,
                        borderRadius: "50%",
                        background: "#fff",
                        boxShadow: "0 2px 4px rgba(0,0,0,.25)",
                        transition: "transform .22s cubic-bezier(.3,1.4,.4,1)",
                        transform: prefs.anim ? "translateX(18px)" : "translateX(0)",
                      }}
                    />
                  </div>
                </div>
                <div
                  style={{
                    textAlign: "center",
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: colors.sub,
                    marginTop: 20,
                  }}
                >
                  Auto theme follows your device setting
                </div>
              </div>
            </div>
          );
        })()}
      {/* ── Loading curtain while a game opens ── */}
      {activeGame && activeGame.loading && overlay && overlay.name === "game" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 40,
            background: colors.bg,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div
            style={{
              width: 98,
              height: 98,
              borderRadius: 32,
              background: themeTint,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              animation: anim ? "floaty 1.8s ease-in-out infinite" : "none",
            }}
          >
            <img
              src={`${ASSET_BASE}/images/${GAME_ICONS[activeGame.game]}`}
              alt=""
              style={{
                width: 62,
                height: 62,
                objectFit: "contain",
              }}
            />
          </div>
          <div
            style={{
              ...headingStyle(23),
              marginTop: 18,
            }}
          >
            {GAME_NAMES[activeGame.game]}
          </div>
          <div
            style={{
              fontSize: 13.5,
              fontWeight: 700,
              color: colors.sub,
              marginTop: 4,
            }}
          >
            {
              {
                globle: "Spinning the globe…",
                worldle: "Tracing borders…",
                flagle: "Raising the flag…",
              }[activeGame.game]
            }
          </div>
          <div
            style={{
              display: "flex",
              gap: 7,
              marginTop: 18,
            }}
          >
            {[0, 0.15, 0.3].map((item, index) => (
              <div
                key={index}
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: "50%",
                  background: themeColor,
                  animation: anim ? `dotb 1.1s ease-in-out infinite ${item}s` : "none",
                }}
              />
            ))}
          </div>
        </div>
      )}
      {/* ── Sheet: result after a game ends (win / give-up / recap) ── */}
      {(() => {
        if (
          !activeGame ||
          activeGame.status === "playing" ||
          activeGame.dismissed ||
          !canDismissResult
        ) {
          return null;
        }
        const won = activeGame.status === "won";
        const length = activeGame.guesses.length;
        const title = activeGame.recap
          ? "Already solved!"
          : won
            ? length === 1
              ? "Unbelievable!"
              : length <= 3
                ? "Nice one! 🌍"
                : "You got it!"
            : "So close!";
        const subtitle = activeGame.recap
          ? `You solved today’s ${GAME_NAMES[activeGame.game]} in ${length} earlier. Come back tomorrow!`
          : won
            ? activeGame.extended
              ? `Streak extended to ${getCurrentStreak()} days 🔥`
              : `Found in ${length} ${length === 1 ? "guess" : "guesses"}. ${activeGame.mode === "practice" ? "Practice makes perfect!" : "Great navigating!"}`
            : `The answer was ${activeGame.target.properties.NAME}. You’ll get the next one!`;
        const shareTitle = buildShareTitle(activeGame, getDailyNumber());
        const emojiGrid = buildEmojiGrid(activeGame);
        const usedGuesses = stats.per[activeGame.game].usedGuesses;
        const avgGuesses = usedGuesses.length
          ? String(
              Math.round(
                (usedGuesses.reduce((acc, usedGuess) => acc + usedGuess, 0) / usedGuesses.length) *
                  10,
              ) / 10,
            )
          : "—";
        const resultStats =
          activeGame.mode === "daily"
            ? [
                {
                  v: String(length),
                  l: "GUESSES",
                },
                {
                  v: String(getCurrentStreak()),
                  l: "DAY STREAK",
                },
                {
                  v: stats.rate,
                  l: "WIN RATE",
                },
              ]
            : [
                {
                  v: String(length),
                  l: "GUESSES",
                },
                {
                  v: avgGuesses,
                  l: "YOUR DAILY AVG",
                },
              ];
        return (
          <div
            style={{
              position: "absolute",
              inset: 0,
              zIndex: 50,
            }}
          >
            <div
              onClick={() => {
                activeGame.dismissed = true;
                setGame({
                  ...activeGame,
                });
              }}
              style={backdropStyle}
            />
            {won && !activeGame.recap && activeGame.conf && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  pointerEvents: "none",
                  overflow: "hidden",
                }}
              >
                {activeGame.conf.map((item, index) => (
                  <div key={index} style={item.st} />
                ))}
              </div>
            )}
            <div style={sheetStyle}>
              {sheetHandle}
              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                }}
              >
                {activeGame.recap ? (
                  <Icon name="check" size={46} color="#2EA860" />
                ) : won ? (
                  <Icon name={length <= 2 ? "star" : "trophy"} size={46} color="#F5B62B" />
                ) : (
                  <Icon name="frown" size={46} color={colors.sub} />
                )}
              </div>
              <div
                style={{
                  textAlign: "center",
                  ...headingStyle(26),
                  marginTop: 6,
                }}
              >
                {title}
              </div>
              <div
                style={{
                  textAlign: "center",
                  fontSize: 13.5,
                  fontWeight: 700,
                  color: colors.sub,
                  marginTop: 3,
                }}
              >
                {subtitle}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  marginTop: 14,
                  background: colors.card2,
                  borderRadius: 16,
                  padding: 12,
                }}
              >
                <img
                  src={`${ASSET_BASE}/images/flags/${activeGame.target.properties.FLAG.toLowerCase()}.svg`}
                  alt=""
                  style={{
                    width: 30,
                    height: 20,
                    objectFit: "cover",
                    borderRadius: 4,
                    boxShadow: `0 0 0 1px ${colors.line}`,
                    flexShrink: 0,
                  }}
                />
                <span style={headingStyle(19)}>{activeGame.target.properties.NAME}</span>
              </div>
              <div
                style={{
                  display: "flex",
                  gap: 10,
                  marginTop: 12,
                }}
              >
                {resultStats.map((item, index) => (
                  <div
                    key={index}
                    style={{
                      flex: 1,
                      textAlign: "center",
                      border: `1.5px solid ${colors.line}`,
                      borderRadius: 16,
                      padding: "10px 4px",
                    }}
                  >
                    <div style={headingStyle(18)}>{item.v}</div>
                    <div
                      style={{
                        fontSize: 9.5,
                        fontWeight: 900,
                        letterSpacing: ".6px",
                        color: colors.sub,
                      }}
                    >
                      {item.l}
                    </div>
                  </div>
                ))}
              </div>
              <div
                style={{
                  marginTop: 12,
                  background: colors.card2,
                  borderRadius: 16,
                  padding: 12,
                  textAlign: "center",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 900,
                    letterSpacing: "1.2px",
                    color: colors.sub,
                  }}
                >
                  {shareTitle}
                </div>
                <div
                  style={{
                    marginTop: 6,
                    display: "flex",
                    flexDirection: "column",
                    gap: 2,
                  }}
                >
                  {emojiGrid.map((item, index) => (
                    <div
                      key={index}
                      style={{
                        fontSize: 15,
                        letterSpacing: 2,
                        lineHeight: 1.25,
                      }}
                    >
                      {item}
                    </div>
                  ))}
                </div>
              </div>
              <button
                className="pa3"
                onClick={() =>
                  shareText(
                    buildShareText(activeGame, getDailyNumber(), getCurrentStreak()),
                    "Copied! Ready to paste 📋",
                  )
                }
                style={{
                  ...buttonStyle(themeColor, themeShadow),
                  width: "100%",
                  marginTop: 14,
                  fontSize: 15,
                  padding: 15,
                }}
              >
                Share result
              </button>
              <div
                style={{
                  display: "flex",
                  gap: 10,
                  marginTop: 10,
                }}
              >
                <button
                  className="pa2"
                  onClick={() =>
                    startGame(activeGame.game, "practice", {
                      fresh: true,
                    })
                  }
                  style={{
                    flex: 1,
                    cursor: "pointer",
                    fontFamily: "'Nunito',sans-serif",
                    fontSize: 14,
                    fontWeight: 900,
                    color: colors.ink,
                    background: "transparent",
                    border: `2px solid ${colors.line}`,
                    borderRadius: 16,
                    padding: 12,
                  }}
                >
                  {activeGame.mode === "practice" ? "New game" : "Practice"}
                </button>
                <button
                  className="pa2"
                  onClick={() => {
                    setOverlay(null);
                    setGame(null);
                    setTab("home");
                  }}
                  style={{
                    flex: 1,
                    cursor: "pointer",
                    fontFamily: "'Nunito',sans-serif",
                    fontSize: 14,
                    fontWeight: 900,
                    color: colors.ink,
                    background: "transparent",
                    border: `2px solid ${colors.line}`,
                    borderRadius: 16,
                    padding: 12,
                  }}
                >
                  Home
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* ── Sheet: geo fact of the day (after solving all three) ── */}
      {showFact && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 55,
          }}
        >
          <div onClick={() => setShowFact(false)} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div
              style={{
                display: "flex",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: 74,
                  height: 74,
                  borderRadius: 26,
                  background: `${accent}1F`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  animation: anim ? "floaty 1.8s ease-in-out infinite" : "none",
                }}
              >
                <BulbIcon size={40} color={accent} />
              </div>
            </div>
            <div
              style={{
                textAlign: "center",
                ...headingStyle(24),
                marginTop: 12,
              }}
            >
              Clean sweep! 🎉
            </div>
            <div
              style={{
                textAlign: "center",
                fontSize: 14,
                fontWeight: 700,
                color: colors.sub,
                marginTop: 6,
                lineHeight: 1.5,
              }}
            >
              You solved all three puzzles — today's geo fact is unlocked.
            </div>
            <div
              style={{
                marginTop: 16,
                background: colors.card2,
                borderRadius: 16,
                padding: "14px 16px",
              }}
            >
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 900,
                  letterSpacing: "1.4px",
                  color: colors.sub,
                }}
              >
                GEO FACT OF THE DAY
              </div>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  marginTop: 6,
                  lineHeight: 1.5,
                }}
              >
                {todaysFact}
              </div>
            </div>
            <button
              className="pa3"
              onClick={() => setShowFact(false)}
              style={{
                ...buttonStyle(accent, shadeColor(accent, 0.74)),
                width: "100%",
                marginTop: 16,
                fontSize: 15,
                padding: 15,
              }}
            >
              Nice!
            </button>
          </div>
        </div>
      )}
      {/* ── Sheet: ask to enable daily reminders ── */}
      {showNotifPrompt && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 55,
          }}
        >
          <div onClick={dismissNotifPrompt} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div
              style={{
                display: "flex",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: 74,
                  height: 74,
                  borderRadius: 26,
                  background: `${accent}1F`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  animation: anim ? "floaty 1.8s ease-in-out infinite" : "none",
                }}
              >
                <svg width={38} height={38} viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 3 A6.2 6.2 0 0 0 5.8 9.2 V12.6 L4.4 15.6 A1 1 0 0 0 5.3 17 H18.7 A1 1 0 0 0 19.6 15.6 L18.2 12.6 V9.2 A6.2 6.2 0 0 0 12 3 Z"
                    fill={accent}
                  />
                  <path d="M9.8 18.6 A2.3 2.3 0 0 0 14.2 18.6 Z" fill={accent} />
                </svg>
              </div>
            </div>
            <div
              style={{
                textAlign: "center",
                ...headingStyle(24),
                marginTop: 12,
              }}
            >
              Never miss the Daily GeoGuru!
            </div>
            <div
              style={{
                textAlign: "center",
                fontSize: 14,
                fontWeight: 700,
                color: colors.sub,
                marginTop: 6,
                lineHeight: 1.5,
              }}
            >
              Three fresh puzzles drop every day at midnight. Get one friendly nudge each morning at
              9:00 — and keep your streak alive.
            </div>
            <button
              className="pa3"
              onClick={async () => {
                try {
                  localStorage.setItem("gg_notif_prompted", "1");
                } catch {}
                setShowNotifPrompt(false);
                const granted = await requestNotificationPermission();
                logEvent("notif_prompt", {
                  granted: granted ? 1 : 0,
                });
                if (granted) {
                  setPrefs((prev) => ({
                    ...prev,
                    notif: true,
                  }));
                  scheduleDailyReminders(getCurrentStreak());
                  showToast("Daily reminders on — see you at 9:00 ⏰");
                } else {
                  showToast("You can turn reminders on later in Settings");
                }
              }}
              style={{
                ...buttonStyle(accent, shadeColor(accent, 0.74)),
                width: "100%",
                marginTop: 18,
                fontSize: 15,
                padding: 15,
              }}
            >
              Remind me daily
            </button>
            <button
              className="pa2"
              onClick={dismissNotifPrompt}
              style={{
                width: "100%",
                marginTop: 10,
                cursor: "pointer",
                fontFamily: "'Nunito',sans-serif",
                fontSize: 14,
                fontWeight: 900,
                color: colors.sub,
                background: "transparent",
                border: "none",
                padding: 10,
              }}
            >
              Maybe later
            </button>
          </div>
        </div>
      )}
      {/* ── Sheet: ask for an app-store rating ── */}
      {showRatePrompt && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 60,
          }}
        >
          <div onClick={() => setShowRatePrompt(false)} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                gap: 6,
              }}
            >
              {[0, 1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  style={{
                    animation: anim ? `floaty 1.8s ease-in-out infinite ${0.12 * item}s` : "none",
                  }}
                >
                  <Icon name="star" size={item === 2 ? 40 : 30} color="#F5B62B" />
                </div>
              ))}
            </div>
            <div
              style={{
                textAlign: "center",
                ...headingStyle(24),
                marginTop: 12,
              }}
            >
              Enjoying GeoGuru?
            </div>
            <div
              style={{
                textAlign: "center",
                fontSize: 14,
                fontWeight: 700,
                color: colors.sub,
                marginTop: 6,
                lineHeight: 1.5,
              }}
            >
              That first win looked great on you! A quick rating helps other explorers discover the
              game.
            </div>
            <button
              className="pa3"
              onClick={function () {
                logEvent("rate_prompt", {
                  accepted: 1,
                });
                setShowRatePrompt(false);
                InAppReview.requestReview().catch(() => {});
              }}
              style={{
                ...buttonStyle(accent, shadeColor(accent, 0.74)),
                width: "100%",
                marginTop: 18,
                fontSize: 15,
                padding: 15,
              }}
            >
              Rate GeoGuru
            </button>
            <button
              className="pa2"
              onClick={() => setShowRatePrompt(false)}
              style={{
                width: "100%",
                marginTop: 10,
                cursor: "pointer",
                fontFamily: "'Nunito',sans-serif",
                fontSize: 14,
                fontWeight: 900,
                color: colors.sub,
                background: "transparent",
                border: "none",
                padding: 10,
              }}
            >
              Maybe later
            </button>
          </div>
        </div>
      )}
      {/* ── Sheet: how to play ── */}
      {showHowToPlay && activeGame && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 50,
          }}
        >
          <div onClick={() => setShowHowToPlay(false)} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div
              style={{
                textAlign: "center",
                ...headingStyle(23),
              }}
            >
              How to play
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 12,
                marginTop: 16,
              }}
            >
              {(activeGame
                ? [
                    {
                      i: 1,
                      t: "",
                    },
                    {
                      i: 2,
                      t: "",
                    },
                    {
                      i: 3,
                      t: "",
                    },
                  ]
                : []
              ).map((item, index) => null)}
              {activeGame &&
                {
                  globle: [
                    "Type any country to make a guess",
                    "Warmer colors mean you are closer to the mystery country",
                    "No guess limit — chase the heat!",
                  ],
                  worldle: [
                    "Guess the country from its silhouette",
                    "Each guess shows the distance and direction to the answer",
                    "Unlimited guesses — you can’t lose!",
                  ],
                  flagle: [
                    "The flag starts hidden behind 6 tiles",
                    "Each miss flips open another tile — in a random spot",
                    "Unlimited guesses — name it when you see it!",
                  ],
                }[activeGame.game].map((item, index) => (
                  <div
                    key={index}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 12,
                    }}
                  >
                    <div
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: "50%",
                        background: themeTint,
                        color: themeColor,
                        fontSize: 13,
                        fontWeight: 900,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {index + 1}
                    </div>
                    <div
                      style={{
                        fontSize: 14,
                        fontWeight: 700,
                        lineHeight: 1.5,
                      }}
                    >
                      {item}
                    </div>
                  </div>
                ))}
            </div>
            <button
              className="pa3"
              onClick={() => setShowHowToPlay(false)}
              style={{
                ...buttonStyle(themeColor, themeShadow),
                width: "100%",
                marginTop: 18,
                fontSize: 15,
                padding: 14,
              }}
            >
              Got it!
            </button>
          </div>
        </div>
      )}
      {/* ── Sheet: language picker ── */}
      {showLanguage && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 50,
          }}
        >
          <div onClick={() => setShowLanguage(false)} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div
              style={{
                textAlign: "center",
                ...headingStyle(23),
              }}
            >
              Language
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                marginTop: 10,
              }}
            >
              {["English", "Español", "Français", "Deutsch", "Português", "日本語"].map((item) => (
                <button
                  key={item}
                  onClick={() => {
                    if (item === "English") {
                      setPrefs({
                        ...prefs,
                        lang: item,
                      });
                      setShowLanguage(false);
                      showToast("Language set to English");
                    } else {
                      showToast("Translation coming soon 🌍");
                    }
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    width: "100%",
                    background: "transparent",
                    border: "none",
                    cursor: "pointer",
                    fontFamily: "'Nunito',sans-serif",
                    padding: "13px 6px",
                    borderBottom: `1.5px solid ${colors.line}`,
                  }}
                >
                  <span
                    style={{
                      flex: 1,
                      textAlign: "left",
                      fontSize: 15,
                      fontWeight: 800,
                      color: colors.ink,
                    }}
                  >
                    {item}
                  </span>
                  {prefs.lang === item && (
                    <span
                      style={{
                        color: accent,
                        fontSize: 15,
                        fontWeight: 900,
                      }}
                    >
                      ✓
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* ── Sheet: play / resume / review an archive day ── */}
      {archiveSheet && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 55,
          }}
        >
          <div onClick={() => setArchiveSheet(null)} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
              }}
            >
              <div
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 18,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: `${GAME_COLORS[archiveSheet.game]}1F`,
                  flexShrink: 0,
                }}
              >
                <Icon
                  name={
                    archiveSheet.game === "globle"
                      ? "globe"
                      : archiveSheet.game === "worldle"
                        ? "map"
                        : "flag"
                  }
                  size={28}
                  color={GAME_COLORS[archiveSheet.game]}
                />
              </div>
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <div style={headingStyle(21)}>
                  {GAME_NAMES[archiveSheet.game]} — {archiveSheet.label}
                </div>
                <div
                  style={{
                    display: "inline-block",
                    fontSize: 10.5,
                    fontWeight: 900,
                    letterSpacing: ".8px",
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: {
                      prog: `${GAME_COLORS[archiveSheet.game]}1F`,
                      won: "#2EA86022",
                      new: colors.card2,
                    }[archiveSheet.mode],
                    color: {
                      prog: GAME_COLORS[archiveSheet.game],
                      won: "#2EA860",
                      new: colors.sub,
                    }[archiveSheet.mode],
                    marginTop: 3,
                  }}
                >
                  {
                    {
                      prog: "IN PROGRESS",
                      won: "SOLVED",
                      new: "NOT PLAYED",
                    }[archiveSheet.mode]
                  }
                </div>
              </div>
            </div>
            <div
              style={{
                display: "flex",
                gap: 10,
                marginTop: 16,
              }}
            >
              {[
                {
                  v: archiveSheet.label,
                  l: "PUZZLE DATE",
                },
              ]
                .concat(
                  archiveSheet.mode === "prog"
                    ? [
                        {
                          v: String(archiveSheet.recs.length),
                          l: archiveSheet.recs.length === 1 ? "GUESS SO FAR" : "GUESSES SO FAR",
                        },
                      ]
                    : archiveSheet.mode === "won"
                      ? [
                          (archiveSheet.n || 0) > 0
                            ? {
                                v: String(archiveSheet.n),
                                l: "SOLVED IN",
                              }
                            : {
                                v: "✓",
                                l: "SOLVED",
                              },
                        ]
                      : [
                          {
                            v: "0",
                            l: "NO GUESSES YET",
                          },
                        ],
                )
                .map((item, index) => (
                  <div
                    key={index}
                    style={{
                      flex: 1,
                      textAlign: "center",
                      border: `1.5px solid ${colors.line}`,
                      borderRadius: 16,
                      padding: "12px 4px",
                    }}
                  >
                    <div style={headingStyle(18)}>{item.v}</div>
                    <div
                      style={{
                        fontSize: 9.5,
                        fontWeight: 900,
                        letterSpacing: ".6px",
                        color: colors.sub,
                      }}
                    >
                      {item.l}
                    </div>
                  </div>
                ))}
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 700,
                color: colors.sub,
                textAlign: "center",
                marginTop: 12,
              }}
            >
              {
                {
                  prog: "Your earlier guesses are saved — pick up right where you left off.",
                  won: "Already solved — replay it just for the fun of it.",
                  new: "A fresh puzzle from the past. No pressure, no losing.",
                }[archiveSheet.mode]
              }
            </div>
            <button
              className="pa3"
              onClick={() => {
                const sheet = archiveSheet;
                setArchiveSheet(null);
                startGame(sheet.game, "archive", {
                  day: sheet.day,
                  label: sheet.label,
                  key: sheet.key,
                  resume: sheet.mode === "prog" ? sheet.recs : null,
                });
              }}
              style={{
                ...buttonStyle(
                  GAME_COLORS[archiveSheet.game],
                  shadeColor(GAME_COLORS[archiveSheet.game], 0.74),
                ),
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                width: "100%",
                marginTop: 14,
                fontSize: 15,
                padding: 15,
              }}
            >
              <PlayIcon size={15} color="#fff" />
              <span>
                {
                  {
                    prog: "Continue playing",
                    won: "Replay puzzle",
                    new: "Play puzzle",
                  }[archiveSheet.mode]
                }
              </span>
            </button>
            <button
              onClick={() => setArchiveSheet(null)}
              style={{
                width: "100%",
                marginTop: 10,
                cursor: "pointer",
                fontFamily: "'Nunito',sans-serif",
                fontSize: 14,
                fontWeight: 900,
                color: colors.sub,
                background: "transparent",
                border: "none",
                padding: 10,
              }}
            >
              Later
            </button>
          </div>
        </div>
      )}
      {/* ── Sheet: confirm revealing the answer ── */}
      {showRevealConfirm && (
        <div style={{ position: "absolute", inset: 0, zIndex: 55 }}>
          <div onClick={() => setShowRevealConfirm(false)} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div style={{ textAlign: "center", ...headingStyle(23), marginTop: 6 }}>
              Reveal the answer?
            </div>
            <div
              style={{
                textAlign: "center",
                fontSize: 13.5,
                fontWeight: 700,
                color: colors.sub,
                marginTop: 4,
              }}
            >
              Shows the country name so you can type it in. The round keeps going and still counts
              as a win when you guess it.
            </div>
            <button
              className="pa3"
              onClick={revealAnswer}
              style={{
                ...buttonStyle(themeColor, themeShadow),
                width: "100%",
                marginTop: 16,
                fontSize: 15,
                padding: 15,
              }}
            >
              Show the answer
            </button>
            <button
              onClick={() => setShowRevealConfirm(false)}
              style={{
                width: "100%",
                marginTop: 10,
                cursor: "pointer",
                fontFamily: "'Nunito',sans-serif",
                fontSize: 14,
                fontWeight: 900,
                color: colors.sub,
                background: "transparent",
                border: "none",
                padding: 10,
              }}
            >
              Not now
            </button>
          </div>
        </div>
      )}
      {/* ── Sheet: mark a range of days as solved in the archive calendar ── */}
      {markDraft &&
        (() => {
          const draft = markDraft;
          const yesterday = getYesterday();
          const setDraft = (patch) => setMarkDraft((prev) => ({ ...prev, ...patch }));
          const validRange =
            draft.from && draft.to && draft.from <= draft.to && draft.from >= "2022-08-01";
          const dayCount = validRange
            ? Math.min(
                daysInRange(draft.from, draft.to > yesterday ? yesterday : draft.to).length,
                5000,
              )
            : 0;
          const canApply = validRange && draft.games.length > 0 && dayCount > 0;
          const color = GAME_COLORS[draft.games[0] || archiveGame];
          const stepBtn = {
            width: 30,
            height: 30,
            borderRadius: 9,
            border: `1.5px solid ${colors.line}`,
            background: colors.card,
            color: colors.ink,
            fontWeight: 900,
            fontSize: 16,
            cursor: "pointer",
            padding: 0,
            fontFamily: "'Nunito',sans-serif",
          };
          const dateInput = {
            width: "100%",
            boxSizing: "border-box",
            border: `1.5px solid ${colors.line}`,
            borderRadius: 12,
            background: colors.bg,
            color: colors.ink,
            fontFamily: "'Nunito',sans-serif",
            fontSize: 14,
            fontWeight: 800,
            padding: "10px 10px",
            marginTop: 8,
          };
          return (
            <div style={{ position: "absolute", inset: 0, zIndex: 55 }}>
              <div onClick={() => setMarkDraft(null)} style={backdropStyle} />
              <div
                className="gg-scroll"
                style={{ ...sheetStyle, maxHeight: "88%", overflowY: "auto" }}
              >
                {sheetHandle}
                <div style={{ textAlign: "center", ...headingStyle(23), marginTop: 6 }}>
                  Mark days as solved
                </div>
                <div
                  style={{
                    textAlign: "center",
                    fontSize: 13.5,
                    fontWeight: 700,
                    color: colors.sub,
                    marginTop: 4,
                  }}
                >
                  Fills the archive calendar for a period. Days already solved are left alone, and
                  today is skipped.
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 14 }}>
                  {GAME_IDS.map((gameId) => {
                    const active = draft.games.includes(gameId);
                    return (
                      <button
                        key={gameId}
                        onClick={() =>
                          setDraft({
                            games: active
                              ? draft.games.filter((id) => id !== gameId)
                              : [...draft.games, gameId],
                          })
                        }
                        style={{
                          border: `1.5px solid ${active ? GAME_COLORS[gameId] : colors.line}`,
                          cursor: "pointer",
                          fontFamily: "'Nunito',sans-serif",
                          fontSize: 13,
                          fontWeight: 900,
                          padding: "8px 14px",
                          borderRadius: 999,
                          background: active ? GAME_COLORS[gameId] : colors.card,
                          color: active ? "#fff" : colors.sub,
                        }}
                      >
                        {GAME_NAMES[gameId]}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
                  <div style={{ flex: 1 }}>
                    <div style={sectionLabelStyle}>FROM</div>
                    <input
                      type="date"
                      min="2022-08-01"
                      max={yesterday}
                      value={draft.from}
                      onChange={(event) => setDraft({ from: event.target.value })}
                      style={dateInput}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={sectionLabelStyle}>TO</div>
                    <input
                      type="date"
                      min="2022-08-01"
                      max={yesterday}
                      value={draft.to}
                      onChange={(event) => setDraft({ to: event.target.value })}
                      style={dateInput}
                    />
                  </div>
                </div>
                <div style={{ ...sectionLabelStyle, marginTop: 16 }}>GUESSES PER DAY</div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
                  <button
                    style={stepBtn}
                    onClick={() => setDraft({ guesses: Math.max(1, draft.guesses - 1) })}
                  >
                    −
                  </button>
                  <div
                    style={{
                      minWidth: 30,
                      textAlign: "center",
                      fontSize: 17,
                      fontWeight: 900,
                      color: colors.ink,
                    }}
                  >
                    {draft.guesses}
                  </div>
                  <button
                    style={stepBtn}
                    onClick={() => setDraft({ guesses: Math.min(10, draft.guesses + 1) })}
                  >
                    +
                  </button>
                </div>
                <label
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 10,
                    marginTop: 16,
                    fontSize: 13,
                    fontWeight: 800,
                    color: colors.ink,
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={draft.count}
                    onChange={(event) => setDraft({ count: event.target.checked })}
                    style={{ marginTop: 2, width: 18, height: 18, accentColor: color }}
                  />
                  <span>
                    Count in my statistics and streaks
                    <span style={{ display: "block", fontWeight: 700, color: colors.sub }}>
                      Off = only colour the calendar.
                    </span>
                  </span>
                </label>
                <button
                  className="pa3"
                  disabled={!canApply}
                  onClick={() => {
                    const added = markDaysSolved({
                      games: draft.games,
                      from: draft.from,
                      to: draft.to > yesterday ? yesterday : draft.to,
                      guesses: draft.guesses,
                      countInStats: draft.count,
                    });
                    setMarkDraft(null);
                    forceUpdate((n) => n + 1);
                    showToast(
                      added ? `Marked ${added} solved ✅` : "Those days were already solved",
                    );
                  }}
                  style={{
                    ...buttonStyle(color, themeShadow),
                    width: "100%",
                    marginTop: 18,
                    fontSize: 15,
                    padding: 15,
                    opacity: canApply ? 1 : 0.5,
                    cursor: canApply ? "pointer" : "default",
                  }}
                >
                  {canApply
                    ? `Mark ${dayCount} day${dayCount === 1 ? "" : "s"} solved`
                    : "Pick games and a valid period"}
                </button>
                <button
                  onClick={() => setMarkDraft(null)}
                  style={{
                    width: "100%",
                    marginTop: 10,
                    cursor: "pointer",
                    fontFamily: "'Nunito',sans-serif",
                    fontSize: 14,
                    fontWeight: 900,
                    color: colors.sub,
                    background: "transparent",
                    border: "none",
                    padding: 10,
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          );
        })()}
      {/* ── Sheet: add stats manually ── */}
      {addStatsDraft &&
        (() => {
          const draft = addStatsDraft;
          const isDaily = statsMode === "daily";
          const gameColor = GAME_COLORS[draft.game];
          const setDraft = (patch) => setAddStatsDraft((prev) => ({ ...prev, ...patch }));
          const stepWin = (index, delta) =>
            setDraft({
              wins: draft.wins.map((n, i) =>
                i === index ? Math.max(0, Math.min(999, n + delta)) : n,
              ),
            });
          const totalWins = draft.wins.reduce((a, b) => a + b, 0);
          const parseStreak = (value) =>
            value === "" ? null : Math.max(0, parseInt(value, 10) || 0);
          const hasAnything =
            totalWins > 0 ||
            draft.losses > 0 ||
            (isDaily && (draft.current !== "" || draft.best !== ""));
          const stepBtn = {
            width: 26,
            height: 26,
            borderRadius: 8,
            border: `1.5px solid ${colors.line}`,
            background: colors.card,
            color: colors.ink,
            fontWeight: 900,
            fontSize: 15,
            lineHeight: 1,
            cursor: "pointer",
            padding: 0,
            fontFamily: "'Nunito',sans-serif",
          };
          const numberInput = {
            width: "100%",
            boxSizing: "border-box",
            border: `1.5px solid ${colors.line}`,
            borderRadius: 12,
            background: colors.bg,
            color: colors.ink,
            fontFamily: "'Nunito',sans-serif",
            fontSize: 15,
            fontWeight: 800,
            padding: "10px 12px",
          };
          return (
            <div style={{ position: "absolute", inset: 0, zIndex: 55 }}>
              <div onClick={() => setAddStatsDraft(null)} style={backdropStyle} />
              <div
                className="gg-scroll"
                style={{ ...sheetStyle, maxHeight: "88%", overflowY: "auto" }}
              >
                {sheetHandle}
                <div style={{ textAlign: "center", ...headingStyle(23), marginTop: 6 }}>
                  Add stats manually
                </div>
                <div
                  style={{
                    textAlign: "center",
                    fontSize: 13.5,
                    fontWeight: 700,
                    color: colors.sub,
                    marginTop: 4,
                  }}
                >
                  {isDaily
                    ? "Adds to your daily statistics. Nothing is overwritten."
                    : "Adds to your practice statistics. Nothing is overwritten."}
                </div>
                <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 14 }}>
                  {GAME_IDS.map((gameId) => {
                    const active = draft.game === gameId;
                    return (
                      <button
                        key={gameId}
                        onClick={() => setDraft({ game: gameId })}
                        style={{
                          border: `1.5px solid ${active ? GAME_COLORS[gameId] : colors.line}`,
                          cursor: "pointer",
                          fontFamily: "'Nunito',sans-serif",
                          fontSize: 13,
                          fontWeight: 900,
                          padding: "8px 14px",
                          borderRadius: 999,
                          background: active ? GAME_COLORS[gameId] : colors.card,
                          color: active ? "#fff" : colors.sub,
                        }}
                      >
                        {GAME_NAMES[gameId]}
                      </button>
                    );
                  })}
                </div>
                <div style={{ ...sectionLabelStyle, marginTop: 16 }}>WINS BY NUMBER OF GUESSES</div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(5, 1fr)",
                    gap: 8,
                    marginTop: 8,
                  }}
                >
                  {draft.wins.map((count, index) => (
                    <div
                      key={index}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 4,
                        padding: "8px 0",
                        borderRadius: 14,
                        background: count > 0 ? `${gameColor}22` : colors.bg,
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 900, color: colors.sub }}>
                        {index === 9 ? "10+" : index + 1}
                      </div>
                      <div style={{ fontSize: 17, fontWeight: 900, color: colors.ink }}>
                        {count}
                      </div>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button style={stepBtn} onClick={() => stepWin(index, -1)}>
                          −
                        </button>
                        <button style={stepBtn} onClick={() => stepWin(index, 1)}>
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div style={{ ...sectionLabelStyle, marginTop: 16 }}>GAVE UP / LOST</div>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
                  <button
                    style={stepBtn}
                    onClick={() => setDraft({ losses: Math.max(0, draft.losses - 1) })}
                  >
                    −
                  </button>
                  <div
                    style={{
                      minWidth: 30,
                      textAlign: "center",
                      fontSize: 17,
                      fontWeight: 900,
                      color: colors.ink,
                    }}
                  >
                    {draft.losses}
                  </div>
                  <button
                    style={stepBtn}
                    onClick={() => setDraft({ losses: Math.min(999, draft.losses + 1) })}
                  >
                    +
                  </button>
                </div>
                {isDaily && (
                  <div style={{ display: "flex", gap: 12, marginTop: 16 }}>
                    <div style={{ flex: 1 }}>
                      <div style={sectionLabelStyle}>CURRENT STREAK</div>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        placeholder="Leave as is"
                        value={draft.current}
                        onChange={(event) => setDraft({ current: event.target.value })}
                        style={{ ...numberInput, marginTop: 8 }}
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={sectionLabelStyle}>BEST STREAK</div>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        placeholder="Leave as is"
                        value={draft.best}
                        onChange={(event) => setDraft({ best: event.target.value })}
                        style={{ ...numberInput, marginTop: 8 }}
                      />
                    </div>
                  </div>
                )}
                <button
                  className="pa3"
                  disabled={!hasAnything}
                  onClick={() => {
                    addManualStats(statsMode, draft.game, {
                      winsByGuess: draft.wins,
                      losses: draft.losses,
                      currentStreak: isDaily ? parseStreak(draft.current) : null,
                      bestStreak: isDaily ? parseStreak(draft.best) : null,
                    });
                    setAddStatsDraft(null);
                    forceUpdate((n) => n + 1);
                    showToast("Stats added ✅");
                  }}
                  style={{
                    ...buttonStyle(gameColor, themeShadow),
                    width: "100%",
                    marginTop: 18,
                    fontSize: 15,
                    padding: 15,
                    opacity: hasAnything ? 1 : 0.5,
                    cursor: hasAnything ? "pointer" : "default",
                  }}
                >
                  Add to {GAME_NAMES[draft.game]} stats
                </button>
                <button
                  onClick={() => setAddStatsDraft(null)}
                  style={{
                    width: "100%",
                    marginTop: 10,
                    cursor: "pointer",
                    fontFamily: "'Nunito',sans-serif",
                    fontSize: 14,
                    fontWeight: 900,
                    color: colors.sub,
                    background: "transparent",
                    border: "none",
                    padding: 10,
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          );
        })()}
      {/* ── Sheet: confirm stats reset ── */}
      {showResetConfirm && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 55,
          }}
        >
          <div onClick={() => setShowResetConfirm(false)} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 20,
                background: "#E5484D1F",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "4px auto 0",
              }}
            >
              <svg width={26} height={26} viewBox="0 0 20 20">
                <path
                  d="M3.5 5.5 H16.5 M8 5.5 V3.5 A1 1 0 0 1 9 2.5 H11 A1 1 0 0 1 12 3.5 V5.5 M5 5.5 L5.8 16 A1.5 1.5 0 0 0 7.3 17.5 H12.7 A1.5 1.5 0 0 0 14.2 16 L15 5.5"
                  fill="none"
                  stroke="#E5484D"
                  style={{
                    strokeWidth: 1.8,
                    strokeLinecap: "round",
                    strokeLinejoin: "round",
                  }}
                />
              </svg>
            </div>
            <div
              style={{
                textAlign: "center",
                ...headingStyle(23),
                marginTop: 10,
              }}
            >
              {statsMode === "daily" ? "Reset daily statistics?" : "Reset practice statistics?"}
            </div>
            <div
              style={{
                textAlign: "center",
                fontSize: 13.5,
                fontWeight: 700,
                color: colors.sub,
                marginTop: 4,
              }}
            >
              {statsMode === "daily"
                ? "Streaks, daily solve counts, distributions and archive results go back to zero. Practice stats are kept. This can't be undone."
                : "Practice solve counts and distributions go back to zero. Daily stats and streaks are kept. This can't be undone."}
            </div>
            <button
              className="pa3"
              onClick={() => {
                (statsMode === "daily" ? resetDailyStats : resetPracticeStats)();
                setShowResetConfirm(false);
                forceUpdate((n) => n + 1);
                showToast(
                  statsMode === "daily"
                    ? "Daily statistics reset — fresh start! 🌱"
                    : "Practice statistics reset 🌱",
                );
              }}
              style={{
                ...buttonStyle("#E5484D", "#A83338"),
                width: "100%",
                marginTop: 16,
                fontSize: 15,
                padding: 15,
              }}
            >
              {statsMode === "daily" ? "Reset daily stats" : "Reset practice stats"}
            </button>
            <button
              onClick={() => setShowResetConfirm(false)}
              style={{
                width: "100%",
                marginTop: 10,
                cursor: "pointer",
                fontFamily: "'Nunito',sans-serif",
                fontSize: 14,
                fontWeight: 900,
                color: colors.sub,
                background: "transparent",
                border: "none",
                padding: 10,
              }}
            >
              Keep my stats
            </button>
          </div>
        </div>
      )}
      {/* ── Sheet: reveal a hint ── */}
      {showHintModal && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 55,
          }}
        >
          <div onClick={() => setShowHintModal(false)} style={backdropStyle} />
          <div style={sheetStyle}>
            {sheetHandle}
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 20,
                background: themeTint,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                margin: "4px auto 0",
              }}
            >
              <BulbIcon size={28} color={themeColor} />
            </div>
            <div
              style={{
                textAlign: "center",
                ...headingStyle(23),
                marginTop: 10,
              }}
            >
              Need a nudge?
            </div>
            <div
              style={{
                textAlign: "center",
                fontSize: 13.5,
                fontWeight: 700,
                color: colors.sub,
                marginTop: 4,
              }}
            >
              Reveal a hint to help narrow it down.
            </div>
            <button
              className="pa3"
              onClick={() => {
                setShowHintModal(false);
                unlockHint();
              }}
              style={{
                ...buttonStyle(themeColor, themeShadow),
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                width: "100%",
                marginTop: 16,
                fontSize: 15,
                padding: 15,
              }}
            >
              <BulbIcon size={16} color="#fff" />
              <span>Reveal hint</span>
            </button>
            <button
              onClick={() => setShowHintModal(false)}
              style={{
                width: "100%",
                marginTop: 10,
                cursor: "pointer",
                fontFamily: "'Nunito',sans-serif",
                fontSize: 14,
                fontWeight: 900,
                color: colors.sub,
                background: "transparent",
                border: "none",
                padding: 10,
              }}
            >
              No thanks
            </button>
          </div>
        </div>
      )}
      {toast && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 118,
            display: "flex",
            justifyContent: "center",
            zIndex: 70,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              background: colors.ink,
              color: colors.bg,
              borderRadius: 999,
              padding: "10px 18px",
              fontSize: 13,
              fontWeight: 800,
              boxShadow: "0 8px 20px rgba(0,0,0,.25)",
              animation: anim ? "pop .4s cubic-bezier(.2,1.6,.4,1) both" : "none",
            }}
          >
            {toast}
          </div>
        </div>
      )}
      {/* ── Splash screen ── */}
      {splashStage > 0 && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 90,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(150deg,#4E7CF6 0%,#7C5CF0 100%)",
            animation: splashStage === 2 ? "fadeout .45s ease both" : "none",
          }}
        >
          <div
            style={{
              position: "relative",
              width: 168,
              height: 168,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              animation: "pop .6s cubic-bezier(.2,1.6,.4,1) both",
            }}
          >
            <div
              style={{
                position: "absolute",
                inset: -30,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle,rgba(255,255,255,.28) 0%,rgba(255,255,255,0) 68%)",
              }}
            />
            <SplashAnimation size={168} />
          </div>
          <div
            style={{
              fontFamily: "'Baloo 2',sans-serif",
              fontSize: 40,
              fontWeight: 800,
              color: "#fff",
              marginTop: 20,
              animation: "up .5s ease .18s both",
            }}
          >
            GeoGuru
          </div>
          <div
            style={{
              fontSize: 14.5,
              fontWeight: 800,
              color: "rgba(255,255,255,.75)",
              marginTop: 2,
              animation: "up .5s ease .32s both",
            }}
          >
            How well do you know the world?
          </div>
          <div
            style={{
              display: "flex",
              gap: 9,
              marginTop: 22,
              animation: "up .5s ease .46s both",
            }}
          >
            {["#9DC1FF", "#8FE3B4", "#FFB3C4"].map((item, index) => (
              <div
                key={item}
                style={{
                  width: 11,
                  height: 11,
                  borderRadius: "50%",
                  background: item,
                  animation: `dotb 1.3s ease-in-out infinite ${0.18 * index}s`,
                }}
              />
            ))}
          </div>
        </div>
      )}
      {/* ── Bottom tab bar ── */}
      {onMainTabs && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            zIndex: 20,
            background: colors.card,
            borderTop: `1.5px solid ${colors.line}`,
            boxShadow: "0 -6px 20px rgba(24,18,40,.08)",
            padding: "8px 10px calc(env(safe-area-inset-bottom, 0px) + 6px)",
            display: "flex",
          }}
        >
          {[
            ["home", "Home"],
            ["archive", "Archive"],
            ["stats", "Stats"],
            ["awards", "Awards"],
            ["settings", "Settings"],
          ].map((item) => {
            let [id, label] = item;
            const active = tab === id;
            return (
              <button
                key={id}
                onClick={() => {
                  setTab(id);
                  setOverlay(null);
                  setGame(null);
                }}
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 3,
                  padding: "9px 0 7px",
                  borderRadius: 20,
                  border: "none",
                  cursor: "pointer",
                  fontFamily: "'Nunito',sans-serif",
                  background: active ? `${accent}22` : "transparent",
                  color: active ? accent : colors.sub,
                  transition: "all .2s",
                }}
              >
                {renderTabIcon(id)}
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 900,
                    letterSpacing: ".3px",
                  }}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
