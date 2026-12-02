/**
 * Daily 9:00 reminder notifications for the next 7 days.
 */
import { LocalNotifications } from "@capacitor/local-notifications";
import { GAME_NAMES } from "../game/games";

const GAME_LIST_TEXT = `${GAME_NAMES.globle}, ${GAME_NAMES.worldle} and ${GAME_NAMES.flagle}`;

const REMINDER_MESSAGES = [
  ["🌍 Fresh puzzles just dropped!", `Three new countries are hiding — ${GAME_LIST_TEXT} await.`],
  ["🗺️ Your daily world tour is ready", "Can you solve all three puzzles before breakfast?"],
  ["🚩 Today's flag won't guess itself", `New ${GAME_LIST_TEXT} puzzles are live.`],
  ["🧭 Time to explore!", "Three fresh geography puzzles are waiting for you."],
  ["🌋 New day, new countries", "The daily trio has arrived — come and claim your flags."],
  ["✈️ Daily boarding call", "Your GeoGuru puzzles for today are ready for takeoff."],
  ["🏝️ A new mystery country awaits", "Solve today's three puzzles and light up your map."],
];

export const notificationIdForDate = (date) =>
  10000 * date.getFullYear() + 100 * (date.getMonth() + 1) + date.getDate();

export async function getNotificationPermission() {
  try {
    const status = await LocalNotifications.checkPermissions();
    if (status.display === "granted" || status.display === "denied") {
      return status.display;
    }
    return "prompt";
  } catch {
    return "denied";
  }
}

export async function requestNotificationPermission() {
  try {
    return (await LocalNotifications.requestPermissions()).display === "granted";
  } catch {
    return false;
  }
}

export async function cancelAllReminders() {
  try {
    const pending = await LocalNotifications.getPending();
    if (pending.notifications.length) {
      await LocalNotifications.cancel({
        notifications: pending.notifications.map((n) => ({
          id: n.id,
        })),
      });
    }
  } catch {}
}

export async function scheduleDailyReminders(streak) {
  try {
    await cancelAllReminders();
    const now = new Date();
    const notifications = [];
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset, 9, 0, 0);
      if (at <= now) {
        continue;
      }
      const [title, defaultBody] =
        REMINDER_MESSAGES[notificationIdForDate(at) % REMINDER_MESSAGES.length];
      const body =
        notifications.length === 0 && streak >= 2
          ? `Your ${streak}-day streak is on the line — three new puzzles await!`
          : defaultBody;
      notifications.push({
        id: notificationIdForDate(at),
        title,
        body,
        schedule: {
          at,
          allowWhileIdle: true,
        },
      });
    }
    if (notifications.length) {
      await LocalNotifications.schedule({
        notifications: notifications,
      });
    }
  } catch {}
}
