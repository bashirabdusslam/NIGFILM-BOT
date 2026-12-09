// =====================================================
// NIGFILM - interstitial ad breaks for the movie player
// =====================================================
// Rules (Android app, free users only - the caller passes `enabled`):
//  1. Before playback starts: one interstitial, then the film plays.
//  2. Every N minutes of real playback (default 5, server can override):
//     "Ad in 5..." countdown -> pause -> interstitial -> resume at the
//     exact same second.
//  - Never shown while the app is in the background.
//  - If an ad fails to load/show, the film stays LOCKED (paused) until an
//    ad is watched or the user buys the film / gets Premium.
//  - Seeking forward does not count as watched time.
// Buyers of the film and Premium users get `enabled = false`: no ads.

import { useEffect, useRef, useState } from "react";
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

  const enabledRef = useRef(false);
  const serverEnabledRef = useRef(true);
  const intervalSecondsRef = useRef(AD_INTERVAL_MINUTES_DEFAULT * 60);

  const prerollDoneRef = useRef(false);
  const playbackStartedRef = useRef(false);
  const watchedRef = useRef(0);
  const lastSecondsRef = useRef(null);
  const durationRef = useRef(0);
  const busyRef = useRef(false);
  const countdownTimerRef = useRef(null);
  const lockResumeAtRef = useRef(0);

  enabledRef.current = Boolean(enabled) && isAdMobSupported();

  // Handlers are created once; they only use refs and state setters.
  const [api] = useState(() => {
    const isActive = () =>
      enabledRef.current && serverEnabledRef.current;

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

    async function runAdBreak() {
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

        resumeAt = await getCurrentTime(player);

        // Resolves when the ad closes, or right away if it failed to load.
        const result = await showInterstitialAd();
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
      runAdBreak();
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

      // Only real forward playback counts (not seeks, not rewinds).
      if (delta <= 0 || delta > MAX_PLAYBACK_STEP_SECONDS) return;

      if (!playbackStartedRef.current) {
        playbackStartedRef.current = true;

        // Pre-roll fallback when the "play" event was missed (autoplay).
        if (isActive() && !prerollDoneRef.current) {
          prerollDoneRef.current = true;
          runAdBreak();
          return;
        }
      }

      if (!isActive()) return;

      watchedRef.current += delta;

      if (
        watchedRef.current >= intervalSecondsRef.current &&
        !countdownTimerRef.current
      ) {
        const total = durationRef.current;

        if (total > 0 && total - seconds < SKIP_NEAR_END_SECONDS) {
          return;
        }

        startCountdown();
      }
    }

    function reset() {
      cancelCountdown();
      lockedRef.current = false;
      setLocked(false);
      prerollDoneRef.current = false;
      playbackStartedRef.current = false;
      watchedRef.current = 0;
      lastSecondsRef.current = null;
      durationRef.current = 0;
    }

    return {
      handlePlay,
      handleTimeUpdate,
      cancelCountdown,
      reset,
      retryAd,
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
    if (!enabled || !isAdMobSupported()) {
      api.cancelCountdown();
      api.unlock();
      return undefined;
    }

    let cancelled = false;

    loadAdConfig(apiUrl).then((config) => {
      if (cancelled) return;

      serverEnabledRef.current = config.enabled;
      intervalSecondsRef.current = Math.max(
        60,
        Math.round(config.intervalMinutes * 60)
      );

      if (config.enabled) {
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

  useEffect(() => () => api.cancelCountdown(), [api]);

  return {
    countdown,
    adActive,
    locked,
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
}) {
  const hausa = language === "HAUSA";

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
