/**
 * AdMob setup: ad unit IDs, lazy initialisation and shared banner state.
 */
import { AdMob } from "@capacitor-community/admob";
import { Capacitor } from "@capacitor/core";

export const adsEnabled = Capacitor.isNativePlatform();

export const AD_UNIT_IDS =
  Capacitor.getPlatform() === "ios"
    ? {
        banner: "ca-app-pub-1851068468056357/6231709301",
        interstitial: "ca-app-pub-1851068468056357/5316982801",
        rewarded: "ca-app-pub-1851068468056357/7543690896",
      }
    : {
        banner: "ca-app-pub-1851068468056357/6086935159",
        interstitial: "ca-app-pub-1851068468056357/7586659598",
        rewarded: "ca-app-pub-1851068468056357/6685904798",
      };

let adMobInitPromise = null;

export function initAdMob() {
  if (!adMobInitPromise) {
    adMobInitPromise = AdMob.initialize().catch(() => {
      adMobInitPromise = null;
    });
  }
  return adMobInitPromise;
}
/** Banner ad state shared between the game screens and the keyboard handlers. */
export const bannerState = {
  shown: false,
  requested: false,
  sizeListener: null,
  loadedListener: null,
  height: 0,
};
