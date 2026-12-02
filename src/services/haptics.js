/**
 * Custom Windows haptics plugin and platform flag.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

export const WinHaptics = registerPlugin("WinHaptics");

export const IS_ANDROID = Capacitor.getPlatform() === "android";
