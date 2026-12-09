// =====================================================
// NIGFILM - interstitial ad breaks for the movie player
// =====================================================
// Rules (Android app, free users only - the caller passes `enabled`):
//  1. Before playback starts: one interstitial, then the film plays.
//  2. Each ad unlocks only the next N minutes of the FILM (default 5,
//     server can override): watch the pre-roll -> minutes 0-5 open.
//     At minute 5: "Ad in 5..." -> pause -> interstitial -> minutes 5-10
//     open, and so on. Seeking past the open part jumps back to the
//     limit and asks for the next ad first.
//  - Never shown while the app is in the background.
//  - If an ad fails to load/show, the film stays LOCKED (paused) until an
//    ad is watched or the user buys the film / gets Premium.
//  - Seeking forward does not count as watched time.
// Buyers of the film and Premium users get `enabled = false`: no ads.
//
// Ad source (Admin -> "Talla / Ads"):
//  - "admob": AdMob; if it fails, a house ad ("My Ads") instead.
//  - "house": house ads; AdMob only when there is no house ad.
//  - "mixed": alternate AdMob / house ad, each falling back to the other.
//  - AdMob OFF: house ads only. AdMob OFF and no house ads: no ads at all
//    (same as the old kill switch).
//  A finished house ad counts exactly like a watched AdMob ad.

import { useEffect, useRef, useState } from "react";
import { HouseAdOverlay } from "./HouseAds";
import { pickHouseAd } from "./houseAdUtils";
import {
  AD_COUNTDOWN_SECONDS,
  AD_INTERVAL_MINUTES_DEFAULT,
  isAdMobSupported,
  isAppInForeground,
  loadAdConfig,
  onForegroundChange,
  preloadInterstitial,
  showInterstitialAd,
} from "./admob";

// Don't start a mid-film ad when the film is about to end.
const SKIP_NEAR_END_SECONDS = 30;

// Largest timeupdate jump still counted as normal playback (seeks are bigger).
const MAX_PLAYBACK_STEP_SECONDS = 2.5;

function exitFullscreenSafe() {
  try {
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (
      document.webkitFullscreenElement &&
      document.webkitExitFullscreen
    ) {
      document.webkitExitFullscreen();
    }
  } catch {
    // ignore
  }
}

export function useInterstitialBreaks({
  enabled,
  playerRef,
  apiUrl,
  filmId,
}) {
  const [countdown, setCountdown] = useState(null);
  const [adActive, setAdActive] = useState(false);
  const [locked, setLocked] = useState(false);
  const lockedRef = useRef(false);
  // House ad on screen: { ad, key } or null.
  const [houseAd, setHouseAd] = useState(null);
  const houseResolveRef = useRef(null);
  const lastHouseAdIdRef = useRef(null);
  const breakCountRef = useRef(0);
  const apiUrlRef = useRef(apiUrl);
  apiUrlRef.current = apiUrl;

  const enabledRef = useRef(false);
  const serverEnabledRef = useRef(true);
  const admobEnabledRef = useRef(true);
  const sourceModeRef = useRef("admob");
  const houseAdsRef = useRef([]);
  const intervalSecondsRef = useRef(AD_INTERVAL_MINUTES_DEFAULT * 60);

  const prerollDoneRef = useRef(false);
  const playbackStartedRef = useRef(false);
  const watchedRef = useRef(0);
  // Film position (seconds) the viewer may watch up to. null = no ad yet.
  const allowedUntilRef = useRef(null);
  const lastSecondsRef = useRef(null);
  const durationRef = useRef(0);
  const busyRef = useRef(false);
  const countdownTimerRef = useRef(null);
  const lockResumeAtRef = useRef(0);

  // Android app: AdMob + My Ads. Website: My Ads only.
  enabledRef.current = Boolean(enabled);

  // Handlers are created once; they only use refs and state setters.
  const [api] = useState(() => {
    const isActive = () =>
      enabledRef.current && serverEnabledRef.current;

    function applyConfig(config) {
      const native = isAdMobSupported();
      const houseCount = Array.isArray(config.houseAds) ? config.houseAds.length : 0;
      // Website has no AdMob: only My Ads can run there.
      serverEnabledRef.current = native ? Boolean(config.enabled) : houseCount > 0;
      admobEnabledRef.current = native && config.admobEnabled !== false;
      sourceModeRef.current = config.sourceMode || "admob";
      houseAdsRef.current = Array.isArray(config.houseAds) ? config.houseAds : [];
      intervalSecondsRef.current = Math.max(
        60,
        Math.round(config.intervalMinutes * 60)
      );
    }

    // Shows one house ad; resolves { shown: true } when "Continue" is tapped.
    function showHouseAd() {
      const ad = pickHouseAd(houseAdsRef.current, lastHouseAdIdRef.current);
      if (!ad || !isAppInForeground()) return Promise.resolve({ shown: false });
      lastHouseAdIdRef.current = ad.id;
      exitFullscreenSafe();
      return new Promise((resolve) => {
        houseResolveRef.current = resolve;
        setHouseAd({ ad, key: `${ad.id}-${Date.now()}` });
      });
    }

    function finishHouseAd(shown) {
      const resolve = houseResolveRef.current;
      houseResolveRef.current = null;
      setHouseAd(null);
      resolve?.({ shown });
    }

    // One ad from the source the admin picked, falling back to the other.
    async function showAnyAd() {
      const admob = admobEnabledRef.current;
      const house = houseAdsRef.current.length > 0;
      const mode = sourceModeRef.current;
      breakCountRef.current += 1;

      let order;
      if (!admob) order = ["house"];
      else if (mode === "house") order = ["house", "admob"];
      else if (mode === "mixed") {
        order = breakCountRef.current % 2 === 1 ? ["admob", "house"] : ["house", "admob"];
      } else order = ["admob", "house"];

      for (const source of order) {
        if (source === "house" && !house) continue;
        if (!isAppInForeground()) return { shown: false };
        const result =
          source === "admob" ? await showInterstitialAd() : await showHouseAd();
        if (result?.shown) return result;
      }
      return { shown: false };
    }

    function cancelCountdown() {
      if (countdownTimerRef.current) {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      setCountdown(null);
    }

    function getCurrentTime(player) {
      return new Promise((resolve) => {
        let done = false;
        const fallback = () => {
          if (done) return;
          done = true;
          resolve(lastSecondsRef.current || 0);
        };
        setTimeout(fallback, 800);
        try {
          player.getCurrentTime((value) => {
            if (done) return;
            done = true;
            const n = Number(value);
            resolve(
              Number.isFinite(n) ? n : lastSecondsRef.current || 0
            );
          });
        } catch {
          fallback();
        }
      });
    }

    async function runAdBreak(forcedResumeAt) {
      const player = playerRef.current;

      if (!player || busyRef.current) return;

      // Never show an ad while the app is not on screen.
      if (!isAppInForeground()) return;

      busyRef.current = true;
      setAdActive(true);

      let resumeAt = 0;
      let adShown = false;

      try {
        try {
          player.pause();
        } catch {
          // ignore
        }

        resumeAt = Number.isFinite(forcedResumeAt)
          ? forcedResumeAt
          : await getCurrentTime(player);

        // Never resume beyond the part already paid for with ads.
        if (
          allowedUntilRef.current !== null &&
          resumeAt > allowedUntilRef.current
        ) {
          resumeAt = allowedUntilRef.current;
        }

        // Pick up admin changes (cached a few minutes).
        try {
          applyConfig(await loadAdConfig(apiUrlRef.current));
        } catch {
          // keep the last config
        }

        // Resolves when the ad closes, or right away if no ad could be shown.
        const result = isActive() ? await showAnyAd() : { shown: false };
        adShown = Boolean(result?.shown);
      } catch {
        adShown = false;
      } finally {
        lastSecondsRef.current = null;

        const current = playerRef.current;

        // No ad -> no film. Stay paused behind the lock screen
        // (only when the app is on screen; background is not a failure).
        const mustLock =
          !adShown && isActive() && isAppInForeground();

        if (mustLock) {
          exitFullscreenSafe();
          lockedRef.current = true;
          setLocked(true);
          lockResumeAtRef.current = resumeAt;
          try {
            current?.pause();
          } catch {
            // ignore
          }
        } else {
          watchedRef.current = 0;
          if (adShown) {
            // This ad opens the next N minutes of the film.
            allowedUntilRef.current =
              Math.max(allowedUntilRef.current ?? 0, resumeAt) +
              intervalSecondsRef.current;
          }
          lockedRef.current = false;
          setLocked(false);
        }

        if (current && !mustLock) {
          try {
            if (resumeAt > 0) current.setCurrentTime(resumeAt);
          } catch {
            // ignore
          }

          if (isAppInForeground()) {
            try {
              current.play();
            } catch {
              // user can press play
            }
          }
        }

        setAdActive(false);
        busyRef.current = false;
      }
    }

    function startCountdown() {
      if (countdownTimerRef.current || busyRef.current) return;
      if (!isAppInForeground()) return;

      // The overlay is drawn by the app, so leave the iframe's fullscreen
      // mode to make sure the "Ad in 5..." warning is actually visible.
      exitFullscreenSafe();

      let left = AD_COUNTDOWN_SECONDS;
      setCountdown(left);

      countdownTimerRef.current = setInterval(() => {
        if (!isAppInForeground() || !isActive()) {
          cancelCountdown();
          return;
        }

        left -= 1;

        if (left <= 0) {
          clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
          setCountdown(null);
          runAdBreak();
        } else {
          setCountdown(left);
        }
      }, 1000);
    }

    function enforceLock() {
      if (!lockedRef.current || !isActive()) return false;
      try {
        playerRef.current?.pause();
      } catch {
        // ignore
      }
      return true;
    }

    function retryAd() {
      if (busyRef.current) return;
      runAdBreak(lockResumeAtRef.current);
    }

    function handlePlay() {
      if (enforceLock()) return;
      if (
        !isActive() ||
        prerollDoneRef.current ||
        playbackStartedRef.current ||
        busyRef.current
      ) {
        return;
      }

      prerollDoneRef.current = true;
      runAdBreak();
    }

    function handleTimeUpdate(seconds, duration) {
      if (Number.isFinite(duration) && duration > 0) {
        durationRef.current = duration;
      }

      if (enforceLock()) return;

      if (!Number.isFinite(seconds)) return;

      const last = lastSecondsRef.current;
      lastSecondsRef.current = seconds;

      if (busyRef.current || last === null) return;

      const delta = seconds - last;

      if (!playbackStartedRef.current && delta > 0 && delta <= MAX_PLAYBACK_STEP_SECONDS) {
        playbackStartedRef.current = true;

        // Pre-roll fallback when the "play" event was missed (autoplay).
        if (isActive() && !prerollDoneRef.current) {
          prerollDoneRef.current = true;
          runAdBreak();
          return;
        }
      }

      if (!isActive()) return;

      const limit = allowedUntilRef.current;

      // No ad watched yet (pre-roll still running or failed -> locked).
      if (limit === null) return;

      // The rest of the film is shorter than 30 s: let it finish.
      const total = durationRef.current;
      if (total > 0 && total - limit < SKIP_NEAR_END_SECONDS) return;

      // Past the open part (played on, or seeked ahead): go back to the
      // limit and show the next ad before anything more is watched.
      if (seconds > limit + 1) {
        cancelCountdown();
        try {
          playerRef.current?.pause();
          playerRef.current?.setCurrentTime(limit);
        } catch {
          // ignore
        }
        lastSecondsRef.current = limit;
        runAdBreak(limit);
        return;
      }

      // Warn a few seconds before the limit.
      if (
        seconds >= limit - AD_COUNTDOWN_SECONDS &&
        !countdownTimerRef.current
      ) {
        startCountdown();
      }
    }

    function reset() {
      cancelCountdown();
      if (houseResolveRef.current) finishHouseAd(false);
      lockedRef.current = false;
      setLocked(false);
      prerollDoneRef.current = false;
      playbackStartedRef.current = false;
      watchedRef.current = 0;
      allowedUntilRef.current = null;
      lastSecondsRef.current = null;
      durationRef.current = 0;
    }

    return {
      handlePlay,
      handleTimeUpdate,
      cancelCountdown,
      reset,
      retryAd,
      finishHouseAd,
      applyConfig,
      unlock() {
        lockedRef.current = false;
        setLocked(false);
      },
    };
  });

  // New film = fresh pre-roll and timer.
  useEffect(() => {
    api.reset();
  }, [api, filmId]);

  // Load interval / kill switch from the server and preload the first ad.
  useEffect(() => {
    if (!enabled) {
      api.cancelCountdown();
      api.unlock();
      return undefined;
    }

    let cancelled = false;

    loadAdConfig(apiUrl).then((config) => {
      if (cancelled) return;

      api.applyConfig(config);

      // Get an AdMob ad ready when AdMob may be used.
      if (
        isAdMobSupported() &&
        config.admobEnabled !== false &&
        (config.sourceMode !== "house" || !config.houseAds?.length)
      ) {
        preloadInterstitial();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [api, enabled, apiUrl]);

  // App sent to the background: drop any pending countdown.
  useEffect(
    () =>
      onForegroundChange((active) => {
        if (!active) api.cancelCountdown();
      }),
    [api]
  );

  useEffect(
    () => () => {
      api.cancelCountdown();
      if (houseResolveRef.current) api.finishHouseAd(false);
    },
    [api]
  );

  return {
    countdown,
    adActive,
    locked,
    houseAd,
    finishHouseAd: api.finishHouseAd,
    retryAd: api.retryAd,
    handlePlay: api.handlePlay,
    handleTimeUpdate: api.handleTimeUpdate,
  };
}

export function AdBreakOverlay({
  countdown,
  adActive,
  locked,
  onRetry,
  language,
  houseAd,
  onHouseAdDone,
  apiUrl,
}) {
  const hausa = language === "HAUSA";

  if (houseAd?.ad) {
    return (
      <HouseAdOverlay
        key={houseAd.key}
        ad={houseAd.ad}
        language={language}
        apiUrl={apiUrl}
        onDone={() => onHouseAdDone?.(true)}
      />
    );
  }

  if (locked && !adActive) {
    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 41,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: "12px",
          background: "rgba(0,0,0,.9)",
          color: "#fff",
          textAlign: "center",
          padding: "18px",
        }}
      >
        <div style={{ fontWeight: 900, fontSize: "15px" }}>
          {hausa
            ? "Talla bai samu ba. Sai ka kalli talla ko ka siya film domin ci gaba."
            : "No ad available. Watch an ad or buy the film to continue."}
        </div>
        <button
          type="button"
          onClick={onRetry}
          style={{
            padding: "10px 18px",
            borderRadius: "999px",
            border: "none",
            background: "#d4af37",
            color: "#111",
            fontWeight: 900,
            fontSize: "14px",
          }}
        >
          {hausa ? "Sake gwada talla" : "Try ad again"}
        </button>
      </div>
    );
  }

  if (adActive) {
    return (
      <div
        style={{
          position: "absolute",
          inset: 0,
          zIndex: 40,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "rgba(0,0,0,.78)",
          color: "#fff",
          fontWeight: 900,
          fontSize: "15px",
          textAlign: "center",
          padding: "16px",
        }}
      >
        {hausa ? "Ana loda talla..." : "Loading ad..."}
      </div>
    );
  }

  if (countdown === null || countdown === undefined) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: "absolute",
        top: "12px",
        right: "12px",
        zIndex: 40,
        padding: "8px 12px",
        borderRadius: "999px",
        background: "rgba(0,0,0,.72)",
        border: "1px solid rgba(255,255,255,.35)",
        color: "#fff",
        fontWeight: 900,
        fontSize: "13px",
        pointerEvents: "none",
      }}
    >
      {hausa ? `Talla cikin ${countdown}…` : `Ad in ${countdown}…`}
    </div>
  );
}
