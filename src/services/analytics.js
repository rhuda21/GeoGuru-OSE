/**
 * Firebase Analytics wrapper (native only).
 */
import { FirebaseAnalytics } from "@capacitor-firebase/analytics";
import { Capacitor } from "@capacitor/core";

export const analyticsEnabled = Capacitor.isNativePlatform();

export function logEvent(name, params) {
  if (analyticsEnabled) {
    FirebaseAnalytics.logEvent({
      name,
      params: params || {},
    }).catch(() => {});
  }
}
