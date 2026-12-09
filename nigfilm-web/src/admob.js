// =====================================================
// NIGFILM - AdMob interstitial ads (Android app only)
// =====================================================
// Web users never load or see any of this: every entry point checks
// isAdMobSupported() first, which is true only inside the native
// Android (Capacitor) app.
//
// Who sees ads is decided by the caller (BunnyMoviePlayer via the
// details page): free users only. Buyers of a film and Premium users
// never get ads.

import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import {
  AdMob,
  AdmobConsentStatus,
  InterstitialAdPluginEvents,
} from "@capacitor-community/admob";

// -----------------------------------------------------
// CONFIG
// -----------------------------------------------------

// Minutes of real playback between two mid-film ads.
// The server can override it (ADMOB_INTERSTITIAL_INTERVAL_MINUTES on the
// backend, returned by /api/app-version), this is the fallback.
export const AD_INTERVAL_MINUTES_DEFAULT = 5;

// "Ad in 5..." countdown shown before every mid-film ad.
export const AD_COUNTDOWN_SECONDS = 5;

// Max time to wait for an ad to load before we just continue the film.
export const AD_LOAD_TIMEOUT_MS = 8000;

// Real NIGFILM interstitial unit (release builds).
const REAL_INTERSTITIAL_ID =
  "ca-app-pub-6276232407999950/6105471127";

// Google's official Android test interstitial unit.
const TEST_INTERSTITIAL_ID =
  "ca-app-pub-3940256099942544/1033173712";

// Test ads in `vite` dev mode, or when the app is built with
// VITE_ADMOB_TEST_ADS=true. A normal `npm run build` uses REAL ads.
export const ADMOB_TEST_MODE =
  Boolean(import.meta.env.DEV) ||
  String(import.meta.env.VITE_ADMOB_TEST_ADS || "")
    .trim()
    .toLowerCase() === "true";

const INTERSTITIAL_ID = ADMOB_TEST_MODE
  ? TEST_INTERSTITIAL_ID
  : REAL_INTERSTITIAL_ID;

// -----------------------------------------------------
// PLATFORM / APP STATE
// -----------------------------------------------------

export function isAdMobSupported() {
  try {
    return (
      Capacitor.isNativePlatform() &&
      Capacitor.getPlatform() === "android"
    );
  } catch {
    return false;
  }
}

let appIsActive = true;
let appStateListenerAdded = false;
const foregroundSubscribers = new Set();

function ensureAppStateListener() {
  if (appStateListenerAdded || !isAdMobSupported()) {
    return;
  }

  appStateListenerAdded = true;

  try {
    CapacitorApp.addListener("appStateChange", ({ isActive }) => {
      appIsActive = Boolean(isActive);
      foregroundSubscribers.forEach((fn) => {
        try {
          fn(appIsActive);
        } catch {
          // ignore subscriber errors
        }
      });
    });
  } catch {
    // If the listener can't be added we fall back to document visibility.
  }
}

// True only when the app is open on screen. Ads are never shown otherwise.
export function isAppInForeground() {
  ensureAppStateListener();

  const visible =
    typeof document === "undefined" ||
    document.visibilityState !== "hidden";

  return appIsActive && visible;
}

export function onForegroundChange(fn) {
  ensureAppStateListener();
  foregroundSubscribers.add(fn);
  return () => foregroundSubscribers.delete(fn);
}

// -----------------------------------------------------
// SERVER CONFIG (interval + kill switch)
// -----------------------------------------------------

// Admin panel (Talla / Ads) decides: AdMob on/off, minutes each ad unlocks,
// ad source mode ("admob" | "house" | "mixed") and the owner's house ads.
// Cached for a few minutes so a change in admin reaches running apps.
const AD_CONFIG_TTL_MS = 5 * 60 * 1000;
const AD_MODES = ["admob", "house", "mixed"];

let adConfigPromise = null;
let adConfigLoadedAt = 0;

function readHouseAds(apiUrl) {
  return fetch(`${apiUrl}/api/house-ads`, { cache: "no-store" })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => (Array.isArray(data?.ads) ? data.ads : []))
    .catch(() => []);
}

export function loadAdConfig(apiUrl) {
  if (adConfigPromise && Date.now() - adConfigLoadedAt < AD_CONFIG_TTL_MS) {
    return adConfigPromise;
  }

  const fallback = {
    enabled: true,
    admobEnabled: true,
    intervalMinutes: AD_INTERVAL_MINUTES_DEFAULT,
    sourceMode: "admob",
    houseAds: [],
  };

  const previous = adConfigPromise;
  adConfigLoadedAt = Date.now();

  adConfigPromise = fetch(`${apiUrl}/api/app-version`, {
    cache: "no-store",
  })
    .then((res) => res.json())
    .then(async (data) => {
      const ads = data?.ads || {};
      const minutes = Number(ads.interstitialIntervalMinutes);
      const admobEnabled =
        typeof ads.admobEnabled === "boolean"
          ? ads.admobEnabled
          : ads.interstitialEnabled !== false;
      const sourceMode = AD_MODES.includes(ads.sourceMode)
        ? ads.sourceMode
        : "admob";
      // Older servers have no house ads; skip the extra request.
      const houseAds =
        Number(ads.houseAdsCount) > 0 ? await readHouseAds(apiUrl) : [];

      return {
        // Ads run when AdMob is on or there is at least one house ad.
        enabled: admobEnabled || houseAds.length > 0,
        admobEnabled,
        intervalMinutes:
          Number.isFinite(minutes) && minutes > 0
            ? minutes
            : AD_INTERVAL_MINUTES_DEFAULT,
        sourceMode,
        houseAds,
      };
    })
    .catch(() => {
      // Offline: keep the last good config, retry on the next call.
      adConfigLoadedAt = 0;
      return previous || fallback;
    });

  return adConfigPromise;
}

// -----------------------------------------------------
// INIT + UMP CONSENT (GDPR)
// -----------------------------------------------------

let initPromise = null;

// Resolves true when ads may be requested.
export function initAdMob() {
  if (!isAdMobSupported()) {
    return Promise.resolve(false);
  }

  if (initPromise) {
    return initPromise;
  }

  ensureAppStateListener();

  initPromise = (async () => {
    let canRequestAds = true;

    try {
      let consentInfo = await AdMob.requestConsentInfo();

      if (
        consentInfo?.isConsentFormAvailable &&
        consentInfo?.status === AdmobConsentStatus.REQUIRED
      ) {
        consentInfo = await AdMob.showConsentForm();
      }

      canRequestAds = consentInfo?.canRequestAds !== false;
    } catch (error) {
      // Consent lookup failed (offline etc). Outside the EEA/UK consent is
      // not required, so we still try; Google's SDK itself respects any
      // consent state already stored on the device.
      console.warn("ADMOB CONSENT ERROR:", error);
    }

    if (!canRequestAds) {
      return false;
    }

    try {
      await AdMob.initialize({
        initializeForTesting: ADMOB_TEST_MODE,
      });
      return true;
    } catch (error) {
      console.warn("ADMOB INIT ERROR:", error);
      return false;
    }
  })();

  // Let a later call retry if init failed.
  initPromise.then((ok) => {
    if (!ok) {
      initPromise = null;
    }
  });

  return initPromise;
}

// Lets a user change their consent later (optional; e.g. a settings link).
export async function showAdPrivacyOptions() {
  if (!isAdMobSupported()) return;
  try {
    await AdMob.showPrivacyOptionsForm();
  } catch {
    // not required in this region
  }
}

// -----------------------------------------------------
// INTERSTITIAL
// -----------------------------------------------------

let interstitialReady = false;
let preparePromise = null;

function timeout(ms, value) {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

export function preloadInterstitial() {
  if (!isAdMobSupported()) {
    return Promise.resolve(false);
  }

  if (interstitialReady) {
    return Promise.resolve(true);
  }

  if (preparePromise) {
    return preparePromise;
  }

  preparePromise = initAdMob()
    .then((ok) => {
      if (!ok) return false;

      return AdMob.prepareInterstitial({
        adId: INTERSTITIAL_ID,
        isTesting: ADMOB_TEST_MODE,
      }).then(() => {
        interstitialReady = true;
        return true;
      });
    })
    .catch((error) => {
      console.warn("ADMOB INTERSTITIAL LOAD ERROR:", error);
      interstitialReady = false;
      return false;
    })
    .finally(() => {
      preparePromise = null;
    });

  return preparePromise;
}

let showing = false;

// Shows one interstitial and resolves when it is closed.
// Never throws, never blocks forever: resolves { shown: false } when the ad
// can't load in time, fails to show, or the app is in the background.
export async function showInterstitialAd() {
  if (!isAdMobSupported() || showing) {
    return { shown: false };
  }

  if (!isAppInForeground()) {
    return { shown: false };
  }

  if (!interstitialReady) {
    const loaded = await Promise.race([
      preloadInterstitial(),
      timeout(AD_LOAD_TIMEOUT_MS, false),
    ]);

    if (!loaded || !interstitialReady) {
      return { shown: false };
    }
  }

  // Re-check: the user may have left the app while the ad was loading.
  if (!isAppInForeground()) {
    return { shown: false };
  }

  showing = true;
  interstitialReady = false; // an interstitial can be shown only once

  const handles = [];
  let finish;
  const closed = new Promise((resolve) => {
    finish = resolve;
  });

  try {
    handles.push(
      await AdMob.addListener(InterstitialAdPluginEvents.Dismissed, () =>
        finish({ shown: true })
      )
    );
    handles.push(
      await AdMob.addListener(InterstitialAdPluginEvents.FailedToShow, () =>
        finish({ shown: false })
      )
    );

    await AdMob.showInterstitial();

    // Safety net so the film can never stay stuck behind an ad.
    const result = await Promise.race([
      closed,
      timeout(3 * 60 * 1000, { shown: true }),
    ]);

    return result;
  } catch (error) {
    console.warn("ADMOB INTERSTITIAL SHOW ERROR:", error);
    return { shown: false };
  } finally {
    handles.forEach((h) => {
      try {
        h.remove();
      } catch {
        // ignore
      }
    });
    showing = false;

    // Get the next one ready in the background.
    setTimeout(() => {
      preloadInterstitial();
    }, 1000);
  }
}
