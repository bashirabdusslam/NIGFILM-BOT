import { AdminNotifications, PushBanner, PushPreference, stopAndroidPush, useAndroidPush } from "./PushNotifications";
﻿import AdminTransactions from "./AdminTransactions";
import { ManualPaymentButton, ManualPaymentAdmin, ManualPaymentHistory } from "./ManualPayments";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import * as tus from "tus-js-client";
import "./App.css";
import "./redesign.css";
import PublicPages from "./PublicPages";

// =====================================================
// CONFIG
// =====================================================

const API_URL =
  globalThis.__NIGFILM_CONFIG__?.API_URL ||
  import.meta.env.VITE_API_URL ||
   "https://nigfilm-bot.onrender.com";
const BUNNY_LIBRARY_ID =
  import.meta.env.VITE_BUNNY_LIBRARY_ID ||
  "726332";

const TUTORIAL_VIDEO_URL =
  import.meta.env.VITE_TUTORIAL_VIDEO_URL ||
  "";

const REWARDED_AD_UNIT_PATH =
  import.meta.env.VITE_GOOGLE_REWARDED_AD_UNIT_PATH ||
  "";

function loadGooglePublisherTag() {
  return new Promise((resolve, reject) => {
    if (
      window.googletag?.apiReady &&
      window.googletag?.pubads
    ) {
      resolve(window.googletag);
      return;
    }

    window.googletag =
      window.googletag || {
        cmd: [],
      };

    const existingScript =
      document.getElementById(
        "nigfilm-google-publisher-tag"
      );

    const waitForApi = () => {
      window.googletag.cmd.push(() => {
        resolve(window.googletag);
      });
    };

    if (existingScript) {
      waitForApi();
      return;
    }

    const script =
      document.createElement("script");

    script.id =
      "nigfilm-google-publisher-tag";

    script.async = true;

    script.src =
      "https://securepubads.g.doubleclick.net/tag/js/gpt.js";

    script.onload = waitForApi;

    script.onerror = () => {
      reject(
        new Error(
          "An kasa loda Google Rewarded Ads."
        )
      );
    };

    document.head.appendChild(script);
  });
}

const UI_TEXT = {
  HAUSA: {
    search: "Nemo fina-finai...",
    categories: "Rukuni",
    discover: "GANO",
    latestMovies: "Sabbin Fina-finai",
    trailers: "Tallan Fina-finai",
    featured: "Zaɓaɓɓun Fina-finai",
    hausaMovies: "Fina-finan Hausa",
    indiaMovies: "India Fassara",
    americanMovies: "Fina-finan Amurka",
    series: "Series",
    browseMovies: "Duba Fina-finai",
    home: "Gida",
    searchNav: "Nema",
    myMovies: "Fina-finaina",
    profile: "Profile",
    welcome: "Barka",
    goodMorning: "Barka da Safiya",
    goodAfternoon: "Barka da Rana",
    goodEvening: "Barka da Dare",
    watchMovie: "Kalli Film",
    viewMovie: "Duba Film",
    buyNow: "Saya Yanzu",
    download: "Sauke",
    theme: "Theme",
    language: "Harshe",
    blackGold: "Black & Gold",
    whiteGold: "White & Gold",
    english: "English",
    hausa: "Hausa",
    accountSettings: "Saitunan Account",
    trailer: "Kalli Trailer",
    noTrailer: "Babu trailer a wannan film tukuna.",
    premiumCinema: "Fina-finai masu kyau a hannunka.",
  },
  ENGLISH: {
    search: "Search movies...",
    categories: "Categories",
    discover: "DISCOVER",
    latestMovies: "Latest Movies",
    trailers: "Movie Trailers",
    featured: "Featured Movies",
    hausaMovies: "Hausa Movies",
    indiaMovies: "India Dubbed",
    americanMovies: "American Movies",
    series: "Series",
    browseMovies: "Browse Movies",
    home: "Home",
    searchNav: "Search",
    myMovies: "My Movies",
    profile: "Profile",
    welcome: "Welcome",
    goodMorning: "Good Morning",
    goodAfternoon: "Good Afternoon",
    goodEvening: "Good Evening",
    watchMovie: "Watch Movie",
    viewMovie: "View Movie",
    buyNow: "Buy Now",
    download: "Download",
    theme: "Theme",
    language: "Language",
    blackGold: "Black & Gold",
    whiteGold: "White & Gold",
    english: "English",
    hausa: "Hausa",
    accountSettings: "Account Settings",
    trailer: "Watch Trailer",
    noTrailer: "No trailer is available for this movie yet.",
    premiumCinema: "Premium movies in your hands.",
  },
};

const FALLBACK_POSTER =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900">
      <defs>
        <linearGradient id="g" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stop-color="#17191f"/>
          <stop offset="1" stop-color="#07080b"/>
        </linearGradient>
      </defs>
      <rect width="600" height="900" fill="url(#g)"/>
      <circle cx="300" cy="390" r="85" fill="#d4af37" opacity="0.18"/>
      <polygon points="278,340 278,440 365,390" fill="#d4af37"/>
      <text x="300" y="560" text-anchor="middle" fill="#d4af37" font-family="Arial" font-size="38" font-weight="700">NIGFILM</text>
      <text x="300" y="610" text-anchor="middle" fill="#8b8e96" font-family="Arial" font-size="20">Movie Poster</text>
    </svg>
  `);

// =====================================================
// APP
// =====================================================

function App() {
  // ===================================================
  // SESSION TOKEN HELPER
  // ===================================================

  function getSessionToken() {
    return (
      localStorage.getItem(
        "nigfilm_session_token"
      ) || ""
    );
  }

  // ===================================================
  // AUTH
  // ===================================================

  const [user, setUser] = useState(() => {
    try {
      const saved =
        localStorage.getItem(
          "nigfilm_user"
        );

      return saved
        ? JSON.parse(saved)
        : null;
    } catch {
      return null;
    }
  });

  const push = useAndroidPush(API_URL, user?.id ? getSessionToken() : "");

  const [authMode, setAuthMode] =
    useState("login");

  const [fullName, setFullName] =
    useState("");

  const [phone, setPhone] =
    useState("");

  const [password, setPassword] =
    useState("");

  const [showPassword, setShowPassword] =
    useState(false);

  const [authLoading, setAuthLoading] =
    useState(false);

  const [authError, setAuthError] =
    useState("");

  const [forgotStep, setForgotStep] =
    useState("request");

  const [forgotPhone, setForgotPhone] =
    useState("");

  const [resetCode, setResetCode] =
    useState("");

  const [newPassword, setNewPassword] =
    useState("");

  const [confirmPassword, setConfirmPassword] =
    useState("");

  const [forgotLoading, setForgotLoading] =
    useState(false);

  const [forgotError, setForgotError] =
    useState("");

  const [forgotSuccess, setForgotSuccess] =
    useState("");

  const [showResetPassword, setShowResetPassword] =
    useState(false);

// ===================================================
// ADMIN FILM + STUDIO
// ===================================================

const [studios, setStudios] =
  useState([]);

const [adminCreateOpen, setAdminCreateOpen] =
  useState(false);

const [adminNewTitle, setAdminNewTitle] =
  useState("");

const [adminNewDescription, setAdminNewDescription] =
  useState("");

const [adminNewCategory, setAdminNewCategory] =
  useState("Hausa");

const [adminNewStudioId, setAdminNewStudioId] =
  useState("");

const [adminNewPrice, setAdminNewPrice] =
  useState("");

const [adminNewFeatured, setAdminNewFeatured] =
  useState(false);

const [adminCreateLoading, setAdminCreateLoading] =
  useState(false);

const [adminCreateError, setAdminCreateError] =
  useState("");

const [adminCreateSuccess, setAdminCreateSuccess] =
  useState("");
// ===================================================
// MOVIE ROTATION
// ===================================================

const [rotationSeed, setRotationSeed] =
  useState(0);
  // ===================================================
// ADMIN STUDIO STATES
// ===================================================

const [adminStudioOpen, setAdminStudioOpen] =
  useState(false);

const [adminStudioName, setAdminStudioName] =
  useState("");

const [adminStudioDescription, setAdminStudioDescription] =
  useState("");

const [adminStudioLogoUrl, setAdminStudioLogoUrl] =
  useState("");

const [adminStudioLoading, setAdminStudioLoading] =
  useState(false);

const [adminStudioError, setAdminStudioError] =
  useState("");

const [adminStudioSuccess, setAdminStudioSuccess] =
  useState("");
  // ===================================================
  // LANGUAGE + THEME
  // ===================================================

  const [language, setLanguage] = useState(() =>
    localStorage.getItem("nigfilm_language") || "HAUSA"
  );

  const [theme, setTheme] = useState(() =>
    localStorage.getItem("nigfilm_theme") || "BLACK_GOLD"
  );

  const t = (key) =>
    UI_TEXT[language]?.[key] ||
    UI_TEXT.ENGLISH[key] ||
    key;

  useEffect(() => {
    localStorage.setItem("nigfilm_language", language);
  }, [language]);

  useEffect(() => {
    localStorage.setItem("nigfilm_theme", theme);
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  function timeGreeting() {
    const hour = new Date().getHours();

    if (hour >= 5 && hour < 12) {
      return t("goodMorning");
    }

    if (hour >= 12 && hour < 17) {
      return t("goodAfternoon");
    }

    return t("goodEvening");
  }
  // ===================================================
// ROTATE DISCOVERY MOVIES EVERY 6 HOURS
// ===================================================

useEffect(() => {
  const interval = setInterval(() => {
    setRotationSeed(
      (current) => current + 1
    );
  }, 6 * 60 * 60 * 1000);

  return () => {
    clearInterval(interval);
  };
}, []);
// ===================================================
// LOAD STUDIOS WHEN APP STARTS
// ===================================================

useEffect(() => {
  loadStudios();
}, []);
  // ===================================================
// LOAD STUDIOS
// ===================================================

async function loadStudios() {
  try {
    const response = await fetch(
      `${API_URL}/api/studios`
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        data?.message ||
          "An kasa dauko studios."
      );
    }

    setStudios(
      Array.isArray(data?.studios)
        ? data.studios
        : []
    );
  } catch (error) {
    console.error(
      "LOAD STUDIOS ERROR:",
      error
    );

    setStudios([]);
  }
}
  // ===================================================
// CREATE STUDIO
// ===================================================

async function createStudio() {
  const token = getSessionToken();

  const name =
    adminStudioName.trim();

  const description =
    adminStudioDescription.trim();

  const logoUrl =
    adminStudioLogoUrl.trim();

  if (!name) {
    setAdminStudioError(
      "Ka saka sunan Studio / Company."
    );
    return;
  }

  try {
    setAdminStudioLoading(true);
    setAdminStudioError("");
    setAdminStudioSuccess("");

    const response = await fetch(
      `${API_URL}/api/admin/studios`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",

          Authorization:
            `Bearer ${token}`,
        },

        body: JSON.stringify({
          name,
          description,
          logoUrl,
        }),
      }
    );

    const data =
      await response.json();

    if (!response.ok) {
      throw new Error(
        data?.message ||
          "An kasa kara Studio."
      );
    }

    setAdminStudioSuccess(
      "✅ An kara Studio / Company cikin nasara."
    );

    setAdminStudioName("");
    setAdminStudioDescription("");
    setAdminStudioLogoUrl("");

    await loadStudios();

  } catch (error) {
    console.error(
      "CREATE STUDIO ERROR:",
      error
    );

    setAdminStudioError(
      error?.message ||
        "An samu matsala wajen kara Studio."
    );
  } finally {
    setAdminStudioLoading(false);
  }
}
// ===================================================
// CREATE NEW FILM
// ===================================================

async function createAdminFilm() {
  const token = getSessionToken();

  const title = adminNewTitle.trim();
  const description = adminNewDescription.trim();
  const category = adminNewCategory.trim();
  const price = Number(adminNewPrice);

  if (!title) {
    setAdminCreateError("Ka saka sunan film.");
    return;
  }

  if (!description) {
    setAdminCreateError("Ka saka description.");
    return;
  }

  if (!category) {
    setAdminCreateError("Ka zabi category.");
    return;
  }

  if (!Number.isInteger(price) || price < 0) {
    setAdminCreateError("Ka saka price mai kyau.");
    return;
  }

  const isIndia =
    category.toLowerCase().includes("india");

  if (isIndia && !adminNewStudioId) {
    setAdminCreateError(
      "Ka zabi Studio / Company na wannan film."
    );
    return;
  }

  try {
    setAdminCreateLoading(true);
    setAdminCreateError("");
    setAdminCreateSuccess("");

    const response = await fetch(
      `${API_URL}/api/admin/films`,
      {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },

        body: JSON.stringify({
          title,
          description,
          category,
          price,
          studioId: adminNewStudioId
            ? Number(adminNewStudioId)
            : null,
          featured: adminNewFeatured,
        }),
      }
    );

    const data = await readJson(response);

    if (!response.ok) {
      throw new Error(
        data?.message ||
          "An kasa kirkirar film."
      );
    }

    setAdminCreateSuccess(
      "✅ An kirkiri film cikin nasara."
    );

    setAdminNewTitle("");
    setAdminNewDescription("");
    setAdminNewCategory("Hausa");
    setAdminNewStudioId("");
    setAdminNewPrice("");
    setAdminNewFeatured(false);

    await Promise.all([loadFilms(), loadAdminCatalog()]);
  } catch (error) {
    console.error(
      "CREATE ADMIN FILM ERROR:",
      error
    );

    setAdminCreateError(
      error?.message ||
        "An samu matsala wajen kirkirar film."
    );
  } finally {
    setAdminCreateLoading(false);
  }
}
  // ===================================================
  // PAGE
  // ===================================================

  const [page, setPage] =
    useState("home");

  const [browserBuy, setBrowserBuy] = useState(() => {
    if (window.Capacitor?.isNativePlatform?.()) return null;
    const raw = new URLSearchParams(window.location.search).get("buyFilm");
    const intent = new URLSearchParams(window.location.hash.slice(1)).get("buyIntent");
    if (!raw || !/^[1-9]\d*$/.test(raw) || !intent || intent.length > 220) return null;
    const filmId = Number(raw);
    return Number.isSafeInteger(filmId) ? { filmId, intent } : null;
  });
  const browserBuyStarted = useRef(false);
  const browserBuyRecovery = useRef(new Set());

  const [publicPage, setPublicPage] =
    useState(() => browserBuy && (!user || !getSessionToken()) ? "auth" : "landing");
useEffect(() => {
  if (user) return;

  const currentState = window.history.state || {};

  if (!currentState.nigfilmPublicPage) {
    window.history.replaceState(
      {
        ...currentState,
        nigfilmPublicPage: "landing",
      },
      ""
    );
  }

  const handlePublicBack = (event) => {
    const nextPage =
      event.state?.nigfilmPublicPage || "landing";

    setPublicPage(nextPage);
    setAuthError("");
  };

  window.addEventListener(
    "popstate",
    handlePublicBack
  );

  return () => {
    window.removeEventListener(
      "popstate",
      handlePublicBack
    );
  };
}, [user]);
  const [
    selectedFilm,
    setSelectedFilm,
  ] = useState(null);

  const navigationReadyRef = useRef(false);
  const authReturnFilmRef = useRef(null);
  const [unlockSignal, setUnlockSignal] = useState(0);

  function pageState(nextPage, film = null) {
    return {
      nigfilm: true,
      page: nextPage,
      filmId: film?.id ? Number(film.id) : null,
    };
  }

  function findFilmById(filmId) {
    const id = Number(filmId);
    if (!Number.isInteger(id)) return null;

    const purchased = myMovies.find((item) => {
      const movie = normalizeFilm(item);
      return Number(movie?.id) === id;
    });

    if (purchased) return normalizeFilm(purchased);

    return films.find((film) => Number(film?.id) === id) || null;
  }

  function applyHistoryState(state, knownFilm = null) {
    const nextPage = state?.page || "home";

    if (nextPage === "details") {
      const movie = knownFilm || findFilmById(state?.filmId);

      if (movie) {
        setSelectedFilm(movie);
        setPage("details");
      } else {
        setSelectedFilm(null);
        setPage("home");
      }
    } else {
      setSelectedFilm(null);
      setPage(nextPage);
    }

    setVideoError("");
    setPaymentError("");
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function navigateTo(nextPage, film = null, { replace = false } = {}) {
    const state = pageState(nextPage, film);

    if (replace) {
      window.history.replaceState(state, "", window.location.href);
    } else {
      window.history.pushState(state, "", window.location.href);
    }

    applyHistoryState(state, film);
  }
useEffect(() => {
  let backListener;
  let lastBackPress = 0;

  const setupBackButton = async () => {
    backListener = await CapacitorApp.addListener(
      "backButton",
      () => {
        if (page !== "home") {
          if (window.history.state?.nigfilm) {
            window.history.back();
          } else {
            navigateTo("home", null, {
              replace: true,
            });
          }

          return;
        }

        const now = Date.now();

        if (now - lastBackPress < 2000) {
          CapacitorApp.exitApp();
          return;
        }

        lastBackPress = now;

        alert(
          language === "HAUSA"
            ? "Sake danna Back domin fita."
            : "Press Back again to exit."
        );
      }
    );
  };

  setupBackButton();

  return () => {
    backListener?.remove();
  };
}, [page, language]);
useEffect(() => {
  let urlListener;

  const setupPaymentDeepLink = async () => {
    urlListener = await CapacitorApp.addListener(
      "appUrlOpen",
      ({ url }) => {
        if (
          !url ||
          !url.startsWith(
            "com.nigfilm.app://payment-success"
          )
        ) {
          return;
        }

        // Payment ya gama; dawo da user cikin NIGFILM.
        setPaymentError("");

        navigateTo("home", null, {
          replace: true,
        });

        // Refresh app state bayan dawowa daga checkout.
        window.location.reload();
      }
    );
  };

  setupPaymentDeepLink();

  return () => {
    urlListener?.remove();
  };
}, []);
  // ===================================================
  // FILMS
  // ===================================================

  const [films, setFilms] =
    useState([]);

  const [
    filmsLoading,
    setFilmsLoading,
  ] = useState(false);

  const [filmsError, setFilmsError] =
    useState("");

  const [search, setSearch] =
    useState("");

  const [
    activeCategory,
    setActiveCategory,
  ] = useState("All");
   const [
  activeStudio,
  setActiveStudio,
] = useState(null);
  // ===================================================
  // MY MOVIES
  // ===================================================

  const [myMovies, setMyMovies] =
    useState([]);

  const [
    myMoviesLoading,
    setMyMoviesLoading,
  ] = useState(false);

  const [
    myMoviesError,
    setMyMoviesError,
  ] = useState("");

  // ===================================================
  // PAYMENT
  // ===================================================

  const [
    paymentLoading,
    setPaymentLoading,
  ] = useState(false);

  const [
    paymentError,
    setPaymentError,
  ] = useState("");

  // ===================================================
  // PREMIUM
  // ===================================================

  const [
    premiumStatus,
    setPremiumStatus,
  ] = useState(null);

  const [
    premiumLoading,
    setPremiumLoading,
  ] = useState(false);

  const [
    premiumError,
    setPremiumError,
  ] = useState("");

  const [
    premiumPlans,
    setPremiumPlans,
  ] = useState([]);

  const [
    premiumPlansLoading,
    setPremiumPlansLoading,
  ] = useState(false);

  const [
    premiumSubscribeLoading,
    setPremiumSubscribeLoading,
  ] = useState("");

  const [
    premiumSubscribeError,
    setPremiumSubscribeError,
  ] = useState("");

  const hasPremium =
    Boolean(premiumStatus?.premium);

  const [
    watchOptionsOpen,
    setWatchOptionsOpen,
  ] = useState(false);

  const [
    watchOptionsPosition,
    setWatchOptionsPosition,
  ] = useState({
    top: 120,
    left: 180,
  });

  const [
    tutorialOpen,
    setTutorialOpen,
  ] = useState(false);
// ===================================================
// WATCH ADS UNLOCK
// ===================================================

const [adUnlockStatus, setAdUnlockStatus] =
  useState(null);

const [adUnlockLoading, setAdUnlockLoading] =
  useState(false);

const [adWatchLoading, setAdWatchLoading] =
  useState(false);

const [adUnlockError, setAdUnlockError] =
  useState("");

const [adUnlockSuccess, setAdUnlockSuccess] =
  useState("");
  // ===================================================
// ADMIN - PASSWORD RESET REQUESTS
// ===================================================

const [
  adminResetRequests,
  setAdminResetRequests,
] = useState([]);

const [
  adminResetLoading,
  setAdminResetLoading,
] = useState(false);

const [
  adminResetError,
  setAdminResetError,
] = useState("");

const [
  adminResetApprovingId,
  setAdminResetApprovingId,
] = useState(null);

const [
  adminResetCodes,
  setAdminResetCodes,
] = useState({});
  // ===================================================
  // ADMIN - MANAGE FILMS
  // ===================================================

  const [
    adminEditingFilm,
    setAdminEditingFilm,
  ] = useState(null);

  const [
    adminEditTitle,
    setAdminEditTitle,
  ] = useState("");

  const [
    adminEditDescription,
    setAdminEditDescription,
  ] = useState("");

  const [
    adminEditCategory,
    setAdminEditCategory,
  ] = useState("");

  const [
  adminEditStudioId,
  setAdminEditStudioId,
] = useState("");
   
  const [
    adminEditPrice,
    setAdminEditPrice,
  ] = useState("");

  const [
    adminEditFeatured,
    setAdminEditFeatured,
  ] = useState(false);

  const [adminCatalogFilms, setAdminCatalogFilms] = useState([]);
  const [adminCatalogLoading, setAdminCatalogLoading] = useState(false);
  const [visibilitySaving, setVisibilitySaving] = useState(false);

  const [
    adminFilmSearch,
    setAdminFilmSearch,
  ] = useState("");

  const [
    adminSavingFilm,
    setAdminSavingFilm,
  ] = useState(false);

  const [
    adminManageError,
    setAdminManageError,
  ] = useState("");

  const [
    adminManageSuccess,
    setAdminManageSuccess,
  ] = useState("");

  // ===================================================
  // ADMIN BUNNY UPLOAD
  // ===================================================

  const [
    adminFilmId,
    setAdminFilmId,
  ] = useState("");

  const [
    adminVideoFile,
    setAdminVideoFile,
  ] = useState(null);

  const [
    uploadProgress,
    setUploadProgress,
  ] = useState(0);

  const [uploading, setUploading] =
    useState(false);

  const [
    uploadError,
    setUploadError,
  ] = useState("");

  const [
    uploadSuccess,
    setUploadSuccess,
  ] = useState("");

  // ===================================================
  // ADMIN TRAILER UPLOAD
  // ===================================================

  const [
    trailerVideoFile,
    setTrailerVideoFile,
  ] = useState(null);

  const [
    trailerUploading,
    setTrailerUploading,
  ] = useState(false);

  const [
    trailerUploadProgress,
    setTrailerUploadProgress,
  ] = useState(0);

  const [
    trailerUploadError,
    setTrailerUploadError,
  ] = useState("");

  const [
    trailerUploadSuccess,
    setTrailerUploadSuccess,
  ] = useState("");

  const [
    trailerStatus,
    setTrailerStatus,
  ] = useState(null);

  const [
    trailerStatusLoading,
    setTrailerStatusLoading,
  ] = useState(false);

  const [
    trailerStatusError,
    setTrailerStatusError,
  ] = useState("");

  // ===================================================
  // BUNNY STATUS
  // ===================================================

  const [
    bunnyStatus,
    setBunnyStatus,
  ] = useState(null);

  const [
    bunnyStatusLoading,
    setBunnyStatusLoading,
  ] = useState(false);

  const [
    bunnyStatusError,
    setBunnyStatusError,
  ] = useState("");

  // ===================================================
  // VIDEO
  // ===================================================

  const [
    videoError,
    setVideoError,
  ] = useState("");

  // ===================================================
  // WATCH PROGRESS / CONTINUE WATCHING
  // ===================================================

  const [
    watchProgress,
    setWatchProgress,
  ] = useState({});

  useEffect(() => {
    if (!user?.id) {
      setWatchProgress({});
      return;
    }

    try {
      const saved =
        localStorage.getItem(
          `nigfilm_watch_progress_${user.id}`
        );

      const parsed =
        saved ? JSON.parse(saved) : {};

      setWatchProgress(
        parsed &&
        typeof parsed === "object"
          ? parsed
          : {}
      );
    } catch {
      setWatchProgress({});
    }
  }, [user?.id]);

  const handleWatchProgressChange =
    useCallback(
      (filmId, progress) => {
        const id = Number(filmId);

        if (
          !Number.isInteger(id) ||
          id <= 0
        ) {
          return;
        }

        setWatchProgress(
          (current) => {
            const next = {
              ...current,
            };

            if (progress) {
              next[id] = progress;
            } else {
              delete next[id];
            }

            return next;
          }
        );
      },
      []
    );

  useEffect(() => {
    if (!user?.id) {
      return;
    }

    try {
      localStorage.setItem(
        `nigfilm_watch_progress_${user.id}`,
        JSON.stringify(
          watchProgress
        )
      );
    } catch {
      // Ignore browser storage failures.
    }
  }, [
    user?.id,
    watchProgress,
  ]);

  // ===================================================
  // CONTINUE WATCHING - REMOVE ONE / CLEAR ALL
  // ===================================================

  const removeFromContinueWatching =
    useCallback(
      (filmId) => {
        const id = Number(filmId);

        if (
          !Number.isInteger(id) ||
          id <= 0
        ) {
          return;
        }

        setWatchProgress(
          (current) => {
            const next = {
              ...current,
            };

            delete next[id];

            return next;
          }
        );
      },
      []
    );

  const clearContinueWatching =
    useCallback(() => {
      setWatchProgress({});
    }, []);

  const continueWatchingFilms =
    useMemo(() => {
      if (!user?.id) {
        return [];
      }

      return films
        .filter((film) => {
          const progress =
            watchProgress[
              Number(film.id)
            ];

          if (!progress) {
            return false;
          }

          const seconds =
            Number(
              progress.seconds || 0
            );

          const duration =
            Number(
              progress.duration || 0
            );

          if (
            !Number.isFinite(seconds) ||
            seconds < 10
          ) {
            return false;
          }

          if (
            duration > 0 &&
            seconds >=
              duration - 15
          ) {
            return false;
          }

          return true;
        })
        .sort((a, b) => {
          const aUpdated =
            Number(
              watchProgress[
                Number(a.id)
              ]?.updatedAt || 0
            );

          const bUpdated =
            Number(
              watchProgress[
                Number(b.id)
              ]?.updatedAt || 0
            );

          return (
            bUpdated -
            aUpdated
          );
        });
    }, [
      films,
      user?.id,
      watchProgress,
    ]);

  // ===================================================
  // INITIAL LOAD
  // ===================================================

  useEffect(() => {
    loadFilms();
  }, []);

  useEffect(() => {
    if (user?.id) {
      loadMyMovies(false);
      loadPremiumStatus();
    } else {
      setPremiumStatus(null);
      setPremiumError("");
      setPremiumLoading(false);

      setAdUnlockStatus(null);
      setAdUnlockError("");
      setAdUnlockSuccess("");
      setAdUnlockLoading(false);
      setAdWatchLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (
      !user?.id ||
      page !== "details" ||
      !selectedFilm?.id
    ) {
      return;
    }

    setAdUnlockStatus(null);
    setAdUnlockError("");
    setAdUnlockSuccess("");

    loadAdUnlockStatus(
      selectedFilm.id
    );
  }, [
    user?.id,
    page,
    selectedFilm?.id,
  ]);

  useEffect(() => {
    if (
      user?.id &&
      (page === "premium" || (page === "home" && premiumPlans.length === 0))
    ) {
      loadPremiumPlans();
    }
  }, [user?.id, page]);

  useEffect(() => {
    if (!user) {
      navigationReadyRef.current = false;
      return;
    }

    if (!navigationReadyRef.current) {
      window.history.replaceState(
        pageState("home"),
        "",
        window.location.href
      );
      navigationReadyRef.current = true;
    }

    const handlePopState = (event) => {
      if (event.state?.nigfilm) {
        applyHistoryState(event.state);
        return;
      }

      // Prevent an accidental first Back from immediately leaving NIGFILM.
      const homeState = pageState("home");
      window.history.pushState(homeState, "", window.location.href);
      applyHistoryState(homeState);
    };

    window.addEventListener("popstate", handlePopState);

    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [user?.id, films, myMovies]);

  useEffect(() => {
    const filmId = push.openFilmId;
    if (!user?.id || !filmId) return;
    const controller = new AbortController();
    async function openPublishedFilm() {
      try {
        const response = await fetch(`${API_URL}/api/films/${filmId}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await readJson(response);
        const movie = normalizeFilm(data?.film);
        if (!response.ok || !data?.success || movie?.id !== filmId) throw new Error("Film unavailable");
        if (controller.signal.aborted) return;
        setFilms((current) => current.some((film) => film.id === filmId) ? current : [movie, ...current]);
        openFilm(movie);
        push.dismiss();
      } catch {
        if (controller.signal.aborted) return;
        push.setFilmError(language === "HAUSA" ? "An kasa buɗe fim ɗin. Sake gwadawa." : "Could not open this movie. Please try again.");
      } finally {
        if (!controller.signal.aborted) push.openFilm(null);
      }
    }
    void openPublishedFilm();
    return () => controller.abort();
  }, [push.openFilmId, user?.id]);


  // ===================================================
  // FILM NORMALIZER
  // ===================================================

  function normalizeFilm(rawFilm) {
    if (!rawFilm) {
      return null;
    }

    const film =
      rawFilm.film ||
      rawFilm;

    return {
      ...film,

      id: Number(film.id),

      price: Number(
        film.price || 0
      ),

      posterUrl:
        film.posterUrl ||
        `/api/films/${film.id}/poster`,
    };
  }

  // ===================================================
  // POSTER
  // ===================================================

  function posterSrc(film) {
    if (!film) {
      return "";
    }

    const url =
      film.posterUrl ||
      `/api/films/${film.id}/poster`;

    if (
      String(url).startsWith("http")
    ) {
      return url;
    }

    return `${API_URL}${url}`;
  }

  // ===================================================
  // PURCHASE HELPERS
  // ===================================================

  function isPurchased(filmId) {
    return myMovies.some((item) => {
      const movie =
        normalizeFilm(item);

      return (
        Number(movie?.id) ===
        Number(filmId)
      );
    });
  }

  function findPurchasedMovie(
    filmId
  ) {
    const found =
      myMovies.find((item) => {
        const movie =
          normalizeFilm(item);

        return (
          Number(movie?.id) ===
          Number(filmId)
        );
      });

    return normalizeFilm(found);
  }

  // ===================================================
  // BUNNY PLAYER URL
  // ===================================================

  function bunnyPlayerUrl(film) {
    if (!film) {
      return "";
    }

    if (film.playerUrl) {
      return film.playerUrl;
    }

    if (film.webVideoUrl) {
      return film.webVideoUrl;
    }

    if (film.bunnyVideoId) {
      return (
        `https://player.mediadelivery.net/embed/` +
        `${BUNNY_LIBRARY_ID}/` +
        `${film.bunnyVideoId}`
      );
    }

    return "";
  }


  function trailerPlayerUrl(film) {
    if (!film || film.trailerEnabled === false) {
      return "";
    }

    if (film.trailerUrl) {
      return film.trailerUrl;
    }

    if (film.trailerBunnyVideoId) {
      return (
        `https://player.mediadelivery.net/embed/` +
        `${BUNNY_LIBRARY_ID}/` +
        `${film.trailerBunnyVideoId}`
      );
    }

    return "";
  }

  function handlePosterError(event) {
    if (event.currentTarget.src !== FALLBACK_POSTER) {
      event.currentTarget.src = FALLBACK_POSTER;
    }
  }

  // ===================================================
  // NAVIGATION
  // ===================================================

  function goHome() {
    setActiveCategory("All");
    setActiveStudio(null);
    navigateTo("home");
  }

  function goSearch() {
    navigateTo("home");

    setTimeout(() => {
      document
        .querySelector(".search-box input")
        ?.focus();
    }, 300);
  }
  function goAllMovies() {
  navigateTo("allMovies");
}

  function openFilm(film) {
    const movie = normalizeFilm(film);
    if (!movie) return;

    setWatchOptionsOpen(false);
    setTutorialOpen(false);
    navigateTo("details", movie);
  }

  // ===================================================
  // OPEN FULL CATEGORY FROM DASHBOARD
  // ===================================================

  function openFullCategory(category) {
    setSearch("");
    setActiveStudio(null);
    setActiveCategory(category);

    setTimeout(() => {
      document
        .getElementById("movies")
        ?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
    }, 50);
  }
function openStudio(studio) {
  if (!studio?.id) {
    return;
  }

  setSearch("");
  setActiveCategory("India Fassara");
  setActiveStudio(studio);

  setTimeout(() => {
    document
      .getElementById("movies")
      ?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
  }, 50);
}
  function openWatchOptionsAtButton(event) {
    const rect =
      event.currentTarget.getBoundingClientRect();

    const viewportWidth =
      window.innerWidth;

    const viewportHeight =
      window.innerHeight;

    const modalWidth =
      Math.min(
        370,
        viewportWidth - 24
      );

    const modalHeightEstimate =
      410;

    const halfWidth =
      modalWidth / 2;

    let left =
      rect.left +
      rect.width / 2;

    left =
      Math.max(
        halfWidth + 12,
        Math.min(
          left,
          viewportWidth -
            halfWidth -
            12
        )
      );

    let top =
      rect.bottom + 10;

    if (
      top +
        modalHeightEstimate >
      viewportHeight - 12
    ) {
      top =
        rect.top -
        modalHeightEstimate -
        10;
    }

    top =
      Math.max(
        12,
        Math.min(
          top,
          viewportHeight -
            modalHeightEstimate -
            12
        )
      );

    setWatchOptionsPosition({
      top,
      left,
    });

    setWatchOptionsOpen(true);
  }

function openProfile() {
  if (!requireAuth("login")) {
    return;
  }

  navigateTo("profile");
}

function openPremium() {
  if (!requireAuth("login")) {
    return;
  }

  setPremiumSubscribeError("");
  navigateTo("premium");
}


  function openMyMovies() {
  if (!requireAuth("login")) {
    return;
  }

  navigateTo("myMovies");
  loadMyMovies(false);
}

  function goBack() {
    if (window.history.state?.nigfilm) {
      window.history.back();
      return;
    }

    navigateTo("home", null, { replace: true });
  }

  function openAdminUpload() {
    if (user?.role !== "ADMIN") {
      return;
    }

    setUploadError("");
    setUploadSuccess("");
    setUploadProgress(0);
    setBunnyStatus(null);
    setBunnyStatusError("");

    setTrailerVideoFile(null);
    setTrailerUploading(false);
    setTrailerUploadProgress(0);
    setTrailerUploadError("");
    setTrailerUploadSuccess("");
    setTrailerStatus(null);
    setTrailerStatusError("");

    navigateTo("adminUpload");
  }
function openAdminPasswordResets() {
  if (user?.role !== "ADMIN") {
    return;
  }

  setAdminResetError("");
  

  navigateTo("adminPasswordResets");

  loadAdminPasswordResetRequests();
}
  async function loadAdminCatalog() {
    setAdminCatalogLoading(true);
    setAdminManageError("");
    try {
      const response = await fetch(`${API_URL}/api/admin/films`, {
        headers: { Authorization: `Bearer ${getSessionToken()}` },
        cache: "no-store",
      });
      const data = await readJson(response);
      if (!response.ok || !data?.success) throw new Error(data?.message || "An kasa loda fina-finai.");
      setAdminCatalogFilms((data.films || []).map(normalizeFilm).filter(Boolean));
    } catch (error) {
      setAdminManageError(error.message);
    } finally {
      setAdminCatalogLoading(false);
    }
  }

  async function changeCatalogVisibility(film, kind) {
    const isTrailer = kind === "trailer";
    const path = isTrailer ? "trailer-enabled" : "visibility";
    const body = isTrailer ? { enabled: !film.trailerEnabled } : { hiddenFromCatalog: !film.hiddenFromCatalog };
    setVisibilitySaving(true);
    setAdminManageError("");
    setAdminManageSuccess("");
    try {
      const response = await fetch(`${API_URL}/api/admin/films/${film.id}/${path}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${getSessionToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await readJson(response);
      if (!response.ok || !data?.success) throw new Error(data?.message || "An kasa adana zaɓi.");
      setAdminCatalogFilms(current => current.map(item => item.id === film.id ? { ...item, ...data.film } : item));
      if (body.hiddenFromCatalog) setFilms(current => current.filter(item => item.id !== film.id));
      setAdminManageSuccess(isTrailer
        ? (body.enabled ? "An nuna trailer." : "An ɓoye trailer.")
        : (body.hiddenFromCatalog ? "An ɓoye fim daga kasida. Masu sayensa suna da shi a My Movies." : "An dawo da fim cikin kasida."));
      await Promise.all([loadFilms(), loadMyMovies(false)]);
    } catch (error) {
      setAdminManageError(error.message);
    } finally {
      setVisibilitySaving(false);
    }
  }

  function openAdminManageFilms() {
    if (user?.role !== "ADMIN") {
      return;
    }

    setAdminEditingFilm(null);
    setAdminFilmSearch("");
    setAdminManageError("");
    setAdminManageSuccess("");

    navigateTo("adminManageFilms");
    void loadAdminCatalog();
  }

  // ===================================================
// ADMIN - LOAD PASSWORD RESET REQUESTS
// ===================================================

async function loadAdminPasswordResetRequests() {
  if (user?.role !== "ADMIN") {
    return;
  }

  const token = getSessionToken();

  if (!token) {
    setAdminResetError(
      "Admin session token bai samu ba."
    );
    return;
  }

  try {
    setAdminResetLoading(true);
    setAdminResetError("");

    const response = await fetch(
      `${API_URL}/api/admin/password-reset-requests`,
      {
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await readJson(response);

    if (!response.ok) {
      throw new Error(
        data?.message ||
          "An kasa dauko password reset requests."
      );
    }

    setAdminResetRequests(
      Array.isArray(data?.requests)
        ? data.requests
        : []
    );
  } catch (error) {
    console.error(
      "LOAD ADMIN PASSWORD RESET REQUESTS ERROR:",
      error
    );

    setAdminResetError(
      error?.message ||
        "An samu matsala wajen dauko reset requests."
    );
  } finally {
    setAdminResetLoading(false);
  }
}


// ===================================================
// ADMIN - APPROVE PASSWORD RESET
// ===================================================

async function approveAdminPasswordReset(
  requestId
) {
  const id = Number(requestId);

  if (
    user?.role !== "ADMIN" ||
    !Number.isInteger(id) ||
    id <= 0
  ) {
    return;
  }

  const token = getSessionToken();

  if (!token) {
    setAdminResetError(
      "Admin session token bai samu ba."
    );
    return;
  }

  try {
    setAdminResetApprovingId(id);
    setAdminResetError("");

    const response = await fetch(
      `${API_URL}/api/admin/password-reset-requests/${id}/approve`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const data = await readJson(response);

    if (!response.ok) {
      throw new Error(
        data?.message ||
          "An kasa approve reset request."
      );
    }

    if (!data?.resetCode) {
      throw new Error(
        "Backend bai dawo da reset code ba."
      );
    }

    setAdminResetCodes((current) => ({
      ...current,

      [id]: {
        code: String(data.resetCode),
        expiresAt:
          data?.expiresAt || null,
        user:
          data?.user || null,
      },
    }));

    setAdminResetRequests((current) =>
      current.filter(
        (request) =>
          Number(request.id) !== id
      )
    );
  } catch (error) {
    console.error(
      "APPROVE PASSWORD RESET ERROR:",
      error
    );

    setAdminResetError(
      error?.message ||
        "An samu matsala wajen approve reset."
    );
  } finally {
    setAdminResetApprovingId(null);
  }
}
  // ===================================================
  // LOAD FILMS
  // ===================================================

  async function loadFilms() {
    try {
      setFilmsLoading(true);
      setFilmsError("");

      const response =
        await fetch(
          `${API_URL}/api/films`
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa ɗauko fina-finai."
        );
      }

      const result =
        Array.isArray(data?.films)
          ? data.films
              .map(normalizeFilm)
              .filter(Boolean)
          : [];

      setFilms(result);
    } catch (error) {
      console.error(
        "LOAD FILMS ERROR:",
        error
      );

      setFilmsError(
        error?.message ||
          "An samu matsala wajen ɗauko fina-finai."
      );
    } finally {
      setFilmsLoading(false);
    }
  }

  async function handleForgotRequest(event) {
    event.preventDefault();

    const phoneValue = forgotPhone.trim();

    if (!phoneValue) {
      setForgotError("Ka saka phone number.");
      return;
    }

    try {
      setForgotLoading(true);
      setForgotError("");
      setForgotSuccess("");

      const response = await fetch(
        `${API_URL}/api/auth/forgot-password/request`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            phone: phoneValue,
          }),
        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa aika password reset request."
        );
      }

      setForgotSuccess(
        data?.message ||
          "An karbi request. Ka jira reset code daga admin."
      );

      setForgotStep("reset");
    } catch (error) {
      console.error(
        "FORGOT PASSWORD REQUEST ERROR:",
        error
      );

      setForgotError(
        error?.message ||
          "An samu matsala wajen aika request."
      );
    } finally {
      setForgotLoading(false);
    }
  }

  async function handleForgotReset(event) {
    event.preventDefault();

    const phoneValue = forgotPhone.trim();
    const codeValue = resetCode.trim();

    if (!phoneValue) {
      setForgotError("Ka saka phone number.");
      return;
    }

    if (!/^\d{6}$/.test(codeValue)) {
      setForgotError(
        "Reset code ya zama lambobi 6."
      );
      return;
    }

    if (newPassword.length < 6) {
      setForgotError(
        "Sabon password ya zama akalla haruffa 6."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setForgotError(
        "Passwords din ba su yi daidai ba."
      );
      return;
    }

    try {
      setForgotLoading(true);
      setForgotError("");
      setForgotSuccess("");

      const response = await fetch(
        `${API_URL}/api/auth/forgot-password/reset`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            phone: phoneValue,
            code: codeValue,
            newPassword,
            confirmPassword,
          }),
        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa canza password."
        );
      }

      setForgotSuccess(
        data?.message ||
          "Password ya canza cikin nasara."
      );

      setResetCode("");
      setNewPassword("");
      setConfirmPassword("");
      setForgotStep("done");
    } catch (error) {
      console.error(
        "FORGOT PASSWORD RESET ERROR:",
        error
      );

      setForgotError(
        error?.message ||
          "An samu matsala wajen canza password."
      );
    } finally {
      setForgotLoading(false);
    }
  }


  // ===================================================
  // REGISTER
  // ===================================================

  async function handleRegister(
    event
  ) {
    event.preventDefault();

    try {
      setAuthLoading(true);
      setAuthError("");

      const response =
        await fetch(
          `${API_URL}/api/auth/register`,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              fullName:
                fullName.trim(),

              phone:
                phone.trim(),

              password,
            }),
          }
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "Register bai yi nasara ba."
        );
      }

      if (!data?.user?.id) {
        throw new Error(
          "Backend bai dawo da user ID ba."
        );
      }

      localStorage.setItem(
        "nigfilm_user",
        JSON.stringify(
          data.user
        )
      );

      if (
        data?.session?.token
      ) {
        localStorage.setItem(
          "nigfilm_session_token",
          data.session.token
        );
      }

      setUser(data.user);

      setPassword("");

      if (authReturnFilmRef.current) {
        const returnFilm = authReturnFilmRef.current;
        authReturnFilmRef.current = null;
        setSelectedFilm(returnFilm);
        setPage("details");
      } else {
        setPage("home");
      }
    } catch (error) {
      console.error(
        "REGISTER ERROR:",
        error
      );

      setAuthError(
        error?.message ||
          "Register bai yi nasara ba."
      );
    } finally {
      setAuthLoading(false);
    }
  }

  // ===================================================
  // LOGIN
  // ===================================================

  async function handleLogin(
    event
  ) {
    event.preventDefault();

    try {
      setAuthLoading(true);
      setAuthError("");

      const response =
        await fetch(
          `${API_URL}/api/auth/login`,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              phone:
                phone.trim(),

              password,
            }),
          }
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "Login bai yi nasara ba."
        );
      }

      if (!data?.user?.id) {
        throw new Error(
          "Backend bai dawo da user ID ba."
        );
      }

      if (
        !data?.session?.token
      ) {
        throw new Error(
          "Backend bai dawo da session token ba."
        );
      }

      localStorage.setItem(
        "nigfilm_user",
        JSON.stringify(
          data.user
        )
      );

      localStorage.setItem(
        "nigfilm_session_token",
        data.session.token
      );

      setUser(data.user);

      setPassword("");

      if (authReturnFilmRef.current) {
        const returnFilm = authReturnFilmRef.current;
        authReturnFilmRef.current = null;
        setSelectedFilm(returnFilm);
        setPage("details");
      } else {
        setPage("home");
      }
    } catch (error) {
      console.error(
        "LOGIN ERROR:",
        error
      );

      setAuthError(
        error?.message ||
          "Login bai yi nasara ba."
      );
    } finally {
      setAuthLoading(false);
    }
  }

  // ===================================================
  // LOGOUT
  // ===================================================

  function logout() {
    stopAndroidPush(API_URL, getSessionToken());
    localStorage.removeItem(
      "nigfilm_user"
    );

    localStorage.removeItem(
      "nigfilm_session_token"
    );

    setPublicPage("landing");
    setUser(null);
    setMyMovies([]);

    setSelectedFilm(null);

    setFullName("");
    setPhone("");
    setPassword("");

    setAuthMode("login");
    setPage("home");

    navigationReadyRef.current = false;
    window.history.replaceState(
      null,
      "",
      window.location.href
    );

    setAdminFilmId("");
    setAdminVideoFile(null);

    setBunnyStatus(null);
    setUploadProgress(0);

    setPremiumStatus(null);
    setPremiumError("");
    setPremiumLoading(false);
    setPremiumPlans([]);
    setPremiumPlansLoading(false);
    setPremiumSubscribeLoading("");
    setPremiumSubscribeError("");
    setWatchOptionsOpen(false);
    setTutorialOpen(false);
    setWatchProgress({});

    setAdUnlockStatus(null);
    setAdUnlockError("");
    setAdUnlockSuccess("");
    setAdUnlockLoading(false);
    setAdWatchLoading(false);
  }

  // ===================================================
  // LOAD MY MOVIES
  // ===================================================

  async function loadMyMovies(
    changePage = true
  ) {
    if (!user?.id) {
      return;
    }

    if (changePage) {
      openMyMovies();
      return;
    }

    try {
      setMyMoviesLoading(true);
      setMyMoviesError("");

      const response =
        await fetch(
          `${API_URL}/api/web/my-movies?webUserId=${user.id}`,
          {
            headers: getSessionToken() ? { Authorization: `Bearer ${getSessionToken()}` } : {},
            cache: "no-store",
          }
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa ɗauko My Movies."
        );
      }

      const rawMovies =
        data?.movies ||
        data?.films ||
        data?.purchases ||
        [];

      const movies =
        Array.isArray(rawMovies)
          ? rawMovies
              .map(normalizeFilm)
              .filter(Boolean)
          : [];

      setMyMovies(movies);
    } catch (error) {
      console.error(
        "MY MOVIES ERROR:",
        error
      );

      setMyMoviesError(
        error?.message ||
          "An samu matsala wajen ɗauko fina-finan da ka saya."
      );
    } finally {
      setMyMoviesLoading(false);
    }
  }

  // ===================================================
  // LOAD PREMIUM STATUS
  // ===================================================

  async function loadPremiumStatus() {
    const token =
      getSessionToken();

    if (!user?.id || !token) {
      setPremiumStatus(null);
      setPremiumError("");
      return;
    }

    try {
      setPremiumLoading(true);
      setPremiumError("");

      const response =
        await fetch(
          `${API_URL}/api/web/premium/status`,
          {
            headers: {
              Authorization:
                `Bearer ${token}`,
            },
          }
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa duba Premium status."
        );
      }

      setPremiumStatus({
        premium:
          Boolean(data?.premium),

        subscription:
          data?.subscription ||
          null,
      });
    } catch (error) {
      console.error(
        "PREMIUM STATUS ERROR:",
        error
      );

      setPremiumStatus(null);

      setPremiumError(
        error?.message ||
          "An samu matsala wajen duba Premium."
      );
    } finally {
      setPremiumLoading(false);
    }
  }

  // ===================================================
  // LOAD PREMIUM PLANS
  // ===================================================

  async function loadPremiumPlans() {
    const token = getSessionToken();

    if (!user?.id || !token) {
      setPremiumPlans([]);
      return;
    }

    try {
      setPremiumPlansLoading(true);
      setPremiumSubscribeError("");

      const response = await fetch(
        `${API_URL}/api/web/premium/plans`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa dauko Premium plans."
        );
      }
console.log(
  "LIVE PREMIUM PLANS FROM API:",
  data?.plans
);

      setPremiumPlans(
        Array.isArray(data?.plans)
          ? data.plans
          : []
      );
    } catch (error) {
      console.error(
        "PREMIUM PLANS ERROR:",
        error
      );

      setPremiumPlans([]);

      setPremiumSubscribeError(
        error?.message ||
          "An samu matsala wajen dauko Premium plans."
      );
    } finally {
      setPremiumPlansLoading(false);
    }
  }

  // ===================================================
  // START PREMIUM PAYMENT
  // ===================================================

  async function subscribePremium(planId) {
    const token = getSessionToken();

    if (!token || !planId) {
      return;
    }

    try {
      setPremiumSubscribeLoading(planId);
      setPremiumSubscribeError("");

      const response = await fetch(
        `${API_URL}/api/web/premium/initialize`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
         body: JSON.stringify({
  plan: planId,
  returnTo: window.Capacitor?.isNativePlatform?.()
    ? "app"
    : "web",
}),

        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa fara Premium payment."
        );
      }

      if (!data?.authorizationUrl) {
        throw new Error(
          "Ba a samu hanyar biyan Premium ba."
        );
      }

      window.location.href =
        data.authorizationUrl;
    } catch (error) {
      console.error(
        "PREMIUM SUBSCRIBE ERROR:",
        error
      );

      setPremiumSubscribeError(
        error?.message ||
          "An samu matsala wajen bude Premium payment."
      );
    } finally {
      setPremiumSubscribeLoading("");
    }
  }
  // ===================================================
  // LOAD AD UNLOCK STATUS
  // ===================================================

  async function loadAdUnlockStatus(filmId) {
    const token = getSessionToken();
    const id = Number(filmId);

    if (
      !token ||
      !Number.isInteger(id) ||
      id <= 0
    ) {
      setAdUnlockStatus(null);
      return null;
    }

    try {
      setAdUnlockLoading(true);
      setAdUnlockError("");

      const response = await fetch(
        `${API_URL}/api/web/ads/unlock-status/${id}`,
        {
          headers: {
            Authorization:
              `Bearer ${token}`,
          },
        }
      );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa duba matsayin talla."
        );
      }

      const normalized = {
        ...data,
        filmId: Number(
          data?.filmId || id
        ),
        watchedAds: Number(
          data?.watchedAds || 0
        ),
        requiredAds: Number(
          data?.requiredAds || 5
        ),
        unlocked:
          Boolean(data?.unlocked),
        expiresAt:
          data?.expiresAt || null,
      };

      setAdUnlockStatus(
        normalized
      );

      return normalized;
    } catch (error) {
      console.error(
        "AD UNLOCK STATUS ERROR:",
        error
      );

      setAdUnlockStatus(null);

      setAdUnlockError(
        error?.message ||
          "An samu matsala wajen duba talla."
      );

      return null;
    } finally {
      setAdUnlockLoading(false);
    }
  }

  // ===================================================
  // COMPLETE REWARDED AD
  // ===================================================

  async function completeRewardedAd({
    filmId,
    attemptToken,
  }) {
    const token = getSessionToken();

    const response = await fetch(
      `${API_URL}/api/web/ads/complete-attempt`,
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",

          Authorization:
            `Bearer ${token}`,
        },

        body: JSON.stringify({
          filmId:
            Number(filmId),

          attemptToken,
        }),
      }
    );

    const data =
      await readJson(response);

    if (!response.ok) {
      throw new Error(
        data?.message ||
          "An kasa tabbatar da reward ɗin talla."
      );
    }

    const normalized = {
      ...data,

      filmId:
        Number(filmId),

      watchedAds:
        Number(
          data?.watchedAds || 0
        ),

      requiredAds:
        Number(
          data?.requiredAds || 5
        ),

      unlocked:
        Boolean(data?.unlocked),

      expiresAt:
        data?.expiresAt || null,
    };

    setAdUnlockStatus(
      normalized
    );

    if (normalized.unlocked) {
      setAdUnlockSuccess(
        language === "HAUSA"
          ? "✅ Ka gama talla 5. An buɗe wannan film na awa 24."
          : "✅ You completed 5 ads. This movie is unlocked for 24 hours."
      );
    } else {
      setAdUnlockSuccess(
        language === "HAUSA"
          ? `✅ An kirga tallar. ${normalized.watchedAds}/${normalized.requiredAds} sun cika.`
          : `✅ Ad counted. ${normalized.watchedAds}/${normalized.requiredAds} completed.`
      );
    }

    return normalized;
  }

  // ===================================================
  // WATCH REAL GOOGLE REWARDED AD
  // ===================================================
   async function watchRewardedAd(filmId) {
  if (!requireAuth("login")) {
    return;
  }

  const token =
    getSessionToken();

  const id =
    Number(filmId);

    if (
      !token ||
      !Number.isInteger(id) ||
      id <= 0
    ) {
      return;
    }

    if (
      adUnlockStatus?.filmId === id &&
      adUnlockStatus?.unlocked
    ) {
      setAdUnlockSuccess(
        language === "HAUSA"
          ? "✅ Wannan film a buɗe yake yanzu."
          : "✅ This movie is already unlocked."
      );
      return;
    }

    if (
      !REWARDED_AD_UNIT_PATH
    ) {
      setAdUnlockError(
        language === "HAUSA"
          ? "Google Rewarded Ad Unit Path bai saita ba tukuna."
          : "Google Rewarded Ad Unit Path is not configured yet."
      );
      return;
    }

    try {
      setAdWatchLoading(true);
      setAdUnlockError("");
      setAdUnlockSuccess("");

      await loadGooglePublisherTag();

      await new Promise(
        (resolve, reject) => {
          window.googletag.cmd.push(
            () => {
              const googletag =
                window.googletag;

              let rewardedSlot =
                googletag.defineOutOfPageSlot(
                  REWARDED_AD_UNIT_PATH,
                  googletag.enums
                    .OutOfPageFormat
                    .REWARDED
                );

              if (!rewardedSlot) {
                reject(
                  new Error(
                    language === "HAUSA"
                      ? "Wannan browser/device bai goyi bayan rewarded ad ba."
                      : "Rewarded ads are not supported on this browser/device."
                  )
                );
                return;
              }

              rewardedSlot.addService(
                googletag.pubads()
              );

              let attemptToken = "";
              let rewardGranted = false;
              let completionPromise = null;
              let finished = false;

              const pubads =
                googletag.pubads();

              const cleanup = () => {
                if (finished) {
                  return;
                }

                finished = true;

                clearTimeout(
                  readyTimeout
                );

                try {
                  pubads.removeEventListener(
                    "rewardedSlotReady",
                    onRewardedReady
                  );

                  pubads.removeEventListener(
                    "rewardedSlotGranted",
                    onRewardedGranted
                  );

                  pubads.removeEventListener(
                    "rewardedSlotClosed",
                    onRewardedClosed
                  );

                  pubads.removeEventListener(
                    "slotRenderEnded",
                    onSlotRenderEnded
                  );

                  googletag.destroySlots(
                    [rewardedSlot]
                  );
                } catch {
                  // Ignore GPT cleanup differences.
                }

                rewardedSlot = null;
              };

              const fail = (
                error
              ) => {
                cleanup();
                reject(error);
              };

              async function startBackendAttempt() {
                const startResponse =
                  await fetch(
                    `${API_URL}/api/web/ads/start-attempt`,
                    {
                      method: "POST",

                      headers: {
                        "Content-Type":
                          "application/json",

                        Authorization:
                          `Bearer ${token}`,
                      },

                      body:
                        JSON.stringify({
                          filmId: id,
                        }),
                    }
                  );

                const startData =
                  await readJson(
                    startResponse
                  );

                if (
                  startData
                    ?.alreadyHasAccess ||
                  startData
                    ?.alreadyUnlocked
                ) {
                  const status =
                    await loadAdUnlockStatus(
                      id
                    );

                  if (
                    status?.unlocked
                  ) {
                    setAdUnlockSuccess(
                      language === "HAUSA"
                        ? "✅ Wannan film a buɗe yake yanzu."
                        : "✅ This movie is already unlocked."
                    );
                  }

                  return "";
                }

                if (
                  !startResponse.ok
                ) {
                  throw new Error(
                    startData?.message ||
                      "An kasa fara Ad attempt."
                  );
                }

                const rawToken =
                  String(
                    startData
                      ?.attemptToken ||
                      ""
                  ).trim();

                if (!rawToken) {
                  throw new Error(
                    "Backend bai dawo da Ad attempt token ba."
                  );
                }

                return rawToken;
              }

              async function onRewardedReady(
                event
              ) {
                if (
                  event.slot !==
                    rewardedSlot ||
                  finished
                ) {
                  return;
                }

                try {
                  attemptToken =
                    await startBackendAttempt();

                  if (!attemptToken) {
                    cleanup();
                    resolve();
                    return;
                  }

                  event.makeRewardedVisible();
                } catch (error) {
                  fail(error);
                }
              }

              function onRewardedGranted(
                event
              ) {
                if (
                  event.slot !==
                    rewardedSlot ||
                  finished ||
                  !attemptToken
                ) {
                  return;
                }

                rewardGranted = true;

                completionPromise =
                  completeRewardedAd({
                    filmId: id,
                    attemptToken,
                  });
              }

              async function onRewardedClosed(
                event
              ) {
                if (
                  event.slot !==
                    rewardedSlot ||
                  finished
                ) {
                  return;
                }

                try {
                  if (
                    rewardGranted &&
                    completionPromise
                  ) {
                    await completionPromise;
                  } else {
                    setAdUnlockSuccess(
                      language === "HAUSA"
                        ? "Ba a kirga talla ba saboda ba a kai ga reward ba."
                        : "The ad was not counted because the reward requirement was not reached."
                    );
                  }

                  cleanup();
                  resolve();
                } catch (error) {
                  fail(error);
                }
              }

              function onSlotRenderEnded(
                event
              ) {
                if (
                  event.slot ===
                    rewardedSlot &&
                  event.isEmpty
                ) {
                  fail(
                    new Error(
                      language === "HAUSA"
                        ? "Babu rewarded ad da aka samu yanzu. Ka sake gwadawa daga baya."
                        : "No rewarded ad is available right now. Please try again later."
                    )
                  );
                }
              }

              pubads.addEventListener(
                "rewardedSlotReady",
                onRewardedReady
              );

              pubads.addEventListener(
                "rewardedSlotGranted",
                onRewardedGranted
              );

              pubads.addEventListener(
                "rewardedSlotClosed",
                onRewardedClosed
              );

              pubads.addEventListener(
                "slotRenderEnded",
                onSlotRenderEnded
              );

              const readyTimeout =
                setTimeout(() => {
                  fail(
                    new Error(
                      language === "HAUSA"
                        ? "Rewarded ad bai shirya ba. Ka sake gwadawa."
                        : "The rewarded ad did not become ready. Please try again."
                    )
                  );
                }, 20000);

              googletag.enableServices();

              googletag.display(
                rewardedSlot
              );
            }
          );
        }
      );

      await loadAdUnlockStatus(
        id
      );
    } catch (error) {
      console.error(
        "WATCH REWARDED AD ERROR:",
        error
      );

      setAdUnlockError(
        error?.message ||
          "An samu matsala wajen nuna rewarded ad."
      );
    } finally {
      setAdWatchLoading(false);
    }
  }

  // ===================================================
  // BUY MOVIE
  // ===================================================
async function buyMovie(
  film, browserHandoff
) {
  if (!requireAuth("login")) {
    return;
  }
  
    if (
      isPurchased(film.id)
    ) {
      const purchasedFilm =
        findPurchasedMovie(
          film.id
        ) || film;

      openFilm(
        purchasedFilm
      );

      return;
    }

    try {
      setPaymentLoading(true);
      setPaymentError("");

      const response =
        await fetch(
          `${API_URL}/api/web/payments/initialize`,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
              Authorization: `Bearer ${getSessionToken()}`,
            },

          body: JSON.stringify({
  webUserId: user.id,
  filmId: film.id,
  ...(browserHandoff ? { browserHandoff } : {}),
  returnTo: window.Capacitor?.isNativePlatform?.()
    ? "app"
    : "web",
}),
          }
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        const recovery = response.status === 401
          ? "session"
          : data?.code === "HANDOFF_ACCOUNT_MISMATCH" ? "account" : null;
        if (browserHandoff && recovery && !browserBuyRecovery.current.has(recovery)) {
          browserBuyRecovery.current.add(recovery);
          logout();
          browserBuyStarted.current = false;
          setBrowserBuy({ filmId: Number(film.id), intent: browserHandoff });
          setPublicPage("auth");
          setAuthError(language === "HAUSA"
            ? "Shiga da asusun NIGFILM ɗin da ke cikin app. Za mu ci gaba da fim ɗin da ka zaɓa."
            : "Sign in with the NIGFILM account used in the app. We'll continue with the movie you selected.");
          return;
        }
        throw new Error(
          data?.message ||
            "An kasa fara payment."
        );
      }

      if (
        !data.authorizationUrl
      ) {
        throw new Error(
          "Ba a samu hanyar biyan kuɗi ba."
        );
      }

      window.location.href =
        data.authorizationUrl;
    } catch (error) {
      setPaymentError(
        error?.message ||
          "An samu matsala wajen buɗe shafin biyan kuɗi."
      );
    } finally {
      setPaymentLoading(false);
    }
  }

  // ===================================================
  // DIRECT MOVIE DOWNLOAD
  // ===================================================

  async function downloadMovie(
    film
  ) {
    if (!user?.id) {
      return;
    }

    if (
  !isPurchased(film.id) &&
  !hasPremium
) {
  setVideoError(
    "Sai ka sayi film ko ka kunna Premium kafin download."
  );

  return;
}
    setVideoError("");

    let downloadUrl =
      `${API_URL}/api/web/movies/` +
      `${film.id}/download` +
      `?webUserId=${user.id}`;

    if (film.hiddenFromCatalog) {
      try {
        const response = await fetch(`${API_URL}/api/web/movies/${film.id}/download-ticket`, {
          method: "POST",
          headers: { Authorization: `Bearer ${getSessionToken()}` },
        });
        const data = await readJson(response);
        if (!response.ok || !data?.ticket) throw new Error(data?.message || "An kasa shirya download.");
        downloadUrl += `&ticket=${encodeURIComponent(data.ticket)}`;
      } catch (error) {
        setVideoError(error.message);
        return;
      }
    }

   const iframe =
  document.createElement("iframe");

iframe.style.display = "none";
iframe.src = downloadUrl;

document.body.appendChild(iframe);

setTimeout(() => {
  iframe.remove();
}, 60 * 60 * 1000);
  }

  // ===================================================
  // ADMIN - LOAD BUNNY STATUS
  // ===================================================

  async function loadBunnyStatus(
    filmId
  ) {
    const id =
      Number(filmId);

    if (
      !Number.isInteger(id) ||
      id <= 0
    ) {
      setBunnyStatus(null);

      return;
    }

    try {
      setBunnyStatusLoading(
        true
      );

      setBunnyStatusError("");

      const response =
        await fetch(
          `${API_URL}/api/admin/bunny/status/${id}`,
          {
            headers: {
              Authorization:
                `Bearer ${getSessionToken()}`,
            },
          }
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa duba Bunny status."
        );
      }

      setBunnyStatus(
        data?.bunny || null
      );
    } catch (error) {
      console.error(
        "BUNNY STATUS ERROR:",
        error
      );

      setBunnyStatus(null);

      setBunnyStatusError(
        error?.message ||
          "An samu matsala wajen duba status."
      );
    } finally {
      setBunnyStatusLoading(
        false
      );
    }
  }

  // ===================================================
  // ADMIN - REPLACE VIDEO
  // ===================================================

  async function replaceFilmOnBunny() {
    const filmId =
      Number(adminFilmId);

    if (
      !Number.isInteger(filmId) ||
      filmId <= 0
    ) {
      setUploadError(
        "Ka zaɓi film da farko."
      );

      return;
    }

    if (!adminVideoFile) {
      setUploadError(
        "Ka zaɓi sabon video da za a saka."
      );

      return;
    }

    try {
      setUploading(true);

      setUploadProgress(0);

      setUploadError("");
      setUploadSuccess("");

      // ===============================================
      // PREPARE REPLACE
      // ===============================================

      const response =
        await fetch(
          `${API_URL}/api/admin/bunny/prepare-replace`,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",

              Authorization:
                `Bearer ${getSessionToken()}`,
            },

            body: JSON.stringify({
              filmId,
            }),
          }
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa shirya Replace Video."
        );
      }

      const uploadInfo =
        data?.upload;

      if (
        !uploadInfo?.endpoint ||
        !uploadInfo?.libraryId ||
        !uploadInfo?.videoId ||
        !uploadInfo
          ?.authorizationSignature ||
        !uploadInfo
          ?.authorizationExpire
      ) {
        throw new Error(
          "Backend bai dawo da cikakken Bunny Replace credentials ba."
        );
      }

      // ===============================================
      // TUS REPLACE
      // ===============================================
const upload =
  new tus.Upload(
    adminVideoFile,
    {
      endpoint:
        uploadInfo.endpoint,

      retryDelays: [
        0,
        3000,
        5000,
        10000,
        20000,
      ],

      headers: {
        AuthorizationSignature:
          uploadInfo.authorizationSignature,

        AuthorizationExpire:
          uploadInfo.authorizationExpire,

        VideoId:
          uploadInfo.videoId,

        LibraryId:
          uploadInfo.libraryId,
      },

      metadata: {
        filetype:
          adminVideoFile.type ||
          "video/mp4",

        title:
          adminVideoFile.name,
      },

      onError(error) {
        console.error(
          "BUNNY TUS UPLOAD ERROR:",
          error
        );

        setUploading(false);

        setUploadError(
          error?.message ||
            "Upload bai yi nasara ba."
        );
      },

      onProgress(
        bytesUploaded,
        bytesTotal
      ) {
        const percentage =
          bytesTotal > 0
            ? (
                (bytesUploaded /
                  bytesTotal) *
                100
              ).toFixed(1)
            : 0;

        setUploadProgress(
          Number(percentage)
        );
      },

      async onSuccess() {
        try {
          setUploadProgress(100);

          // ===========================================
          // FINALIZE BUNNY MIGRATION IN DATABASE
          // ===========================================

          const completeResponse =
            await fetch(
              `${API_URL}/api/admin/bunny/upload-complete`,
              {
                method: "POST",

                headers: {
                  "Content-Type":
                    "application/json",

                  Authorization:
                    `Bearer ${getSessionToken()}`,
                },

                body: JSON.stringify({
                  filmId,

                  bunnyVideoId:
                    uploadInfo.videoId,
                }),
              }
            );

          const completeData =
            await readJson(
              completeResponse
            );

          if (!completeResponse.ok) {
            throw new Error(
              completeData?.message ||
                "Upload ya gama amma an kasa sabunta film a database."
            );
          }

          setUploading(false);

          setUploadSuccess(
            `✅ "${data?.film?.title || adminVideoFile.name}" ya shiga sabon Bunny Stream. Ana processing dinsa.`
          );

          setAdminVideoFile(
            null
          );

          await loadBunnyStatus(
            filmId
          );
        } catch (error) {
          console.error(
            "BUNNY UPLOAD COMPLETE ERROR:",
            error
          );

          setUploading(false);

          setUploadError(
            error?.message ||
              "Upload ya gama amma an kasa kammala migration."
          );
        }
      },
    }
  );

const previousUploads =
  await upload.findPreviousUploads();

if (
  previousUploads.length > 0
) {
  upload.resumeFromPreviousUpload(
    previousUploads[0]
  );
}

upload.start();

} catch (error) {
  console.error(
    "ADMIN UPLOAD ERROR:",
    error
  );

  setUploading(false);

  setUploadError(
    error?.message ||
      "An samu matsala wajen upload."
  );
}
}
  // ===================================================
  // ADMIN - UPLOAD VIDEO TO BUNNY
  // ===================================================

  async function uploadFilmToBunny() {
    const filmId =
      Number(adminFilmId);

    if (
      !Number.isInteger(filmId) ||
      filmId <= 0
    ) {
      setUploadError(
        "Ka zaɓi film da farko."
      );

      return;
    }

    if (!adminVideoFile) {
      setUploadError(
        "Ka zaɓi video/file da za a upload."
      );

      return;
    }

    try {
      setUploading(true);

      setUploadProgress(0);

      setUploadError("");
      setUploadSuccess("");

      // ===============================================
      // PREPARE UPLOAD
      // ===============================================

      const response =
        await fetch(
          `${API_URL}/api/admin/bunny/prepare-upload`,
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",

              Authorization:
                `Bearer ${getSessionToken()}`,
            },

            body: JSON.stringify({
              filmId,
            }),
          }
        );

      const data =
        await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa shirya Bunny upload."
        );
      }

      const uploadInfo =
        data?.upload;

      if (
        !uploadInfo?.endpoint ||
        !uploadInfo?.libraryId ||
        !uploadInfo?.videoId ||
        !uploadInfo
          ?.authorizationSignature ||
        !uploadInfo
          ?.authorizationExpire
      ) {
        throw new Error(
          "Backend bai dawo da cikakken Bunny upload credentials ba."
        );
      }

      // ===============================================
      // TUS UPLOAD
      // ===============================================

      const upload =
        new tus.Upload(
          adminVideoFile,
          {
            endpoint:
              uploadInfo.endpoint,

            retryDelays: [
              0,
              3000,
              5000,
              10000,
              20000,
            ],

            headers: {
              AuthorizationSignature:
                uploadInfo
                  .authorizationSignature,

              AuthorizationExpire:
                uploadInfo
                  .authorizationExpire,

              VideoId:
                uploadInfo.videoId,

              LibraryId:
                uploadInfo.libraryId,
            },

            metadata: {
              filetype:
                adminVideoFile.type ||
                "video/mp4",

              title:
                adminVideoFile.name,
            },

            onError(error) {
              console.error(
                "BUNNY TUS UPLOAD ERROR:",
                error
              );

              setUploading(false);

              setUploadError(
                error?.message ||
                  "Upload bai yi nasara ba."
              );
            },

            onProgress(
              bytesUploaded,
              bytesTotal
            ) {
              const percentage =
                bytesTotal > 0
                  ? (
                      (bytesUploaded /
                        bytesTotal) *
                      100
                    ).toFixed(1)
                  : 0;

              setUploadProgress(
                Number(
                  percentage
                )
              );
            },

            onSuccess() {
              setUploading(false);

              setUploadProgress(
                100
              );

              setUploadSuccess(
                `✅ "${data?.film?.title || adminVideoFile.name}" ya shiga Bunny Stream. Bunny zai fara transcoding.`
              );

              setAdminVideoFile(
                null
              );

              loadBunnyStatus(
                filmId
              );
            },
          }
        );

      const previousUploads =
        await upload.findPreviousUploads();

      if (
        previousUploads.length >
        0
      ) {
        upload.resumeFromPreviousUpload(
          previousUploads[0]
        );
      }

      upload.start();
    } catch (error) {
      console.error(
        "ADMIN UPLOAD ERROR:",
        error
      );

      setUploading(false);

      setUploadError(
        error?.message ||
          "An samu matsala wajen upload."
      );
    }
  }

  // ===================================================
  // ADMIN - OPEN FILM EDITOR
  // ===================================================
   function openAdminFilmEditor(film) {
  if (!film?.id) {
    return;
  }

  setAdminEditingFilm(film);
  setAdminEditTitle(film.title || "");
  setAdminEditDescription(film.description || "");
  setAdminEditCategory(film.category || "");
  setAdminEditStudioId(
    film.studioId
      ? String(film.studioId)
      : ""
  );
  setAdminEditPrice(String(film.price ?? ""));
  setAdminEditFeatured(Boolean(film.featured));
  setAdminManageError("");
  setAdminManageSuccess("");
}
  // ===================================================
  // ADMIN - CLOSE FILM EDITOR
  // ===================================================

  function closeAdminFilmEditor() {
    if (adminSavingFilm) {
      return;
    }

    setAdminEditingFilm(null);
    setAdminEditTitle("");
    setAdminEditDescription("");
    setAdminEditCategory("");
    setAdminEditStudioId("");
    setAdminEditPrice("");
    setAdminEditFeatured(false);
    setAdminManageError("");
    setAdminManageSuccess("");
  }

  // ===================================================
  // ADMIN - SAVE FILM CHANGES
  // ===================================================

  async function saveAdminFilmChanges() {
    if (!adminEditingFilm?.id) {
      setAdminManageError("Ka zaɓi film da za ka gyara.");
      return;
    }

    const title = adminEditTitle.trim();
    const description = adminEditDescription.trim();
    const category = adminEditCategory.trim();
    const price = Number(adminEditPrice);
    const studioId =
  adminEditStudioId
    ? Number(adminEditStudioId)
    : null;

    if (!title) {
      setAdminManageError("Ka rubuta sunan film.");
      return;
    }

    if (!description) {
      setAdminManageError("Ka rubuta bayanin film.");
      return;
    }

    if (!category) {
      setAdminManageError("Ka rubuta category.");
      return;
    }

    if (!Number.isInteger(price) || price < 0) {
      setAdminManageError("Ka saka price mai kyau.");
      return;
    }
const isIndia =
  category
    .toLowerCase()
    .includes("india");

if (
  isIndia &&
  !studioId
) {
  setAdminManageError(
    "Ka zaɓi Studio / Company na wannan film."
  );
  return;
}

    try {
      setAdminSavingFilm(true);
      setAdminManageError("");
      setAdminManageSuccess("");

      const response = await fetch(
        `${API_URL}/api/admin/films/${adminEditingFilm.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${getSessionToken()}`,
          },
          body: JSON.stringify({
            title,
            description,
            category,
            studioId,
            price,
            featured: adminEditFeatured,
          }),
        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(data?.message || "An kasa gyara film.");
      }
  
      const updatedFilm = normalizeFilm(data?.film);

      if (updatedFilm) {
        setFilms((currentFilms) =>
          currentFilms.map((film) =>
            Number(film.id) === Number(updatedFilm.id)
              ? { ...film, ...updatedFilm }
              : film
          )
        );

        setAdminCatalogFilms(current => current.map(film => film.id === updatedFilm.id ? { ...film, ...updatedFilm } : film));
        setAdminEditingFilm(updatedFilm);
        setAdminEditTitle(updatedFilm.title || "");
        setAdminEditDescription(updatedFilm.description || "");
        setAdminEditCategory(updatedFilm.category || "");
        setAdminEditStudioId(updatedFilm.studioId ? String(updatedFilm.studioId) : "");
        setAdminEditPrice(String(updatedFilm.price ?? ""));
        setAdminEditFeatured(Boolean(updatedFilm.featured));
      } else {
        await loadFilms();
      }

      setAdminManageSuccess(
        data?.message || "✅ An gyara film cikin nasara."
      );
    } catch (error) {
      console.error("ADMIN SAVE FILM ERROR:", error);
      setAdminManageError(
        error?.message || "An samu matsala wajen gyara film."
      );
    } finally {
      setAdminSavingFilm(false);
    }
  }

  // ===================================================
  // ADMIN - LOAD TRAILER STATUS
  // ===================================================

  async function loadTrailerStatus(filmId) {
    const id = Number(filmId);

    if (!Number.isInteger(id) || id <= 0) {
      setTrailerStatus(null);
      return;
    }

    try {
      setTrailerStatusLoading(true);
      setTrailerStatusError("");

      const response = await fetch(
        `${API_URL}/api/admin/bunny/trailer-status/${id}`,
        {
          headers: {
            Authorization: `Bearer ${getSessionToken()}`,
          },
        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa duba trailer status."
        );
      }

      setTrailerStatus(
        data?.trailer || null
      );
    } catch (error) {
      console.error(
        "TRAILER STATUS ERROR:",
        error
      );

      setTrailerStatus(null);
      setTrailerStatusError(
        error?.message ||
          "An samu matsala wajen duba trailer status."
      );
    } finally {
      setTrailerStatusLoading(false);
    }
  }

  // ===================================================
  // ADMIN - UPLOAD / REPLACE TRAILER
  // ===================================================

  async function uploadTrailerToBunny() {
    const filmId = Number(adminFilmId);

    if (!Number.isInteger(filmId) || filmId <= 0) {
      setTrailerUploadError(
        "Ka zaɓi film da farko."
      );
      return;
    }

    if (!trailerVideoFile) {
      setTrailerUploadError(
        "Ka zaɓi trailer video da za a upload."
      );
      return;
    }

    try {
      setTrailerUploading(true);
      setTrailerUploadProgress(0);
      setTrailerUploadError("");
      setTrailerUploadSuccess("");

      const selected = films.find(
        (film) =>
          Number(film.id) === filmId
      );

      const replacing = Boolean(
        selected?.trailerBunnyVideoId
      );

      const endpoint = replacing
        ? "/api/admin/bunny/prepare-trailer-replace"
        : "/api/admin/bunny/prepare-trailer-upload";

      const response = await fetch(
        `${API_URL}${endpoint}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${getSessionToken()}`,
          },
          body: JSON.stringify({ filmId }),
        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa shirya trailer upload."
        );
      }

      const uploadInfo = data?.upload;

      if (
        !uploadInfo?.endpoint ||
        !uploadInfo?.libraryId ||
        !uploadInfo?.videoId ||
        !uploadInfo?.authorizationSignature ||
        !uploadInfo?.authorizationExpire
      ) {
        throw new Error(
          "Backend bai dawo da cikakken trailer upload credentials ba."
        );
      }

      const upload = new tus.Upload(
        trailerVideoFile,
        {
          endpoint: uploadInfo.endpoint,
          retryDelays: [
            0,
            3000,
            5000,
            10000,
            20000,
          ],
          headers: {
            AuthorizationSignature:
              uploadInfo.authorizationSignature,
            AuthorizationExpire:
              uploadInfo.authorizationExpire,
            VideoId: uploadInfo.videoId,
            LibraryId: uploadInfo.libraryId,
          },
          metadata: {
            filetype:
              trailerVideoFile.type ||
              "video/mp4",
            title:
              trailerVideoFile.name,
          },
          onError(error) {
            console.error(
              "TRAILER TUS UPLOAD ERROR:",
              error
            );
            setTrailerUploading(false);
            setTrailerUploadError(
              error?.message ||
                "Trailer upload bai yi nasara ba."
            );
          },
          onProgress(
            bytesUploaded,
            bytesTotal
          ) {
            const percentage =
              bytesTotal > 0
                ? (
                    (bytesUploaded /
                      bytesTotal) *
                    100
                  ).toFixed(1)
                : 0;

            setTrailerUploadProgress(
              Number(percentage)
            );
          },
          onSuccess: async () => {
            try {
              const completeResponse =
                await fetch(
                  `${API_URL}/api/admin/bunny/trailer-upload-complete`,
                  {
                    method: "POST",
                    headers: {
                      "Content-Type":
                        "application/json",
                      Authorization:
                        `Bearer ${getSessionToken()}`,
                    },
                    body: JSON.stringify({
                      filmId,
                    }),
                  }
                );

              const completeData =
                await readJson(
                  completeResponse
                );

              if (!completeResponse.ok) {
                throw new Error(
                  completeData?.message ||
                    "Trailer ya upload amma an kasa kunna shi."
                );
              }

              setTrailerUploadProgress(100);
              setTrailerUploadSuccess(
                replacing
                  ? "✅ An maye gurbin trailer cikin nasara."
                  : "✅ Trailer ya shiga Bunny Stream kuma an kunna shi."
              );
              setTrailerVideoFile(null);

              await loadFilms();
              await loadTrailerStatus(
                filmId
              );
            } catch (error) {
              console.error(
                "TRAILER COMPLETE ERROR:",
                error
              );
              setTrailerUploadError(
                error?.message ||
                  "Trailer ya upload amma an samu matsala wajen kammalawa."
              );
            } finally {
              setTrailerUploading(false);
            }
          },
        }
      );

      const previousUploads =
        await upload.findPreviousUploads();

      if (previousUploads.length > 0) {
        upload.resumeFromPreviousUpload(
          previousUploads[0]
        );
      }

      upload.start();
    } catch (error) {
      console.error(
        "ADMIN TRAILER UPLOAD ERROR:",
        error
      );
      setTrailerUploading(false);
      setTrailerUploadError(
        error?.message ||
          "An samu matsala wajen trailer upload."
      );
    }
  }

  // ===================================================
  // ADMIN - ENABLE / DISABLE TRAILER
  // ===================================================

  async function toggleTrailerEnabled() {
    const filmId = Number(adminFilmId);

    if (!Number.isInteger(filmId) || filmId <= 0) {
      return;
    }

    try {
      setTrailerUploadError("");
      setTrailerUploadSuccess("");

      const enabled =
        !Boolean(trailerStatus?.enabled);

      const response = await fetch(
        `${API_URL}/api/admin/films/${filmId}/trailer-enabled`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${getSessionToken()}`,
          },
          body: JSON.stringify({
            enabled,
          }),
        }
      );

      const data = await readJson(response);

      if (!response.ok) {
        throw new Error(
          data?.message ||
            "An kasa canza trailer status."
        );
      }

      setTrailerUploadSuccess(
        enabled
          ? "✅ An kunna trailer."
          : "✅ An kashe trailer."
      );

      await loadFilms();
      await loadTrailerStatus(filmId);
    } catch (error) {
      console.error(
        "TOGGLE TRAILER ERROR:",
        error
      );
      setTrailerUploadError(
        error?.message ||
          "An samu matsala wajen canza trailer status."
      );
    }
  }

  // ===================================================
  // FILTER FILMS
  // ===================================================

  const filteredFilms =
    useMemo(() => {
      const query =
        search
          .trim()
          .toLowerCase();

      return films.filter(
        (film) => {
          const title =
            String(
              film.title ||
                ""
            ).toLowerCase();

          const description =
            String(
              film.description ||
                ""
            ).toLowerCase();

          const category =
            String(
              film.category ||
                ""
            )
              .trim()
              .toLowerCase();

          const matchesSearch =
            !query ||
            title.includes(query) ||
            description.includes(
              query
            ) ||
            category.includes(
              query
            );

          let matchesCategory =
            true;

          if (
            activeCategory ===
            "Hausa"
          ) {
            matchesCategory =
              category.includes(
                "hausa"
              );
          }

          if (
            activeCategory ===
            "India Fassara"
          ) {
            matchesCategory =
              category.includes(
                "india"
              ) ||
              category.includes(
                "indian"
              );
          }

          if (
            activeCategory ===
            "American"
          ) {
            matchesCategory =
              category.includes(
                "american"
              ) ||
              category.includes(
                "america"
              );
          }

          if (
            activeCategory ===
            "Series"
          ) {
            matchesCategory =
              category.includes(
                "series"
              );
          }

          const matchesStudio =
  !activeStudio ||
  Number(film.studioId) ===
    Number(activeStudio.id);

return (
  matchesSearch &&
  matchesCategory &&
  matchesStudio
);
        }
      );
    }, [
      films,
      search,
      activeCategory,
      activeStudio,
    ]);
// ===================================================
// DISCOVER AGAIN - ROTATING MOVIES
// ===================================================

const rotatingFilms = useMemo(() => {
  const copy = [...films];

  for (
    let i = copy.length - 1;
    i > 0;
    i--
  ) {
    const j =
      Math.floor(
        Math.random() * (i + 1)
      );

    [copy[i], copy[j]] =
      [copy[j], copy[i]];
  }

  return copy.slice(0, 12);
}, [films, rotationSeed]);

const newestFilms = useMemo(() => {
  return [...films]
    .sort((a, b) => filmCreatedTime(b) - filmCreatedTime(a))
    .slice(0, 10);
}, [films]);

const heroFilms = useMemo(() => {
  const featured = films.filter((film) => film.featured);
  const pool = featured.length >= 3 ? featured : [...featured, ...newestFilms.filter((film) => !film.featured)];
  return pool.slice(0, 6);
}, [films, newestFilms]);
// ===================================================
// GUEST AUTH GATE
// ===================================================
function requireAuth(mode = "login") {
  if (user) {
    return true;
  }

  setAuthMode(mode);
  setAuthError("");
  setPublicPage("auth");

  return false;
}
  useEffect(() => {
    if (!browserBuy || browserBuyStarted.current || !user || !getSessionToken()) return;
    const movie = films.find((film) => Number(film.id) === browserBuy.filmId);
    if (!movie) return;

    browserBuyStarted.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("buyFilm");
    url.hash = "";
    window.history.replaceState(window.history.state, "", url.href);
    setBrowserBuy(null);
    openFilm(movie);
    void buyMovie(movie, browserBuy.intent);
  }, [browserBuy, films, user]);

  // ===================================================
  // AUTH PAGE
  // ===================================================

  if ((!user || (browserBuy && !getSessionToken())) && publicPage === "auth") {
    const continueAsGuest = () => {
      authReturnFilmRef.current = null;
      setAuthError("");
      setPublicPage("landing");
    };

    return (
      <div className="auth-page nf-auth-page">
        <div className="auth-card nf-auth">
          <button
            type="button"
            className="auth-back-home"
            onClick={() => {
              authReturnFilmRef.current = null;
              setAuthError("");
              setPublicPage("landing");
              setPage("home");

              window.history.replaceState(
                {
                  nigfilm: true,
                  page: "home",
                  filmId: null,
                },
                "",
                window.location.href
              );
            }}
          >
            {NfIcon.back}<span>{language === "HAUSA" ? "Koma" : "Back"}</span>
          </button>

          <div className="auth-logo">
            NIG<span>FILM</span>
          </div>

          <p className="auth-subtitle">
            Fina-finai a hannunka.
          </p>

          <div className="auth-switch nf-seg" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={authMode !== "register"}
              className={authMode !== "register" ? "active" : ""}
              onClick={() => {
                setAuthMode("login");
                setAuthError("");
              }}
            >
              {language === "HAUSA" ? "Shiga" : "Log in"}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={authMode === "register"}
              className={authMode === "register" ? "active" : ""}
              onClick={() => {
                setAuthMode("register");
                setAuthError("");
              }}
            >
              {language === "HAUSA" ? "Yi rajista" : "Sign up"}
            </button>
          </div>

          {authMode === "forgot" ? (
  <form
    className="auth-form"
    onSubmit={
      forgotStep === "request"
        ? handleForgotRequest
        : forgotStep === "reset"
          ? handleForgotReset
          : (event) => event.preventDefault()
    }
  >
    <h2>
      {forgotStep === "done"
        ? "Password Changed"
        : "Forgot Password"}
    </h2>

    <p>
      {forgotStep === "request"
        ? "Saka phone number ɗinka domin aika reset request."
        : forgotStep === "reset"
          ? "Saka reset code mai lambobi 6 da sabon password."
          : "Password ɗinka ya canza cikin nasara."}
    </p>

    {forgotStep !== "done" && (
      <label>
        Phone Number

        <input
          type="tel"
          value={forgotPhone}
          placeholder="08012345678"
          onChange={(event) =>
            setForgotPhone(event.target.value)
          }
          required
        />
      </label>
    )}

    {forgotStep === "reset" && (
      <>
        <label>
          Reset Code

          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={resetCode}
            placeholder="123456"
            onChange={(event) =>
              setResetCode(
                event.target.value
                  .replace(/\D/g, "")
                  .slice(0, 6)
              )
            }
            required
          />
        </label>

        <label>
          New Password

          <input
            type={
              showResetPassword
                ? "text"
                : "password"
            }
            value={newPassword}
            placeholder="Aƙalla haruffa 6"
            minLength={6}
            onChange={(event) =>
              setNewPassword(
                event.target.value
              )
            }
            required
          />

          <button
            type="button"
            className="password-toggle"
            onClick={() =>
              setShowResetPassword(
                (current) => !current
              )
            }
          >
{showResetPassword ? NfIcon.eyeOff : NfIcon.eye}
          </button>
        </label>

        <label>
          Confirm Password

          <input
            type={
              showResetPassword
                ? "text"
                : "password"
            }
            value={confirmPassword}
            placeholder="Sake saka sabon password"
            minLength={6}
            onChange={(event) =>
              setConfirmPassword(
                event.target.value
              )
            }
            required
          />
        </label>
      </>
    )}

    {forgotError && (
      <div className="auth-error">
        {forgotError}
      </div>
    )}

    {forgotSuccess && (
      <div className="auth-success">
        {forgotSuccess}
      </div>
    )}

    {forgotStep === "request" && (
      <button
        type="submit"
        className="auth-submit"
        disabled={forgotLoading}
      >
        {forgotLoading
          ? "Ana aikawa..."
          : "Request Reset Code"}
      </button>
    )}

    {forgotStep === "reset" && (
      <button
        type="submit"
        className="auth-submit"
        disabled={forgotLoading}
      >
        {forgotLoading
          ? "Ana canzawa..."
          : "Reset Password"}
      </button>
    )}

    {forgotStep === "done" && (
      <button
        type="button"
        className="auth-submit"
        onClick={() => {
          setAuthMode("login");
          setForgotStep("request");
          setForgotError("");
          setForgotSuccess("");
          setForgotPhone("");
        }}
      >
        Back to Login
      </button>
    )}

    <p className="auth-bottom-text">
      <button
        type="button"
        onClick={() => {
          setAuthMode("login");
          setForgotStep("request");
          setForgotError("");
          setForgotSuccess("");
        }}
      >
        ← Back to Login
      </button>
    </p>
  </form>
) : authMode === "register" ? (
            <form
              className="auth-form"
              onSubmit={handleRegister}
            >
              <h2>{language === "HAUSA" ? "Buɗe account" : "Sign up"}</h2>

              <p>
                {language === "HAUSA"
                  ? "Ƙirƙiri account domin kallon fina-finai da samun cikakken damar NIGFILM."
                  : "Create an account to watch films and unlock all of NIGFILM."}
              </p>

              <label>
                {language === "HAUSA" ? "Cikakken suna" : "Full name"}

                <input
                  type="text"
                  value={fullName}
                  placeholder="Full name"
                  onChange={(event) =>
                    setFullName(
                      event.target.value
                    )
                  }
                  required
                />
              </label>

              <label>
                {language === "HAUSA" ? "Lambar waya" : "Phone number"}

                <input
                  type="tel"
                  value={phone}
                  placeholder="08012345678"
                  onChange={(event) =>
                    setPhone(
                      event.target.value
                    )
                  }
                  required
                />
              </label>

              <label>
                Password

                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  placeholder="Aƙalla haruffa 6"
                  onChange={(event) =>
                    setPassword(
                      event.target.value
                    )
                  }
                  minLength={6}
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowPassword((current) => !current)
                  }
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                >
                  {showPassword ? NfIcon.eyeOff : NfIcon.eye}
                </button>
              </label>

              {authError && (
                <div className="auth-error">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="auth-submit"
                disabled={authLoading}
              >
                {authLoading
                  ? "Ana ƙirƙira..."
                  : language === "HAUSA" ? "Buɗe account" : "Create account"}
              </button>

              <button type="button" className="nf-guest-link" onClick={continueAsGuest}>
                {language === "HAUSA" ? "Ci gaba ba tare da shiga ba" : "Continue as guest"}
              </button>
            </form>
          ) : (
            <form
              className="auth-form"
              onSubmit={handleLogin}
            >
              <h2>{language === "HAUSA" ? "Shiga" : "Log in"}</h2>

              <p>
                {language === "HAUSA"
                  ? "Barka da dawowa. Shiga da lambar wayarka."
                  : "Welcome back. Use your phone number to sign in."}
              </p>

              <label>
                {language === "HAUSA" ? "Lambar waya" : "Phone number"}

                <input
                  type="tel"
                  value={phone}
                  placeholder="08012345678"
                  onChange={(event) =>
                    setPhone(
                      event.target.value
                    )
                  }
                  required
                />
              </label>

              <label>
                Password

                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  placeholder="Password"
                  onChange={(event) =>
                    setPassword(
                      event.target.value
                    )
                  }
                  required
                />

                <button
                  type="button"
                  className="password-toggle"
                  onClick={() =>
                    setShowPassword((current) => !current)
                  }
                  aria-label={
                    showPassword
                      ? "Hide password"
                      : "Show password"
                  }
                >
                  {showPassword ? NfIcon.eyeOff : NfIcon.eye}
                </button>
              </label>

              <div className="nf-forgot-row">
                <button type="button" className="forgot-password-link" onClick={() => { setForgotPhone(phone); setForgotStep("request"); setForgotError(""); setForgotSuccess(""); setAuthMode("forgot"); }}>
                  {language === "HAUSA" ? "Ka manta password?" : "Forgot password?"}
                </button>
              </div>

              {authError && (
                <div className="auth-error">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                className="auth-submit"
                disabled={authLoading}
              >
                {NfIcon.login}
                <span>
                  {authLoading
                    ? "Ana shiga..."
                    : language === "HAUSA" ? "Shiga" : "Log in"}
                </span>
              </button>

              <button type="button" className="nf-guest-link" onClick={continueAsGuest}>
                {language === "HAUSA" ? "Ci gaba ba tare da shiga ba" : "Continue as guest"}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }
// ===================================================
  // COMMON HEADER
  // ===================================================

  function goSeries() {
    if (page !== "home") {
      navigateTo("home");
    }

    setTimeout(() => openFullCategory("Series"), page === "home" ? 0 : 120);
  }

  function goCategory(category) {
    if (page !== "home") {
      navigateTo("home");
    }

    setTimeout(() => openFullCategory(category), page === "home" ? 0 : 120);
  }

  const appHeader = (
    <header className="header nf-topbar">
      <button
        type="button"
        className="nf-logo"
        onClick={goHome}
        aria-label="NIGFILM Home"
      >
        <img src="/nigfilm-logo.png" alt="" />
        <span>NIG<b>FILM</b></span>
      </button>

      <nav className="nf-topnav" aria-label="Main">
        <button type="button" className={page === "home" && activeCategory === "All" ? "active" : ""} onClick={() => goCategory("All")}>Home</button>
        <button type="button" className={page === "allMovies" ? "active" : ""} onClick={goAllMovies}>{language === "HAUSA" ? "Fina-finai" : "Movies"}</button>
        <button type="button" className={page === "home" && activeCategory === "Series" ? "active" : ""} onClick={goSeries}>Series</button>
        <button type="button" className={page === "home" && activeCategory === "Hausa" ? "active" : ""} onClick={() => goCategory("Hausa")}>Hausa</button>
        <button type="button" className={page === "home" && activeCategory === "India Fassara" ? "active" : ""} onClick={() => goCategory("India Fassara")}>India Fassara</button>
        <button type="button" className={page === "myMovies" ? "active" : ""} onClick={openMyMovies}>Library</button>
      </nav>

      <div className="header-actions">
        <button
          type="button"
          className="mini-control nf-icon-btn"
          title={t("search")}
          aria-label={t("search")}
          onClick={goSearch}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M20 20l-3.6-3.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
        </button>

        <button
          type="button"
          className="mini-control"
          title={t("language")}
          onClick={() =>
            setLanguage((current) =>
              current === "HAUSA" ? "ENGLISH" : "HAUSA"
            )
          }
        >
          {language === "HAUSA" ? "HA" : "EN"}
        </button>

        <button
          type="button"
          className="mini-control nf-theme-toggle"
          title={t("theme")}
          onClick={() =>
            setTheme((current) =>
              current === "BLACK_GOLD" ? "WHITE_GOLD" : "BLACK_GOLD"
            )
          }
        >
          {theme === "BLACK_GOLD" ? "☾" : "☀"}
        </button>

        <button
          type="button"
          className={`nf-vip-btn${hasPremium ? " active" : ""}`}
          onClick={openPremium}
        >
          👑 {hasPremium ? "VIP" : "VIP"}
        </button>

        {user ? (
          <button
            type="button"
            className="profile"
            title={t("profile")}
            aria-label={t("profile")}
            onClick={openProfile}
          >
            {nameInitials(user.fullName || "")}
          </button>
        ) : (
          <button
            type="button"
            className="nf-login-btn"
            onClick={() => requireAuth("login")}
          >
            {language === "HAUSA" ? "Shiga" : "Log in"}
          </button>
        )}
      </div>
    </header>
  );
  const header = <>{appHeader}<PushBanner push={push} language={language} /></>;


  // ===================================================
  // DETAILS PAGE
  // ===================================================

  if (
    page === "details" &&
    selectedFilm
  ) {
    const purchased =
      isPurchased(
        selectedFilm.id
      );

    const hasAdUnlock =
      Boolean(
        adUnlockStatus?.unlocked &&
        Number(
          adUnlockStatus?.filmId
        ) ===
          Number(
            selectedFilm.id
          )
      );

    const canWatchMovie =
      purchased ||
      (!selectedFilm.hiddenFromCatalog && (hasPremium || hasAdUnlock));

    const purchasedFilm =
      findPurchasedMovie(
        selectedFilm.id
      );

    const movie =
      purchasedFilm ||
      selectedFilm;

    const playerUrl =
      canWatchMovie
        ? bunnyPlayerUrl(movie)
        : "";

    const relatedMovies =
      films
        .filter((film) => {
          if (
            Number(film.id) ===
            Number(movie.id)
          ) {
            return false;
          }

          const currentCategory =
            String(
              movie.category || ""
            )
              .trim()
              .toLowerCase();

          const filmCategory =
            String(
              film.category || ""
            )
              .trim()
              .toLowerCase();

          return (
            currentCategory &&
            filmCategory ===
              currentCategory
          );
        })
        .slice(0, 8);

    return (
      <div className="app movie-details-page">
        {header}

        <main className="movie-details nf-watch">
          <FilmWatchStage
            key={movie.id}
            movie={movie}
            posterUrl={posterSrc(movie)}
            handlePosterError={handlePosterError}
            canWatch={canWatchMovie}
            trailerUrl={trailerPlayerUrl(movie)}
            language={language}
            priceLabel={filmPriceLabel(movie)}
            paymentLoading={paymentLoading}
            lockSignal={unlockSignal}
            onBack={goBack}
            onBuy={() => {
              if (!user) {
                authReturnFilmRef.current = movie;
                requireAuth("login");
                return;
              }
              buyMovie(movie);
            }}
            onVip={() => {
              if (!user) {
                authReturnFilmRef.current = movie;
                requireAuth("login");
                return;
              }
              openPremium();
            }}
            badge={
              purchased
                ? { tone: "owned", label: language === "HAUSA" ? "NAKA NE" : "OWNED" }
                : hasPremium
                  ? { tone: "vip", label: "VIP" }
                  : hasAdUnlock
                    ? { tone: "ads", label: language === "HAUSA" ? "AN BUƊE" : "UNLOCKED" }
                    : null
            }
            renderPlayer={() =>
              playerUrl ? (
                <BunnyMoviePlayer
                  src={withAutoplay(playerUrl)}
                  title={movie.title}
                  filmId={movie.id}
                  userId={user?.id}
                  language={language}
                  onProgressChange={handleWatchProgressChange}
                />
              ) : (
                <div className="movie-security-note">
                  ⏳ {language === "HAUSA"
                    ? "Video ɗin wannan film bai shirya ba tukuna."
                    : "This film's video isn't ready yet."}
                </div>
              )
            }
          />

          <section className="nf-film-info">
            <img
              className="nf-film-thumb"
              src={posterSrc(movie)}
              alt={movie.title}
              onError={handlePosterError}
            />
            <div className="nf-film-text">
              <div className="nf-film-kicker">
                {[movie.studio?.name, movie.category].filter(Boolean).join(" · ") || "NIGFILM"}
              </div>
              <h1 className="nf-film-title">{movie.title}</h1>
              {(movie.originalTitle || movie.original_title) && (
                <div className="nf-film-sub">
                  {language === "HAUSA" ? "Sunan asali" : "Original title"}: {movie.originalTitle || movie.original_title}
                </div>
              )}
              <div className="nf-film-sub">
                {[
                  movie.duration || movie.durationText || movie.runtime || "",
                  "HD",
                ].filter(Boolean).join(" · ")}
              </div>
              <div className="nf-film-chips">
                {filmPriceLabel(movie) && <span className="nf-badge nf-badge-price">{filmPriceLabel(movie)}</span>}
                {isNewFilm(movie) && <span className="nf-badge nf-badge-new">New</span>}
                {movie.category && <span className="nf-badge nf-badge-outline">{movie.category}</span>}
              </div>
            </div>
          </section>

          <FilmActionTiles
            key={`tiles-${movie.id}`}
            movie={movie}
            language={language}
            canDownload={Boolean(canWatchMovie && (purchased || hasPremium))}
            onDownload={() => downloadMovie(movie)}
            onLocked={() => {
              setUnlockSignal((value) => value + 1);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />

          <dl className="nf-meta-list">
            {(movie.studio?.name || movie.category) && (
              <>
                <dt>{language === "HAUSA" ? "Fassara" : "Dubbed by"}</dt>
                <dd>
                  <button
                    type="button"
                    className="nf-meta-link"
                    onClick={() => {
                      if (movie.studio?.id) {
                        navigateTo("home");
                        setTimeout(() => openStudio(movie.studio), 120);
                      } else {
                        goCategory(movie.category);
                      }
                    }}
                  >
                    {movie.studio?.name || movie.category}
                  </button>
                </dd>
              </>
            )}
            {(movie.originalTitle || movie.original_title) && (
              <>
                <dt>{language === "HAUSA" ? "Asali" : "Original"}</dt>
                <dd>{movie.originalTitle || movie.original_title}</dd>
              </>
            )}
            {(movie.actors || movie.cast) && (
              <>
                <dt>{language === "HAUSA" ? "Jarumai" : "Actors"}</dt>
                <dd className="nf-meta-accent">
                  {Array.isArray(movie.actors || movie.cast)
                    ? (movie.actors || movie.cast).join(", ")
                    : movie.actors || movie.cast}
                </dd>
              </>
            )}
          </dl>

          {movie.description && (
            <p id="about" className="nf-film-desc">{movie.description}</p>
          )}

          {(videoError || paymentError || adUnlockError) && (
            <div className="auth-error">
              {videoError || paymentError || adUnlockError}
            </div>
          )}

          {adUnlockSuccess && (
            <div className="admin-upload-success">{adUnlockSuccess}</div>
          )}

          {!purchased && !hasPremium && (
            <section className="nf-unlock-card">
              <h3>{language === "HAUSA" ? "Hanyoyin buɗe film" : "Ways to unlock"}</h3>
              <p>
                {hasAdUnlock
                  ? language === "HAUSA"
                    ? "📺 An buɗe wannan film ta hanyar talla."
                    : "📺 This movie is unlocked through ads."
                  : language === "HAUSA"
                    ? "Saya film, yi amfani da VIP, ko kalli talla 5 domin buɗe shi na awa 24."
                    : "Buy the film, use VIP, or watch 5 ads to unlock it for 24 hours."}
              </p>

              <ManualPaymentButton
                apiUrl={API_URL}
                token={getSessionToken()}
                kind="FILM"
                filmId={movie.id}
                onAccess={() => { loadMyMovies(false); loadPremiumStatus(); }}
              />

              {!hasAdUnlock && (
                <button
                  type="button"
                  className="watch-option-card ads-option"
                  disabled={adWatchLoading || adUnlockLoading}
                  onClick={() => {
                    if (!user) {
                      authReturnFilmRef.current = movie;
                      requireAuth("login");
                      return;
                    }
                    watchRewardedAd(movie.id);
                  }}
                >
                  <span className="watch-option-icon">📺</span>
                  <span className="watch-option-copy">
                    <strong>
                      {adWatchLoading
                        ? language === "HAUSA" ? "Ana shirya talla..." : "Preparing Ad..."
                        : language === "HAUSA" ? "Kalli talla 5 ka buɗe" : "Watch 5 Ads & Unlock"}
                    </strong>
                    <small>
                      {`${adUnlockStatus?.watchedAds || 0}/${adUnlockStatus?.requiredAds || 5} · ${language === "HAUSA" ? "awa 24" : "24 hours"}`}
                    </small>
                  </span>
                  <span className="watch-option-arrow">›</span>
                </button>
              )}

              <button
                type="button"
                className="nf-text-link"
                onClick={() => setTutorialOpen(true)}
              >
                🎥 {language === "HAUSA" ? "Yadda ake saya / kunna VIP" : "How to buy / activate VIP"}
              </button>
            </section>
          )}

          {purchased && (
            <div className="nf-owned-note">
              ✓ {language === "HAUSA" ? "Wannan film yana cikin My Movies ɗinka." : "This movie is in your library."}
            </div>
          )}

          {relatedMovies.length > 0 && (
            <section className="nf-related">
              <div className="row-heading">
                <h3>{language === "HAUSA" ? "Makamantan Films" : "More Like This"}</h3>
                <span>{relatedMovies.length}</span>
              </div>
              <MovieRow
                films={relatedMovies}
                posterSrc={posterSrc}
                openFilm={openFilm}
                handlePosterError={handlePosterError}
              />
            </section>
          )}
        </main>

        {watchOptionsOpen && (
          <div
            className="watch-options-backdrop"
            role="presentation"
            onClick={() =>
              setWatchOptionsOpen(false)
            }
          >
            <section
              className="watch-options-modal watch-options-popover"
              style={{
                top:
                  watchOptionsPosition.top,
                left:
                  watchOptionsPosition.left,
              }}
              role="dialog"
              aria-modal="true"
              aria-label="Watch options"
              onClick={(event) =>
                event.stopPropagation()
              }
            >
              <div className="watch-options-handle" />

              <div className="watch-options-header">
                <div className="watch-options-brand-icon">
                  ▶
                </div>

                <div>
                  <h3>NIGFILM</h3>
                  <p>
                    {language === "HAUSA"
                      ? "Zaɓi yadda kake son kallon wannan film"
                      : "Choose how you want to watch this movie"}
                  </p>
                </div>

                <button
                  type="button"
                  className="watch-options-close"
                  onClick={() =>
                    setWatchOptionsOpen(false)
                  }
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              <div className="watch-options-list">
                {canWatchMovie ? (
                  <>
                    {playerUrl && (
                      <button
                        type="button"
                        className="watch-option-card premium-option"
                        onClick={() => {
                          setWatchOptionsOpen(false);
                          setTimeout(() => {
                            document
                              .querySelector(
                                ".bunny-player:not(.trailer-player)"
                              )
                              ?.scrollIntoView({
                                behavior: "smooth",
                                block: "center",
                              });
                          }, 80);
                        }}
                      >
                        <span className="watch-option-icon">▶</span>
                        <span className="watch-option-copy">
                          <strong>Watch Movie</strong>
                          <small>
                            {language === "HAUSA"
                              ? purchased
                                ? "Film ɗin yana cikin My Movies ɗinka."
                                : hasPremium
                                  ? "Premium ɗinka yana ba ka damar kallon film."
                                  : "Ka buɗe film ɗin ta hanyar kallon talla 5."
                              : purchased
                                ? "This movie is in your library."
                                : hasPremium
                                  ? "Your Premium gives you access to this movie."
                                  : "You unlocked this movie by watching 5 ads."}
                          </small>
                        </span>
                        <span className="watch-option-arrow">›</span>
                      </button>
                    )}

                    {(purchased ||
                      hasPremium) && (
                      <button
                        type="button"
                        className="watch-option-card buy-option"
                        onClick={() => {
                          setWatchOptionsOpen(false);
                          downloadMovie(movie);
                        }}
                      >
                        <span className="watch-option-icon">⬇</span>
                        <span className="watch-option-copy">
                          <strong>Download Movie</strong>
                          <small>
                            {language === "HAUSA"
                              ? "Sauke film ɗin zuwa na'urarka."
                              : "Download the movie to your device."}
                          </small>
                        </span>
                        <span className="watch-option-arrow">›</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="watch-option-card premium-option"
                      onClick={() => {
                        setWatchOptionsOpen(false);
                        openPremium();
                      }}
                    >
                      <span className="watch-option-icon">👑</span>
                      <span className="watch-option-copy">
                        <strong>
                          {hasPremium
                            ? "Premium Active"
                            : "Activate Premium"}
                        </strong>
                        <small>
                          {hasPremium
                            ? language === "HAUSA"
                              ? "Premium ɗinka yana aiki. Za ka iya duba plans ko ƙara lokaci."
                              : "Your Premium is active. View plans or extend it."
                            : language === "HAUSA"
                              ? "Zaɓi Weekly, Monthly ko Yearly Premium."
                              : "Choose Weekly, Monthly or Yearly Premium."}
                        </small>
                      </span>
                      <span className="watch-option-arrow">›</span>
                    </button>

                    <button
                      type="button"
                      className="watch-option-card buy-option"
                      disabled={paymentLoading}
                      onClick={() => {
                        setWatchOptionsOpen(false);
                        buyMovie(movie);
                      }}
                    >
                      <span className="watch-option-icon">💳</span>
                      <span className="watch-option-copy">
                        <strong>
                          {paymentLoading
                            ? "Opening payment..."
                            : `Buy This Movie — ₦${Number(
                                movie.price || 0
                              ).toLocaleString()}`}
                        </strong>
                        <small>
                          {language === "HAUSA"
                            ? "Biya sau ɗaya, film ya shiga My Movies."
                            : "Pay once and keep the movie in My Movies."}
                        </small>
                      </span>
                      <span className="watch-option-arrow">›</span>
                    </button>
                    <ManualPaymentButton
                      apiUrl={API_URL} token={getSessionToken()}
                      kind="FILM" filmId={movie.id}
                      onAccess={() => { loadMyMovies(false); loadPremiumStatus(); }}
                    />
                    <button
                      type="button"
                      className="watch-option-card ads-option"
                      disabled={
                        adWatchLoading ||
                        adUnlockLoading
                      }
                      onClick={() => {
                        watchRewardedAd(
                          movie.id
                        );
                      }}
                    >
                      <span className="watch-option-icon">
                        📺
                      </span>

                      <span className="watch-option-copy">
                        <strong>
                          {adWatchLoading
                            ? language === "HAUSA"
                              ? "Ana shirya talla..."
                              : "Preparing Ad..."
                            : "Watch 5 Ads & Unlock"}
                        </strong>

                        <small>
                          {language === "HAUSA"
                            ? `Kalli talla 5 ka buɗe wannan film na awa 24. ${adUnlockStatus?.watchedAds || 0}/${adUnlockStatus?.requiredAds || 5}`
                            : `Watch 5 ads to unlock this movie for 24 hours. ${adUnlockStatus?.watchedAds || 0}/${adUnlockStatus?.requiredAds || 5}`}
                        </small>
                      </span>

                      <span className="watch-option-arrow">
                        ›
                      </span>
                    </button>

                  </>
                )}

                <button
                  type="button"
                  className="watch-option-card tutorial-option"
                  onClick={() => {
                    setWatchOptionsOpen(false);
                    setTutorialOpen(true);
                  }}
                >
                  <span className="watch-option-icon">🎥</span>
                  <span className="watch-option-copy">
                    <strong>How to Buy / Activate Premium</strong>
                    <small>
                      {language === "HAUSA"
                        ? "Kalli tutorial na yadda ake siyan film ko kunna Premium."
                        : "Watch a guide on buying a movie or activating Premium."}
                    </small>
                  </span>
                  <span className="watch-option-arrow">›</span>
                </button>
              </div>
            </section>
          </div>
        )}

        {tutorialOpen && (
          <div
            className="watch-options-backdrop tutorial-backdrop"
            role="presentation"
            onClick={() =>
              setTutorialOpen(false)
            }
          >
            <section
              className="tutorial-modal"
              role="dialog"
              aria-modal="true"
              aria-label="NIGFILM tutorial"
              onClick={(event) =>
                event.stopPropagation()
              }
            >
              <div className="watch-options-handle" />

              <div className="watch-options-header">
                <div className="watch-options-brand-icon tutorial-brand-icon">
                  🎥
                </div>

                <div>
                  <h3>Video Tutorial</h3>
                  <p>
                    {language === "HAUSA"
                      ? "Yadda ake siyan film ko kunna Premium"
                      : "How to buy a movie or activate Premium"}
                  </p>
                </div>

                <button
                  type="button"
                  className="watch-options-close"
                  onClick={() =>
                    setTutorialOpen(false)
                  }
                  aria-label="Close"
                >
                  ×
                </button>
              </div>

              {TUTORIAL_VIDEO_URL ? (
                <div className="tutorial-video-frame">
                  <iframe
                    src={TUTORIAL_VIDEO_URL}
                    title="NIGFILM tutorial"
                    allow="autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : (
                <div className="tutorial-fallback">
                  <div className="tutorial-step">
                    <span>1</span>
                    <div>
                      <strong>Buy This Movie</strong>
                      <p>
                        Watch Options → Buy This Movie → Checkout → My Movies.
                      </p>
                    </div>
                  </div>

                  <div className="tutorial-step">
                    <span>2</span>
                    <div>
                      <strong>Activate Premium</strong>
                      <p>
                        Watch Options → Activate Premium → Choose Plan → Checkout.
                      </p>
                    </div>
                  </div>

                  <div className="movie-security-note">
                    🎥 Idan ka saka VITE_TUTORIAL_VIDEO_URL a Vercel, video tutorial zai bayyana a nan kai tsaye.
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        <BottomNav
          page={page}
          openSeries={goSeries}
          isLoggedIn={Boolean(user)}
          activeCategory={activeCategory}
          goHome={goHome}
          goSearch={goSearch}
          goAllMovies={goAllMovies}
          loadMyMovies={
            openMyMovies
          }
          openProfile={
            openProfile
          }
        />
      </div>
    );
  }

  // ===================================================
  // MY MOVIES PAGE
  // ===================================================

  if (
    page === "myMovies"
  ) {
    return (
      <div className="app">
        {header}

        <section className="section movies-section">
          <div className="section-heading">
            <div>
              <p className="small-title">
                YOUR LIBRARY
              </p>

              <h2>
                My Movies
              </h2>
            </div>

            <span className="movie-count">
              {myMovies.length} Movies
            </span>
          </div>

          {myMoviesLoading && (
            <div className="status">
              <div className="loader" />

              <p>
                Loading your movies...
              </p>
            </div>
          )}

          {!myMoviesLoading &&
            myMoviesError && (
              <div className="status error">
                <p>
                  {
                    myMoviesError
                  }
                </p>

                <button
                  type="button"
                  onClick={() =>
                    loadMyMovies(
                      false
                    )
                  }
                >
                  Try Again.
                </button>
              </div>
            )}

          {!myMoviesLoading &&
            !myMoviesError &&
            myMovies.length ===
              0 && (
              <div className="status">
                <p>
                  🎬 Ba ka sayi
                  film ba tukuna.
                </p>

                <button
                  type="button"
                  onClick={
                    goHome
                  }
                >
                  Browse Movies
                </button>
              </div>
            )}

          {!myMoviesLoading &&
            !myMoviesError &&
            myMovies.length >
              0 && (
              <MovieGrid
                films={
                  myMovies
                }
                posterSrc={
                  posterSrc
                }
                openFilm={
                  openFilm
                }
                purchased
                handlePosterError={handlePosterError}
              />
            )}
        </section>

        <BottomNav
          page={page}
          openSeries={goSeries}
          isLoggedIn={Boolean(user)}
          activeCategory={activeCategory}
          goHome={goHome}
          goSearch={goSearch}
          goAllMovies={goAllMovies}
          loadMyMovies={
            openMyMovies
          }
          openProfile={
            openProfile
          }
        />
      </div>
    );
  }
// ===================================================
// ALL MOVIES PAGE
// ===================================================

if (
  page === "allMovies"
) {
  return (
    <div className="app">
      {header}

      <section className="section movies-section">
        <div className="section-heading">
          <div>
            <p className="small-title">
              BROWSE EVERYTHING
            </p>

            <h2>
              All Movies
            </h2>
          </div>

          <span className="movie-count">
            {films.length} Movies
          </span>
        </div>

        {films.length === 0 ? (
          <div className="status">
            <p>
              🎬 Babu fina-finai a yanzu.
            </p>
          </div>
        ) : (
          <MovieGrid
            films={films}
            posterSrc={posterSrc}
            openFilm={openFilm}
            purchased={false}
            handlePosterError={handlePosterError}
          />
        )}
      </section>

      <BottomNav
        page={page}
        openSeries={goSeries}
        isLoggedIn={Boolean(user)}
        activeCategory={activeCategory}
        goHome={goHome}
        goSearch={goSearch}
        goAllMovies={goAllMovies}
        loadMyMovies={openMyMovies}
        openProfile={openProfile}
      />
    </div>
  );
}
  if (page === "adminNotifications") {
    return <div className="app">{header}<main className="transactions-page">
      <button type="button" onClick={openProfile}>{language === "HAUSA" ? "Komawa profile" : "Back to profile"}</button>
      {user?.role === "ADMIN"
        ? <AdminNotifications apiUrl={API_URL} token={getSessionToken()} adminUserId={user.id} />
        : <p>Admin access required.</p>}
    </main></div>;
  }
  if (page === "adminTransactions") {
    return <div className="app">{header}{user?.role === "ADMIN"
      ? <AdminTransactions apiUrl={API_URL} token={getSessionToken()} onBack={openProfile} />
      : <main>Admin access required.</main>}</div>;
  }
  if (page === "manualPaymentAdmin") {
    return <div className="app">{header}{user?.role === "ADMIN"
      ? <ManualPaymentAdmin apiUrl={API_URL} token={getSessionToken()} films={films} onBack={openProfile} />
      : <main><p>Admin access required.</p><button onClick={goHome}>Home</button></main>}</div>;
  }
  if (page === "manualPaymentHistory") {
    return <div className="app">{header}{user?.id
      ? <ManualPaymentHistory apiUrl={API_URL} token={getSessionToken()} onBack={openProfile}
          onAccess={() => { loadMyMovies(false); loadPremiumStatus(); }} />
      : <main><p>Ka shiga account ɗinka.</p><button onClick={goHome}>Home</button></main>}</div>;
  }
  // ===================================================
  // ADMIN SECURITY CHECK
  // ===================================================

  if (
    (
      page === "adminUpload" ||
      page === "adminManageFilms"
    ) &&
    user?.role !== "ADMIN"
  ) {
    return (
      <div className="app">
        {header}

        <main className="movie-details">
          <div className="movie-details-card">
            <div
              className="details-content"
              style={{
                gridColumn:
                  "1 / -1",
              }}
            >
              <h2>
                ⛔ Access Denied
              </h2>

              <p className="details-description">
                Ba ka da izinin shiga
                Admin Panel.
              </p>

              <button
                type="button"
                className="secondary-button"
                onClick={
                  goHome
                }
              >
                ← Home
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }
// ===================================================
// ADMIN PASSWORD RESET PAGE
// ===================================================

if (page === "adminPasswordResets") {
  const generatedResetCodes =
    Object.entries(adminResetCodes);

  return (
    <div className="app">
      {header}

      <main className="movie-details">
        <button
          type="button"
          className="back-button"
          onClick={openProfile}
        >
          ← Back to Profile
        </button>

        <div className="movie-details-card">
          <div
            className="details-content"
            style={{ gridColumn: "1 / -1" }}
          >
            <p className="small-title">
              NIGFILM ADMIN
            </p>

            <h2>
              🔐 Password Reset Requests
            </h2>

            <p className="details-description">
              Anan zaka ga users da suka nemi
              reset password. Ka approve request
              domin samar da 6-digit reset code.
            </p>

            <div
              style={{
                display: "flex",
                gap: "10px",
                flexWrap: "wrap",
                marginBottom: "20px",
              }}
            >
              <button
                type="button"
                className="secondary-button"
                onClick={
                  loadAdminPasswordResetRequests
                }
                disabled={adminResetLoading}
              >
                {adminResetLoading
                  ? "Ana loading..."
                  : "🔄 Refresh Requests"}
              </button>
            </div>

            {adminResetError && (
              <div className="auth-error">
                {adminResetError}
              </div>
            )}

            {generatedResetCodes.length > 0 && (
              <div
                style={{
                  marginBottom: "25px",
                }}
              >
                <h3>
                  ✅ Generated Reset Codes
                </h3>

                {generatedResetCodes.map(
                  ([requestId, info]) => (
                    <div
                      key={requestId}
                      style={{
                        padding: "18px",
                        border:
                          "1px solid var(--border)",
                        borderRadius: "16px",
                        marginBottom: "12px",
                      }}
                    >
                      <p>
                        <strong>User:</strong>{" "}
                        {info?.user?.fullName ||
                          info?.user?.phone ||
                          "User"}
                      </p>

                      {info?.user?.phone && (
                        <p>
                          <strong>
                            Phone:
                          </strong>{" "}
                          {info.user.phone}
                        </p>
                      )}

                      <p>
                        <strong>
                          Reset Code:
                        </strong>
                      </p>

                      <div
                        style={{
                          fontSize: "30px",
                          fontWeight: "800",
                          letterSpacing: "8px",
                          margin:
                            "8px 0 14px",
                        }}
                      >
                        {info.code}
                      </div>

                      {info?.expiresAt && (
                        <p>
                          Expires:{" "}
                          {new Date(
                            info.expiresAt
                          ).toLocaleString()}
                        </p>
                      )}

                      <button
                        type="button"
                        className="buy-now-button"
                        onClick={() => {
                          navigator.clipboard
                            ?.writeText(
                              String(
                                info.code
                              )
                            );
                        }}
                      >
                        📋 Copy Code
                      </button>
                    </div>
                  )
                )}
              </div>
            )}

            <h3>
              ⏳ Pending Requests
            </h3>

            {adminResetLoading ? (
              <p>
                Ana dauko requests...
              </p>
            ) : adminResetRequests.length ===
              0 ? (
              <div
                style={{
                  padding: "20px",
                  border:
                    "1px solid var(--border)",
                  borderRadius: "16px",
                  marginTop: "12px",
                }}
              >
                Babu pending password reset
                request a yanzu.
              </div>
            ) : (
              adminResetRequests.map(
                (request) => (
                  <div
                    key={request.id}
                    style={{
                      padding: "18px",
                      border:
                        "1px solid var(--border)",
                      borderRadius: "16px",
                      marginTop: "12px",
                    }}
                  >
                    <h3>
                      {request?.user
                        ?.fullName ||
                        `User #${
                          request.webUserId ||
                          ""
                        }`}
                    </h3>

                    <p>
                      📱{" "}
                      {request?.user
                        ?.phone ||
                        "Phone unavailable"}
                    </p>

                    {request?.createdAt && (
                      <p>
                        Requested:{" "}
                        {new Date(
                          request.createdAt
                        ).toLocaleString()}
                      </p>
                    )}

                    <button
                      type="button"
                      className="buy-now-button"
                      disabled={
                        Number(
                          adminResetApprovingId
                        ) ===
                        Number(request.id)
                      }
                      onClick={() =>
                        approveAdminPasswordReset(
                          request.id
                        )
                      }
                    >
                      {Number(
                        adminResetApprovingId
                      ) ===
                      Number(request.id)
                        ? "Ana approve..."
                        : "✅ Approve & Generate Code"}
                    </button>
                  </div>
                )
              )
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
  // ===================================================
  // ADMIN MANAGE FILMS PAGE
  // ===================================================

  if (page === "adminManageFilms") {
    const adminFilteredFilms = adminCatalogFilms.filter((film) => {
      const query = adminFilmSearch.trim().toLowerCase();

      if (!query) {
        return true;
      }

      return (
        String(film.title || "").toLowerCase().includes(query) ||
        String(film.category || "").toLowerCase().includes(query) ||
        String(film.description || "").toLowerCase().includes(query)
      );
    });

    return (
      <div className="app">
        {header}

        <main className="movie-details">
          <button
            type="button"
            className="back-button"
            onClick={openProfile}
          >
            ← Back to Profile
          </button>

          <div className="movie-details-card">
            <div
              className="details-content"
              style={{ gridColumn: "1 / -1" }}
            >
              <div
  style={{
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
    marginBottom: "20px",
  }}
>
  <button
    type="button"
    className="buy-now-button"
    onClick={() => {
      setAdminStudioOpen(
        !adminStudioOpen
      );

      setAdminStudioError("");
      setAdminStudioSuccess("");
    }}
  >
    🏢 Add Studio / Company
  </button>

  <button
    type="button"
    className="secondary-button"
    onClick={() => {
      setAdminCreateOpen(
        !adminCreateOpen
      );
    }}
  >
    ➕ Add New Film
  </button>
</div>

{adminStudioOpen && (
  <div
    style={{
      padding: "20px",
      border:
        "1px solid var(--border)",
      borderRadius: "16px",
      marginBottom: "25px",
    }}
  >
    <p className="small-title">
      NEW STUDIO
    </p>

    <h3>
      🏢 Add Studio / Company
    </h3>

    <div className="admin-upload-field">
      <label>
        Studio Name
      </label>

      <input
        type="text"
        value={adminStudioName}
        placeholder="Misali: Algaita Dub Studio"
        onChange={(event) =>
          setAdminStudioName(
            event.target.value
          )
        }
      />
    </div>
  {adminEditCategory
  .toLowerCase()
  .includes("india") && (
  <div className="admin-upload-field">

    <label>
      Studio / Company
    </label>

    <select
      value={adminEditStudioId}
      onChange={(event) =>
        setAdminEditStudioId(
          event.target.value
        )
      }
    >
      <option value="">
        -- Choose Studio --
      </option>

      {studios.map((studio) => (
        <option
          key={studio.id}
          value={studio.id}
        >
          {studio.name}
        </option>
      ))}
    </select>

    {studios.length === 0 && (
      <small>
        Babu Studio / Company tukuna.
      </small>
    )}

  </div>
)}
    <div className="admin-upload-field">
      <label>
        Description
      </label>

      <textarea
        rows={4}
        value={
          adminStudioDescription
        }
        placeholder="Takaitaccen bayani game da studio"
        onChange={(event) =>
          setAdminStudioDescription(
            event.target.value
          )
        }
      />
    </div>

    <div className="admin-upload-field">
      <label>
        Logo URL
      </label>

      <input
        type="text"
        value={
          adminStudioLogoUrl
        }
        placeholder="https://..."
        onChange={(event) =>
          setAdminStudioLogoUrl(
            event.target.value
          )
        }
      />
    </div>

    {adminStudioError && (
      <div className="auth-error">
        ❌ {adminStudioError}
      </div>
    )}

    {adminStudioSuccess && (
      <div className="admin-upload-success">
        {adminStudioSuccess}
      </div>
    )}

    <div className="details-actions">
      <button
        type="button"
        className="buy-now-button"
        disabled={
          adminStudioLoading
        }
        onClick={
          createStudio
        }
      >
        {adminStudioLoading
          ? "Creating..."
          : "🏢 Create Studio"}
      </button>

      <button
        type="button"
        className="secondary-button"
        disabled={
          adminStudioLoading
        }
        onClick={() =>
          setAdminStudioOpen(
            false
          )
        }
      >
        Cancel
      </button>
    </div>
  </div>
)}
{adminCreateOpen && (
  <div
    style={{
      padding: "20px",
      border: "1px solid var(--border)",
      borderRadius: "16px",
      marginBottom: "25px",
    }}
  >
    <p className="small-title">
      NEW MOVIE
    </p>

    <h3>➕ Add New Film</h3>

    <div className="admin-upload-field">
      <label>Movie Title</label>
      <input
        type="text"
        value={adminNewTitle}
        placeholder="Sunan film"
        onChange={(event) =>
          setAdminNewTitle(event.target.value)
        }
      />
    </div>

    <div className="admin-upload-field">
      <label>Description</label>
      <textarea
        rows={5}
        value={adminNewDescription}
        placeholder="Bayanin film"
        onChange={(event) =>
          setAdminNewDescription(event.target.value)
        }
      />
    </div>

    <div className="admin-upload-field">
      <label>Category</label>

      <select
        value={adminNewCategory}
        onChange={(event) => {
          const value = event.target.value;

          setAdminNewCategory(value);

          if (
            !value
              .toLowerCase()
              .includes("india")
          ) {
            setAdminNewStudioId("");
          }
        }}
      >
        <option value="Hausa">
          Hausa
        </option>

        <option value="India Fassara">
          India Fassara
        </option>

        <option value="American">
          American
        </option>

        <option value="Series">
          Series
        </option>
      </select>
    </div>

    {adminNewCategory
      .toLowerCase()
      .includes("india") && (
      <div className="admin-upload-field">
        <label>
          Studio / Company
        </label>

        <select
          value={adminNewStudioId}
          onChange={(event) =>
            setAdminNewStudioId(
              event.target.value
            )
          }
        >
          <option value="">
            -- Choose Studio --
          </option>

          {studios.map((studio) => (
            <option
              key={studio.id}
              value={studio.id}
            >
              {studio.name}
            </option>
          ))}
        </select>
      </div>
    )}

    <div className="admin-upload-field">
      <label>Price (₦)</label>

      <input
        type="number"
        min="0"
        step="1"
        value={adminNewPrice}
        placeholder="300"
        onChange={(event) =>
          setAdminNewPrice(
            event.target.value
          )
        }
      />
    </div>

    <label
      style={{
        display: "flex",
        gap: "10px",
        alignItems: "center",
        margin: "18px 0",
      }}
    >
      <input
        type="checkbox"
        checked={adminNewFeatured}
        onChange={(event) =>
          setAdminNewFeatured(
            event.target.checked
          )
        }
      />

      ⭐ Featured Film
    </label>

    {adminCreateError && (
      <div className="auth-error">
        ❌ {adminCreateError}
      </div>
    )}

    {adminCreateSuccess && (
      <div className="admin-upload-success">
        {adminCreateSuccess}
      </div>
    )}

    <div className="details-actions">
      <button
        type="button"
        className="buy-now-button"
        disabled={adminCreateLoading}
        onClick={createAdminFilm}
      >
        {adminCreateLoading
          ? "Creating..."
          : "➕ Create Film"}
      </button>

      <button
        type="button"
        className="secondary-button"
        disabled={adminCreateLoading}
        onClick={() =>
          setAdminCreateOpen(false)
        }
      >
        Cancel
      </button>
    </div>
  </div>
)}
              <p className="small-title">NIGFILM ADMIN</p>
              <h2>🎬 Manage Films</h2>

              <p className="details-description">
                Gyara bayanan fina-finai. Idan ka ɓoye fim, wanda ya riga ya saya zai ci gaba da ganinsa a My Movies.
              </p>

              {adminManageError && <p className="auth-error" role="alert">{adminManageError}</p>}
              {adminManageSuccess && <p className="admin-upload-success" role="status">{adminManageSuccess}</p>}
              <button type="button" className="secondary-button" onClick={loadAdminCatalog} disabled={adminCatalogLoading}>
                Sake loda fina-finai
              </button>

              <div className="admin-upload-field">
                <label htmlFor="admin-film-search">🔎 Search Movies</label>
                <input
                  id="admin-film-search"
                  type="text"
                  value={adminFilmSearch}
                  placeholder="Search by title, category..."
                  onChange={(event) => setAdminFilmSearch(event.target.value)}
                />
              </div>

              <div
                style={{
                  display: "grid",
                  gap: "12px",
                  marginTop: "20px",
                }}
              >
          {adminFilteredFilms.map((film) => (
  <div
    key={film.id}
    style={{
      display: "grid",
      gap: "12px",
    }}
  >
    <div className="admin-selected-film">
      <img
        src={posterSrc(film)}
        alt={film.title}
        onError={handlePosterError}
      />

      <div
        style={{
          flex: 1,
          minWidth: 0,
        }}
      >
        <h3>{film.title}</h3>

        <p>
          {film.category || "Movie"} · ₦
          {Number(
            film.price || 0
          ).toLocaleString()}
        </p>

        <p>
          {film.featured
            ? "⭐ Featured"
            : "Not Featured"}
        </p>

        {film.studio?.name && (
          <p>
            🏢 {film.studio.name}
          </p>
        )}
      </div>

      <div className="details-actions">
        <span>{film.hiddenFromCatalog ? "A ɓoye" : "A bayyane"}</span>
        <button type="button" className="secondary-button" disabled={visibilitySaving}
          onClick={() => changeCatalogVisibility(film, "film")}>
          {film.hiddenFromCatalog ? "Nuna fim" : "Ɓoye fim"}
        </button>
        {(film.trailerEnabled || film.trailerBunnyVideoId) && (
          <button type="button" className="secondary-button" disabled={visibilitySaving}
            onClick={() => changeCatalogVisibility(film, "trailer")}>
            {film.trailerEnabled ? "Ɓoye trailer" : "Nuna trailer"}
          </button>
        )}
      </div>

      <button
        type="button"
        className="secondary-button"
        onClick={() => {
          if (
            Number(
              adminEditingFilm?.id
            ) === Number(film.id)
          ) {
            closeAdminFilmEditor();
          } else {
            openAdminFilmEditor(
              film
            );
          }
        }}
      >
        {Number(
          adminEditingFilm?.id
        ) === Number(film.id)
          ? "✖ Close"
          : "✏️ Edit"}
      </button>
    </div>

    {Number(
      adminEditingFilm?.id
    ) === Number(film.id) && (
      <div
        style={{
          padding: "20px",
          border:
            "1px solid var(--border)",
          borderRadius: "16px",
          marginBottom: "10px",
        }}
      >
        <p className="small-title">
          EDIT MOVIE
        </p>

        <h2
          style={{
            fontSize: "24px",
          }}
        >
          ✏️ {film.title}
        </h2>

        <div className="admin-upload-field">
          <label>
            Movie Title
          </label>

          <input
            type="text"
            value={adminEditTitle}
            onChange={(event) =>
              setAdminEditTitle(
                event.target.value
              )
            }
          />
        </div>

        <div className="admin-upload-field">
          <label>
            Description
          </label>

          <textarea
            rows={5}
            value={
              adminEditDescription
            }
            onChange={(event) =>
              setAdminEditDescription(
                event.target.value
              )
            }
          />
        </div>

        <div className="admin-upload-field">
          <label>
            Category
          </label>

          <input
            type="text"
            value={adminEditCategory}
            onChange={(event) =>
              setAdminEditCategory(
                event.target.value
              )
            }
          />
        </div>

        <div className="admin-upload-field">
          <label>
            Price (₦)
          </label>

          <input
            type="number"
            min="0"
            step="1"
            value={adminEditPrice}
            onChange={(event) =>
              setAdminEditPrice(
                event.target.value
              )
            }
          />
        </div>

        <label
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            margin: "18px 0",
          }}
        >
          <input
            type="checkbox"
            checked={
              adminEditFeatured
            }
            onChange={(event) =>
              setAdminEditFeatured(
                event.target.checked
              )
            }
          />

          ⭐ Show in Featured Movies
        </label>

        <div className="details-actions">
          <button
            type="button"
            className="buy-now-button"
            disabled={
              adminSavingFilm
            }
            onClick={
              saveAdminFilmChanges
            }
          >
            {adminSavingFilm
              ? "💾 Saving..."
              : "💾 Save Changes"}
          </button>

          <button
            type="button"
            className="secondary-button"
            disabled={
              adminSavingFilm
            }
            onClick={
              closeAdminFilmEditor
            }
          >
            Cancel
          </button>
        </div>
      </div>
    )}
  </div>
))}

              </div>

              {adminCatalogLoading && <p role="status">Ana loda fina-finai…</p>}
              {!adminCatalogLoading && adminFilteredFilms.length === 0 && (
                <div className="status">
                  <p>
                    Ba a samu film ba.
                  </p>
                </div>
              )}

            </div>
          </div>
        </main>
      </div>
    );
  }
  // ===================================================
  // ADMIN BUNNY UPLOAD PAGE
  // ===================================================

  if (
    page === "adminUpload"
  ) {
    const selectedAdminFilm =
      films.find(
        (film) =>
          Number(film.id) ===
          Number(adminFilmId)
      );

    return (
      <div className="app">
        {header}

        <main className="movie-details">
          <button
            type="button"
            className="back-button"
            onClick={
              openProfile
            }
          >
            ← Back to Profile
          </button>

          <div className="movie-details-card">
            <div
              className="details-content"
              style={{
                gridColumn:
                  "1 / -1",
              }}
            >
              <p className="small-title">
                NIGFILM ADMIN
              </p>

              <h2>
                🐰 Bunny Video Upload
              </h2>

              <p className="details-description">
                Zaɓi film daga database,
                sannan ka zaɓi video daga
                laptop domin upload kai
                tsaye zuwa Bunny Stream.
              </p>

              <div className="admin-upload-field">
                <label htmlFor="admin-film">
                  🎬 Select Movie
                </label>

                <select
                  id="admin-film"
                  value={
                    adminFilmId
                  }
                  disabled={
                    uploading
                  }
                  onChange={(
                    event
                  ) => {
                    const filmId =
                      event.target
                        .value;

                    setAdminFilmId(
                      filmId
                    );

                    setUploadError(
                      ""
                    );

                    setUploadSuccess(
                      ""
                    );

                    setUploadProgress(
                      0
                    );

                    setBunnyStatus(
                      null
                    );

                    setBunnyStatusError(
                      ""
                    );

                    setTrailerVideoFile(
                      null
                    );
                    setTrailerUploadProgress(
                      0
                    );
                    setTrailerUploadError(
                      ""
                    );
                    setTrailerUploadSuccess(
                      ""
                    );
                    setTrailerStatus(
                      null
                    );
                    setTrailerStatusError(
                      ""
                    );

                    if (filmId) {
                      loadBunnyStatus(
                        filmId
                      );
                      loadTrailerStatus(
                        filmId
                      );
                    }
                  }}
                >
                  <option value="">
                    -- Choose Movie --
                  </option>

                  {films.map(
                    (film) => (
                      <option
                        key={
                          film.id
                        }
                        value={
                          film.id
                        }
                      >
                        #
                        {
                          film.id
                        }{" "}
                        —{" "}
                        {
                          film.title
                        }
                      </option>
                    )
                  )}
                </select>
              </div>

              {selectedAdminFilm && (
                <div className="admin-selected-film">
                  <img
                    src={posterSrc(
                      selectedAdminFilm
                    )}
                    alt={
                      selectedAdminFilm.title
                    }
                  />

                  <div>
                    <small>
                      SELECTED MOVIE
                    </small>

                    <h3>
                      {
                        selectedAdminFilm.title
                      }
                    </h3>

                    <p>
                      Film ID:{" "}
                      {
                        selectedAdminFilm.id
                      }
                    </p>

                    <p>
                      Category:{" "}
                      {selectedAdminFilm.category ||
                        "Movie"}
                    </p>

                    <p>
                      Price: ₦
                      {Number(
                        selectedAdminFilm.price ||
                          0
                      ).toLocaleString()}
                    </p>

                    <div className="admin-bunny-status">
                      {!bunnyStatus &&
                        !bunnyStatusLoading && (
                          <p>
                            Bunny:{" "}
                            {selectedAdminFilm.bunnyVideoId
                              ? "✅ Connected"
                              : "⏳ Not connected"}
                          </p>
                        )}

                      {bunnyStatusLoading && (
                        <p>
                          🔄 Ana duba Bunny status...
                        </p>
                      )}

                      {bunnyStatus && (
                        <>
                          <p>
                            Bunny:{" "}
                            {bunnyStatus.connected
                              ? "✅ Connected"
                              : "⏳ Not connected"}
                          </p>

                          <p>
                            Status:{" "}
                            <strong>
                              {bunnyStatus.ready
                                ? "✅ Ready"
                                : bunnyStatus.failed
                                  ? "❌ Failed"
                                  : bunnyStatus.label ||
                                    "Unknown"}
                            </strong>
                          </p>

                          {bunnyStatus.connected && (
                            <p>
                              Progress:{" "}
                              {Number(
                                bunnyStatus.progress ||
                                  0
                              ).toFixed(
                                0
                              )}
                              %
                            </p>
                          )}

                          {bunnyStatus
                            .resolutions
                            ?.length >
                            0 && (
                            <p>
                              Resolutions:{" "}
                              {bunnyStatus.resolutions.join(
                                ", "
                              )}
                            </p>
                          )}
                        </>
                      )}

                      {bunnyStatusError && (
                        <p className="admin-status-error">
                          ❌{" "}
                          {
                            bunnyStatusError
                          }
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {selectedAdminFilm && (
                <div className="details-actions">
                  <button
                    type="button"
                    className="secondary-button"
                    disabled={
                      bunnyStatusLoading ||
                      uploading
                    }
                    onClick={() =>
                      loadBunnyStatus(
                        selectedAdminFilm.id
                      )
                    }
                  >
                    {bunnyStatusLoading
                      ? "🔄 Checking..."
                      : "🔄 Refresh Status"}
                  </button>
                </div>
              )}

              <div className="admin-upload-field">
                <label htmlFor="admin-video">
                  📁 Select Video
                </label>

                <input
                  id="admin-video"
                  type="file"
                  accept="video/*,.mp4,.mkv,.mov,.avi"
                  disabled={
                    uploading
                  }
                  onChange={(
                    event
                  ) => {
                    const file =
                      event.target
                        .files?.[0] ||
                      null;

                    setAdminVideoFile(
                      file
                    );

                    setUploadProgress(
                      0
                    );

                    setUploadError(
                      ""
                    );

                    setUploadSuccess(
                      ""
                    );
                  }}
                />
              </div>

              {adminVideoFile && (
                <div className="admin-file-info">
                  <strong>
                    📄{" "}
                    {
                      adminVideoFile.name
                    }
                  </strong>

                  <span>
                    {formatFileSize(
                      adminVideoFile.size
                    )}
                  </span>
                </div>
              )}

              {(uploading ||
                uploadProgress >
                  0) && (
                <div className="admin-progress">
                  <div className="admin-progress-top">
                    <span>
                      {uploading
                        ? "⬆️ Uploading to Bunny..."
                        : "Upload"}
                    </span>

                    <strong>
                      {uploadProgress.toFixed(
                        1
                      )}
                      %
                    </strong>
                  </div>

                  <div className="admin-progress-track">
                    <div
                      className="admin-progress-bar"
                      style={{
                        width: `${Math.min(
                          100,
                          uploadProgress
                        )}%`,
                      }}
                    />
                  </div>

                  {uploading && (
                    <small>
                      Kada ka rufe
                      wannan page har
                      upload ya gama.
                    </small>
                  )}
                </div>
              )}

              {uploadError && (
                <div className="auth-error">
                  ❌{" "}
                  {uploadError}
                </div>
              )}

              {uploadSuccess && (
                <div className="admin-upload-success">
                  {uploadSuccess}
                </div>
              )}

              <div className="details-actions">
                {!bunnyStatus
                  ?.connected ? (
                  <button
                    type="button"
                    className="buy-now-button"
                    disabled={
                      uploading ||
                      !adminFilmId ||
                      !adminVideoFile
                    }
                    onClick={
                      uploadFilmToBunny
                    }
                  >
                    {uploading
                      ? `⬆️ Uploading ${uploadProgress.toFixed(
                          1
                        )}%`
                      : "⬆️ Upload to Bunny"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="buy-now-button"
                    disabled={
                      uploading ||
                      !adminFilmId ||
                      !adminVideoFile
                    }
                    onClick={() => {
                      const confirmed =
                        window.confirm(
                          `Kana tabbatar kana son maye gurbin video na "${selectedAdminFilm?.title}"?\n\nTsohon video zai maye gurbinsa da sabon file ɗin da ka zaɓa.`
                        );

                      if (
                        confirmed
                      ) {
                        replaceFilmOnBunny();
                      }
                    }}
                  >
                    {uploading
                      ? `♻️ Replacing ${uploadProgress.toFixed(
                          1
                        )}%`
                      : "♻️ Replace Video"}
                  </button>
                )}

                <button
                  type="button"
                  className="secondary-button"
                  disabled={
                    uploading
                  }
                  onClick={
                    openProfile
                  }
                >
                  ← Back
                </button>
              </div>

              <div
                style={{
                  marginTop: "34px",
                  paddingTop: "28px",
                  borderTop:
                    "1px solid var(--border)",
                }}
              >
                <p className="small-title">
                  MOVIE TRAILER
                </p>

                <h2
                  style={{
                    fontSize: "24px",
                    marginBottom: "8px",
                  }}
                >
                  🎞️ Trailer Manager
                </h2>

                <p className="details-description">
                  Upload ɗin trailer daban yake da full movie. Bayan ya gama,
                  trailer zai bayyana kai tsaye a sashen Tallan Fina-finai.
                </p>

                {selectedAdminFilm && (
                  <div className="admin-selected-film">
                    <div style={{ width: "100%" }}>
                      <small>TRAILER STATUS</small>

                      {trailerStatusLoading && (
                        <p>
                          🔄 Ana duba trailer status...
                        </p>
                      )}

                      {!trailerStatusLoading &&
                        trailerStatus && (
                          <>
                            <p>
                              Trailer: {" "}
                              {trailerStatus.connected
                                ? "✅ Connected"
                                : "⏳ No Trailer"}
                            </p>

                            {trailerStatus.connected && (
                              <>
                                <p>
                                  Status: {" "}
                                  <strong>
                                    {trailerStatus.ready
                                      ? "✅ Ready"
                                      : trailerStatus.failed
                                        ? "❌ Failed"
                                        : trailerStatus.label ||
                                          "Unknown"}
                                  </strong>
                                </p>

                                <p>
                                  Visible on App: {" "}
                                  {trailerStatus.enabled
                                    ? "✅ Enabled"
                                    : "🚫 Disabled"}
                                </p>

                                <p>
                                  Processing: {" "}
                                  {Number(
                                    trailerStatus.progress || 0
                                  ).toFixed(0)}%
                                </p>

                                {trailerStatus.resolutions
                                  ?.length > 0 && (
                                  <p>
                                    Resolutions: {" "}
                                    {trailerStatus.resolutions.join(
                                      ", "
                                    )}
                                  </p>
                                )}
                              </>
                            )}
                          </>
                        )}

                      {trailerStatusError && (
                        <p className="admin-status-error">
                          ❌ {trailerStatusError}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {selectedAdminFilm && (
                  <div className="details-actions">
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={
                        trailerStatusLoading ||
                        trailerUploading
                      }
                      onClick={() =>
                        loadTrailerStatus(
                          selectedAdminFilm.id
                        )
                      }
                    >
                      {trailerStatusLoading
                        ? "🔄 Checking..."
                        : "🔄 Refresh Trailer Status"}
                    </button>

                    {trailerStatus?.connected && (
                      <button
                        type="button"
                        className="secondary-button"
                        disabled={trailerUploading}
                        onClick={toggleTrailerEnabled}
                      >
                        {trailerStatus.enabled
                          ? "🚫 Disable Trailer"
                          : "✅ Enable Trailer"}
                      </button>
                    )}
                  </div>
                )}

                <div className="admin-upload-field">
                  <label htmlFor="admin-trailer-video">
                    🎞️ Select Trailer Video
                  </label>

                  <input
                    id="admin-trailer-video"
                    type="file"
                    accept="video/*,.mp4,.mkv,.mov,.avi"
                    disabled={
                      trailerUploading ||
                      !adminFilmId
                    }
                    onChange={(event) => {
                      const file =
                        event.target.files?.[0] ||
                        null;

                      setTrailerVideoFile(file);
                      setTrailerUploadProgress(0);
                      setTrailerUploadError("");
                      setTrailerUploadSuccess("");
                    }}
                  />
                </div>

                {trailerVideoFile && (
                  <div className="admin-file-info">
                    <strong>
                      🎞️ {trailerVideoFile.name}
                    </strong>

                    <span>
                      {formatFileSize(
                        trailerVideoFile.size
                      )}
                    </span>
                  </div>
                )}

                {(trailerUploading ||
                  trailerUploadProgress > 0) && (
                  <div className="admin-progress">
                    <div className="admin-progress-top">
                      <span>
                        {trailerUploading
                          ? "🎞️ Uploading Trailer..."
                          : "Trailer Upload"}
                      </span>

                      <strong>
                        {trailerUploadProgress.toFixed(
                          1
                        )}%
                      </strong>
                    </div>

                    <div className="admin-progress-track">
                      <div
                        className="admin-progress-bar"
                        style={{
                          width: `${Math.min(
                            100,
                            trailerUploadProgress
                          )}%`,
                        }}
                      />
                    </div>

                    {trailerUploading && (
                      <small>
                        Kada ka rufe wannan page har trailer upload ya gama.
                      </small>
                    )}
                  </div>
                )}

                {trailerUploadError && (
                  <div className="auth-error">
                    ❌ {trailerUploadError}
                  </div>
                )}

                {trailerUploadSuccess && (
                  <div className="admin-upload-success">
                    {trailerUploadSuccess}
                  </div>
                )}

                <div className="details-actions">
                  <button
                    type="button"
                    className="buy-now-button"
                    disabled={
                      trailerUploading ||
                      uploading ||
                      !adminFilmId ||
                      !trailerVideoFile
                    }
                    onClick={() => {
                      if (
                        selectedAdminFilm
                          ?.trailerBunnyVideoId
                      ) {
                        const confirmed =
                          window.confirm(
                            `Kana tabbatar kana son maye gurbin trailer na "${selectedAdminFilm.title}"?`
                          );

                        if (!confirmed) {
                          return;
                        }
                      }

                      uploadTrailerToBunny();
                    }}
                  >
                    {trailerUploading
                      ? `🎞️ Uploading ${trailerUploadProgress.toFixed(
                          1
                        )}%`
                      : selectedAdminFilm
                            ?.trailerBunnyVideoId
                        ? "♻️ Replace Trailer"
                        : "🎞️ Upload Trailer"}
                  </button>
                </div>
              </div>

              <div className="movie-security-note">
                🔒 Full movie da trailer duka za su tafi kai tsaye daga browser
                zuwa Bunny Stream. Bunny API Key ba zai shiga frontend ba.
              </div>
            </div>
          </div>
        </main>

        <BottomNav
          page={page}
          openSeries={goSeries}
          isLoggedIn={Boolean(user)}
          activeCategory={activeCategory}
          goHome={goHome}
          goSearch={goSearch}
          goAllMovies={goAllMovies}
          loadMyMovies={
            openMyMovies
          }
          openProfile={
            openProfile
          }
        />
      </div>
    );
  }

  // ===================================================
  // PREMIUM PAGE
  // ===================================================

  if (page === "premium") {
    return (
      <div className="app">
        {header}

        <main className="movie-details nf-premium-page">
          <button
            type="button"
            className="back-button"
            onClick={goBack}
          >
            ← Back
          </button>

          <div className="movie-details-card">
            <div
              className="details-content"
              style={{
                gridColumn: "1 / -1",
              }}
            >
              <p className="small-title">
                NIGFILM PREMIUM
              </p>

              <h2>
                👑 Premium Membership
              </h2>

              <p className="details-description">
                {language === "HAUSA"
                  ? "Zaɓi tsarin Premium da ya dace da kai. Bayan an tabbatar da biyan kuɗi, Premium zai kunna a account ɗinka."
                  : "Choose the Premium plan that works for you. Your membership activates after payment is confirmed."}
              </p>

              {hasPremium && (
                <div className="movie-security-note">
                  👑 Premium ɗinka yana aiki yanzu.
                  {premiumStatus?.subscription?.plan
                    ? ` Plan: ${premiumStatus.subscription.plan}.`
                    : ""}
                  {premiumStatus?.subscription?.expiresAt
                    ? ` Expires: ${new Date(
                        premiumStatus.subscription.expiresAt
                      ).toLocaleDateString()}.`
                    : ""}
                </div>
              )}

              {premiumSubscribeError && (
                <div className="auth-error">
                  {premiumSubscribeError}
                </div>
              )}

              {premiumPlansLoading ? (
                <div className="status">
                  <div className="loader" />
                  <p>Loading Premium plans…</p>
                </div>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: "16px",
                    marginTop: "20px",
                  }}
                >
                  {premiumPlans.map(
                    (plan, planIndex) => (
                      <article
                        key={plan.id}
                        className={`preference-card nf-premium-plan${planIndex === (premiumPlans.length >= 3 ? 1 : premiumPlans.length - 1) && premiumPlans.length > 1 ? " popular" : ""}`}
                        style={{
                          padding: "20px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "12px",
                          minHeight: "230px",
                        }}
                      >
                        {planIndex === (premiumPlans.length >= 3 ? 1 : premiumPlans.length - 1) && premiumPlans.length > 1 && (
                          <span className="nf-plan-flag">{language === "HAUSA" ? "Shahararre" : "Popular"}</span>
                        )}
                        <span
                          style={{
                            fontSize: "28px",
                          }}
                        >
                          👑
                        </span>

                        <h3
                          style={{
                            margin: 0,
                          }}
                        >
                          {plan.name || plan.id}
                        </h3>

                        <strong
                          style={{
                            fontSize: "28px",
                          }}
                        >
                          ₦
                          {Number(
                            plan.amount || 0
                          ).toLocaleString()}
                        </strong>

                        <span>
                          {Number(
                            plan.durationDays || 0
                          )}{" "}
                          days
                          {Number(plan.durationDays || 0) > 0 && Number(plan.amount || 0) > 0
                            ? ` · ₦${Math.round(Number(plan.amount) / Number(plan.durationDays)).toLocaleString()}/day`
                            : ""}
                        </span>

                        <button
                          type="button"
                          className="buy-now-button"
                          style={{
                            marginTop: "auto",
                          }}
                          disabled={
                            Boolean(
                              premiumSubscribeLoading
                            )
                          }
                          onClick={() =>
                            subscribePremium(
                              plan.id
                            )
                          }
                        >
                          {premiumSubscribeLoading ===
                          plan.id
                            ? "Opening payment..."
                            : hasPremium
                              ? "👑 Extend Premium"
                              : "👑 Go Premium"}
                        </button>
                        <ManualPaymentButton apiUrl={API_URL} token={getSessionToken()}
                          kind="PREMIUM" plan={plan.id}
                          onAccess={() => { loadMyMovies(false); loadPremiumStatus(); }} />
                      </article>
                    )
                  )}
                </div>
              )}

              {!premiumPlansLoading &&
                premiumPlans.length === 0 &&
                !premiumSubscribeError && (
                  <div className="status">
                    <p>
                      Babu Premium plan da aka samu.
                    </p>
                  </div>
                )}
            </div>
          </div>
        </main>

        <BottomNav
          page={page}
          openSeries={goSeries}
          isLoggedIn={Boolean(user)}
          activeCategory={activeCategory}
          goHome={goHome}
          goSearch={goSearch}
          goAllMovies={goAllMovies}
          loadMyMovies={openMyMovies}
          openProfile={openProfile}
        />
      </div>
    );
  }

  // ===================================================
  // PROFILE PAGE
  // ===================================================

  if (
    page === "profile"
  ) {
    return (
      <div className="app">
        {header}

        <main className="movie-details">
          <div className="movie-details-card">
            <div
              className="details-content"
              style={{
                gridColumn:
                  "1 / -1",
              }}
            >
              <p className="small-title">
                NIGFILM ACCOUNT
              </p>

              <h2>
                👤 Profile
              </h2>

              <div className="details-meta">
                <span>
                  👤{" "}
                  {user.fullName}
                </span>

                <span>
                  📱{" "}
                  {user.phone}
                </span>

                {user?.role ===
                  "ADMIN" && (
                  <span>
                    🛡️ Admin
                  </span>
                )}

                {premiumLoading ? (
                  <span>
                    👑 Checking Premium...
                  </span>
                ) : hasPremium ? (
                  <span>
                    👑 Premium Active
                  </span>
                ) : (
                  <span>
                    🎬 Standard Account
                  </span>
                )}
              </div>

              <p className="details-description">
                Duk fina-finan da
                ka saya suna cikin
                My Movies ɗinka.
              </p>

              {premiumError && (
                <div className="auth-error">
                  {premiumError}
                </div>
              )}

              {hasPremium &&
                premiumStatus?.subscription && (
                  <div className="movie-security-note">
                    👑 Premium ɗinka yana aiki.
                    {premiumStatus.subscription.plan
                      ? ` Plan: ${premiumStatus.subscription.plan}.`
                      : ""}
                    {premiumStatus.subscription.expiresAt
                      ? ` Expires: ${new Date(
                          premiumStatus.subscription.expiresAt
                        ).toLocaleDateString()}.`
                      : ""}
                  </div>
                )}

              <div className="preference-panel">
                <h3>⚙️ {t("accountSettings")}</h3>

                <div className="preference-grid">
                  <div className="preference-card">
                    <span>{t("language")}</span>
                    <div className="segmented-control">
                      <button
                        type="button"
                        className={language === "HAUSA" ? "active" : ""}
                        onClick={() => setLanguage("HAUSA")}
                      >
                        Hausa
                      </button>
                      <button
                        type="button"
                        className={language === "ENGLISH" ? "active" : ""}
                        onClick={() => setLanguage("ENGLISH")}
                      >
                        English
                      </button>
                    </div>
                  </div>

                  <div className="preference-card">
                    <span>{t("theme")}</span>
                    <div className="segmented-control">
                      <button
                        type="button"
                        className={theme === "BLACK_GOLD" ? "active" : ""}
                        onClick={() => setTheme("BLACK_GOLD")}
                      >
                        Black & Gold
                      </button>
                      <button
                        type="button"
                        className={theme === "WHITE_GOLD" ? "active" : ""}
                        onClick={() => setTheme("WHITE_GOLD")}
                      >
                        White & Gold
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="details-actions">
                <button
                  type="button"
                  className="buy-now-button"
                  onClick={openPremium}
                >
                  {hasPremium
                    ? "👑 Premium Plans"
                    : "👑 Go Premium"}
                </button>

                <button
                  type="button"
                  className="buy-now-button"
                  onClick={
                    openMyMovies
                  }
                >
                  🎬 My Movies
                </button>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={
                    goHome
                  }
                >
                  🏠 Home
                </button>

                {user?.role ===
                  "ADMIN" && (
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={
                      openAdminUpload
                    }
                  >
                    ⚙️ Admin Upload
                  </button>
                )}

             {user?.role === "ADMIN" && (
  <button
    type="button"
    className="secondary-button"
    onClick={openAdminManageFilms}
  >
    🎬 Manage Films
  </button>
)}

{user?.role === "ADMIN" && (
  <button
    type="button"
    className="secondary-button"
    onClick={openAdminPasswordResets}
  >
    🔐 Password Resets
  </button>
)}

<PushPreference push={push} language={language} />
{user?.role === "ADMIN" && <button type="button" className="secondary-button" onClick={() => navigateTo("adminNotifications")}>{language === "HAUSA" ? "Tura sanarwa" : "Send notifications"}</button>}
{user?.role === "ADMIN" && <button type="button" className="secondary-button" onClick={() => navigateTo("adminTransactions")}>Dukkan Transactions</button>}
<button type="button" className="secondary-button" onClick={() => navigateTo("manualPaymentHistory")}>
  🏦 Buƙatun transfer / access
</button>
{user?.role === "ADMIN" && (
  <button type="button" className="secondary-button" onClick={() => navigateTo("manualPaymentAdmin")}>
    🛡️ Transfer da buɗe access
  </button>
)}
<button
  type="button"
  className="secondary-button"
  onClick={logout}
>
  🚪 Logout
</button>
              </div>
            </div>
          </div>
        </main>

        <BottomNav
          page={page}
          openSeries={goSeries}
          isLoggedIn={Boolean(user)}
          activeCategory={activeCategory}
          goHome={goHome}
          goSearch={goSearch}
          goAllMovies={goAllMovies}
          loadMyMovies={
            openMyMovies
          }
          openProfile={
            openProfile
          }
        />
      </div>
    );
  }

  // ===================================================
  // HOME PAGE
  // ===================================================

  return (
    <div className="app">
      {header}

      <section className="search-section nf-search">
        <div className="search-box">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M20 20l-3.6-3.6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>

          <input
            type="text"
            placeholder={t("search")}
            value={search}
            onChange={(
              event
            ) =>
              setSearch(
                event.target
                  .value
              )
            }
          />
        </div>
      </section>

      {!search.trim() && activeCategory === "All" && !activeStudio && (
        filmsLoading ? (
          <section className="nf-hero nf-hero-skeleton" aria-hidden="true" />
        ) : (
          <HomeHero
            films={heroFilms}
            posterSrc={posterSrc}
            openFilm={openFilm}
            handlePosterError={handlePosterError}
            language={language}
          />
        )
      )}

      <section className="section nf-chips-section">
        <div className="categories">
          {[
            [
              "All",
              language === "HAUSA" ? "Duka" : "All",
            ],

            [
              "Hausa",
              "Hausa",
            ],

            [
              "India Fassara",
              "India Fassara",
            ],

            [
              "American",
              "American",
            ],

            [
              "Series",
              "Series",
            ],
          ].map(
            ([
              category,
              label,
            ]) => (
              <button
                key={
                  category
                }
                type="button"
                className={
                  activeCategory ===
                  category
                    ? "active"
                    : ""
                }
                onClick={() =>
                  setActiveCategory(
                    category
                  )
                }
              >
                {label}
              </button>
            )
          )}
        </div>
      </section>

      <section
        className="section movies-section"
        id="movies"
      >
        <div className="section-heading">
          <div>
            <p className="small-title">
              {t("discover")}
            </p>
            <h2>
  {activeStudio
    ? activeStudio.name
    : activeCategory === "All"
      ? t("latestMovies")
      : activeCategory}
</h2>
          </div>

          <span className="movie-count">
            {
              filteredFilms.length
            }{" "}
            Movies
          </span>
        </div>
  {activeStudio && (
  <div
    style={{
      marginBottom: "20px",
      padding: "16px",
      border: "1px solid var(--border)",
      borderRadius: "16px",
    }}
  >
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        flexWrap: "wrap",
      }}
    >
      {activeStudio.logoUrl && (
        <img
          src={activeStudio.logoUrl}
          alt={activeStudio.name}
          style={{
            width: "60px",
            height: "60px",
            objectFit: "cover",
            borderRadius: "14px",
          }}
        />
      )}

      <div>
        <p
          className="small-title"
          style={{
            marginBottom: "4px",
          }}
        >
          INDIA FASSARA
        </p>

        <strong>
          🏢 {activeStudio.name}
        </strong>

        {activeStudio.description && (
          <p
            style={{
              margin: "5px 0 0",
              opacity: 0.75,
            }}
          >
            {activeStudio.description}
          </p>
        )}
      </div>
    </div>

    <button
      type="button"
      className="secondary-button"
      style={{
        marginTop: "14px",
      }}
      onClick={() => {
        setActiveStudio(null);
        setActiveCategory(
          "India Fassara"
        );
      }}
    >
      ←{" "}
      {language === "HAUSA"
        ? "Duk Studios"
        : "All Studios"}
    </button>
  </div>
)}
        {filmsLoading && (
          <div className="status">
            <div className="loader" />

            <p>
              Loading movies…
        
            </p>
          </div>
        )}

        {!filmsLoading &&
          filmsError && (
            <div className="status error">
              <p>
                {filmsError}
              </p>

              <button
                type="button"
                onClick={
                  loadFilms
                }
              >
                Try Again.
              </button>
            </div>
          )}

        {!filmsLoading &&
          !filmsError &&
          filteredFilms.length ===
            0 && (
            <div className="status">
              <p>
                🎬 Babu film a
                wannan category.
              </p>
            </div>
          )}

        {!filmsLoading &&
          !filmsError &&
          filteredFilms.length > 0 &&
          search.trim() && (
            <MovieRow
            title={
  activeStudio
    ? activeStudio.name
    : activeCategory
}
              films={filteredFilms}
              posterSrc={posterSrc}
              openFilm={openFilm}
              handlePosterError={handlePosterError}
              label={
                activeCategory === "All"
                  ? t("latestMovies")
                  : activeCategory
              }
            />
          )}

        {!filmsLoading &&
          !filmsError &&
          filteredFilms.length > 0 &&
          !search.trim() &&
          activeCategory !== "All" && (
            <MovieRow
              title={activeCategory}
              films={filteredFilms}
              posterSrc={posterSrc}
              openFilm={openFilm}
              handlePosterError={handlePosterError}
              autoSlide
            />
          )}

        {!filmsLoading &&
          !filmsError &&
          !search.trim() &&
          activeCategory === "All" && (
            <div className="streaming-rows">
              {continueWatchingFilms.length > 0 && (
                <ContinueWatchingRow
                  title={
                    language === "HAUSA"
                      ? "Ci gaba da Kallo"
                      : "Continue Watching"
                  }
                  films={
                    continueWatchingFilms.slice(
                      0,
                      10
                    )
                  }
                  watchProgress={
                    watchProgress
                  }
                  posterSrc={posterSrc}
                  openFilm={openFilm}
                  handlePosterError={
                    handlePosterError
                  }
                  onRemoveOne={
                    removeFromContinueWatching
                  }
                  onClearAll={
                    clearContinueWatching
                  }
                  language={language}
                />
              )}

              {films.some((film) => film.featured) && (
                <MovieRow
                  title={t("featured")}
                  films={films.filter((film) => film.featured)}
                  posterSrc={posterSrc}
                  openFilm={openFilm}
                  handlePosterError={handlePosterError}
                  autoSlide
                />
              )}

              {films.some((film) => trailerPlayerUrl(film)) && (
                <TrailerRow
                  title={t("trailers")}
                  films={films.filter((film) => trailerPlayerUrl(film))}
                  posterSrc={posterSrc}
                  openFilm={openFilm}
                  handlePosterError={handlePosterError}
                  trailerPlayerUrl={trailerPlayerUrl}
                  trailerLabel={t("trailer")}
                />
              )}
              <MovieRow
                title={
                  language === "HAUSA"
                    ? "Sabbin 10 a NIGFILM"
                    : "Top 10 newest on NIGFILM"
                }
                films={newestFilms}
                posterSrc={posterSrc}
                openFilm={openFilm}
                handlePosterError={handlePosterError}
                ranked
                limit={10}
                icon="🔥"
              />

           <MovieRow
  icon="✨"
  title={
    language === "HAUSA"
      ? "Ka Sake Gano"
      : "Discover Again"
  }
  films={rotatingFilms}
  posterSrc={posterSrc}
  openFilm={openFilm}
  handlePosterError={handlePosterError}
  autoSlide
  limit={12}
/>

              <MovieRow
                title={t("latestMovies")}
                films={films}
                posterSrc={posterSrc}
                openFilm={openFilm}
                handlePosterError={handlePosterError}
                autoSlide
                limit={8}
                onSeeAll={() =>
                  openFullCategory("All")
                }
                seeAllLabel={
                  language === "HAUSA"
                    ? "Duba Duk"
                    : "See All"
                }
              />

              <MovieRow
                title={t("hausaMovies")}
                films={films.filter((film) =>
                  String(film.category || "").toLowerCase().includes("hausa")
                )}
                posterSrc={posterSrc}
                openFilm={openFilm}
                handlePosterError={handlePosterError}
                autoSlide
                limit={8}
                onSeeAll={() =>
                  openFullCategory("Hausa")
                }
                seeAllLabel={
                  language === "HAUSA"
                    ? "Duba Duk"
                    : "See All"
                }
              />
              <StudiosGrid
                studios={studios}
                films={films}
                openStudio={openStudio}
                language={language}
              />

              <MovieRow
                title={t("indiaMovies")}
                films={films.filter((film) => {
                  const category = String(film.category || "").toLowerCase();
                  return category.includes("india") || category.includes("indian");
                })}
                posterSrc={posterSrc}
                openFilm={openFilm}
                handlePosterError={handlePosterError}
                autoSlide
                limit={8}
                onSeeAll={() =>
                  openFullCategory("India Fassara")
                }
                seeAllLabel={
                  language === "HAUSA"
                    ? "Duba Duk"
                    : "See All"
                }
              />

              <MovieRow
                title={t("americanMovies")}
                films={films.filter((film) => {
                  const category = String(film.category || "").toLowerCase();
                  return category.includes("american") || category.includes("america");
                })}
                posterSrc={posterSrc}
                openFilm={openFilm}
                handlePosterError={handlePosterError}
                autoSlide
                limit={8}
                onSeeAll={() =>
                  openFullCategory("American")
                }
                seeAllLabel={
                  language === "HAUSA"
                    ? "Duba Duk"
                    : "See All"
                }
              />

              <MovieRow
                title={t("series")}
                films={films.filter((film) =>
                  String(film.category || "").toLowerCase().includes("series")
                )}
                posterSrc={posterSrc}
                openFilm={openFilm}
                handlePosterError={handlePosterError}
                autoSlide
                limit={8}
                onSeeAll={() =>
                  openFullCategory("Series")
                }
                seeAllLabel={
                  language === "HAUSA"
                    ? "Duba Duk"
                    : "See All"
                }
              />
            </div>
          )}
      </section>

      {!search.trim() && activeCategory === "All" && !activeStudio && (
        <VipSection
          language={language}
          plans={premiumPlans}
          hasPremium={hasPremium}
          openPremium={openPremium}
        />
      )}

      <SiteFooter
        language={language}
        goHome={goHome}
        goAllMovies={goAllMovies}
        openSeries={goSeries}
        openPremium={openPremium}
        openMyMovies={openMyMovies}
      />

      <BottomNav
        page={page}
        openSeries={goSeries}
        isLoggedIn={Boolean(user)}
        activeCategory={activeCategory}
        goHome={goHome}
        goSearch={goSearch}
          goAllMovies={goAllMovies}
        loadMyMovies={
          loadMyMovies
        }
        openProfile={
          openProfile
        }
      />
    </div>
  );
}
function DashboardMovieGrid({
  title,
  films,
  posterSrc,
  openFilm,
  handlePosterError,
  limit = 8,
  onSeeAll,
  seeAllLabel = "See All",
}) {
  if (
    !Array.isArray(films) ||
    films.length === 0
  ) {
    return null;
  }

  const displayedFilms =
    films.slice(0, limit);

  return (
    <section className="dashboard-grid-section">
      <div className="row-heading">
        <h3>{title}</h3>

        <div className="dashboard-grid-heading-right">
          <span>{films.length}</span>

          {films.length > limit &&
            typeof onSeeAll ===
              "function" && (
              <button
                type="button"
                className="dashboard-see-all"
                onClick={onSeeAll}
              >
                {seeAllLabel} →
              </button>
            )}
        </div>
      </div>

      <div className="dashboard-movie-grid">
        {displayedFilms.map(
          (film) => (
            <article
              className="dashboard-movie-card"
              key={film.id}
            >
              <button
                type="button"
                className="dashboard-poster-button"
                onClick={() =>
                  openFilm(film)
                }
              >
                <img
                  src={posterSrc(film)}
                  alt={film.title}
                  loading="lazy"
                  decoding="async"
                  onError={
                    handlePosterError
                  }
                />

                <span className="row-price">
                  {filmPriceLabel(film) || "ACCESS"}
                </span>

                <span className="row-play">
                  ▶
                </span>
              </button>

              <div className="dashboard-card-info">
                <strong>
                  {film.title}
                </strong>

                <span>
                  {film.category ||
                    "Movie"}
                </span>
              </div>
            </article>
          )
        )}
      </div>
    </section>
  );
}
// =====================================================
// HORIZONTAL MOVIE ROW
// =====================================================

function MovieRow({
  title,
  label,
  films,
  posterSrc,
  openFilm,
  handlePosterError,
  autoSlide = false,
  limit = null,
  onSeeAll = null,
  seeAllLabel = "See All",
  ranked = false,
  icon = "",
}) {
  const rowRef = useRef(null);
  const pauseUntilRef = useRef(0);

  function pauseAutoSlide(
    milliseconds = 8000
  ) {
    pauseUntilRef.current =
      Date.now() + milliseconds;
  }

  useEffect(() => {
    if (
      !autoSlide ||
      !Array.isArray(films) ||
      films.length < 2
    ) {
      return;
    }

    const timer = setInterval(() => {
      const row = rowRef.current;

      if (
        !row ||
        Date.now() <
          pauseUntilRef.current
      ) {
        return;
      }

      const card =
        row.querySelector(
          ".row-card"
        );

      if (!card) {
        return;
      }

      const style =
        window.getComputedStyle(row);

      const gap =
        Number.parseFloat(
          style.columnGap ||
            style.gap ||
            "0"
        ) || 0;

      const step =
        card.getBoundingClientRect()
          .width + gap;

      const nearEnd =
        row.scrollLeft +
          row.clientWidth >=
        row.scrollWidth -
          step * 0.75;

      row.scrollTo({
        left: nearEnd
          ? 0
          : row.scrollLeft +
            step,
        behavior: "smooth",
      });
    }, 6000);

    return () =>
      clearInterval(timer);
  }, [autoSlide, films]);

  if (
    !Array.isArray(films) ||
    films.length === 0
  ) {
    return null;
  }

  const displayedFilms =
    Number.isInteger(limit) &&
    limit > 0
      ? films.slice(0, limit)
      : films;

  const showSeeAll =
    typeof onSeeAll === "function" &&
    Number.isInteger(limit) &&
    limit > 0 &&
    films.length > limit;

  return (
    <section className={`movie-row-section nf-row${ranked ? " nf-row-ranked" : ""}`}>
      {(title || label) && (
        <div className="row-heading">
          <h3>{icon && <span className="nf-row-icon">{icon}</span>}{title || label}</h3>
          {showSeeAll ? (
            <button type="button" className="nf-see-all" onClick={onSeeAll}>
              {seeAllLabel} ›
            </button>
          ) : (
            <span>{films.length}</span>
          )}
        </div>
      )}

      <div
        ref={rowRef}
        className="movie-row"
        style={{
          scrollSnapType: "x mandatory",
          scrollBehavior: "smooth",
          overscrollBehaviorX:
            "contain",
        }}
        onPointerDown={() =>
          pauseAutoSlide(10000)
        }
        onTouchStart={() =>
          pauseAutoSlide(10000)
        }
        onWheel={() =>
          pauseAutoSlide(8000)
        }
        onMouseEnter={() =>
          pauseAutoSlide(5000)
        }
      >
        {displayedFilms.map((film, filmIndex) => (
          <article
            className="row-card"
            key={film.id}
            style={{ scrollSnapAlign: "start" }}
          >
            {ranked && (
              <span className="nf-rank" aria-hidden="true">{filmIndex + 1}</span>
            )}
            <button
              type="button"
              className="row-poster-button"
              onClick={() =>
                openFilm(film)
              }
            >
              <img
                src={posterSrc(film)}
                alt={film.title}
                loading="lazy"
                decoding="async"
                onError={
                  handlePosterError
                }
              />

              <span className="row-price">
                {filmPriceLabel(film) || "ACCESS"}
              </span>

              {isNewFilm(film) && (
                <span className="nf-badge-new">New</span>
              )}

              <span className="row-play">
                ▶
              </span>
            </button>

            <div className="row-card-info">
              <strong>
                {film.title}
              </strong>
              <span>
                {filmStudioLabel(film)}
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

// =====================================================
// VERTICAL MOVIE LIST
// =====================================================

function VerticalMovieList({
  title,
  films,
  posterSrc,
  openFilm,
  handlePosterError,
  onSeeAll = null,
  seeAllLabel = "See All",
  limit = 8,
}) {
  if (
    !Array.isArray(films) ||
    films.length === 0
  ) {
    return null;
  }

  const displayedFilms =
    Number.isInteger(limit) &&
    limit > 0
      ? films.slice(0, limit)
      : films;

  const showSeeAll =
    typeof onSeeAll === "function" &&
    Number.isInteger(limit) &&
    limit > 0 &&
    films.length > limit;

  return (
    <section className="movie-row-section">
      <div className="row-heading">
        <h3>{title}</h3>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <span>{films.length}</span>

          {showSeeAll && (
              <button
                type="button"
                onClick={onSeeAll}
                style={{
                  padding: 0,
                  border: 0,
                  background: "transparent",
                  color: "var(--gold)",
                  fontSize: "11px",
                  fontWeight: 900,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {seeAllLabel} →
              </button>
            )}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: "12px",
        }}
      >
        {displayedFilms.map(
          (film) => (
            <article
              key={film.id}
              role="button"
              tabIndex={0}
              onClick={() =>
                openFilm(film)
              }
              onKeyDown={(event) => {
                if (
                  event.key ===
                    "Enter" ||
                  event.key === " "
                ) {
                  openFilm(film);
                }
              }}
              style={{
                display: "flex",
                gap: "14px",
                alignItems: "center",
                padding: "10px",
                borderRadius: "16px",
                cursor: "pointer",
                background:
                  "var(--card-bg, rgba(255,255,255,0.04))",
                border:
                  "1px solid var(--border-color, rgba(212,175,55,0.18))",
              }}
            >
              <img
                src={posterSrc(film)}
                alt={film.title}
                loading="lazy"
                decoding="async"
                onError={
                  handlePosterError
                }
                style={{
                  width: "82px",
                  height: "118px",
                  objectFit: "cover",
                  borderRadius: "12px",
                  flexShrink: 0,
                }}
              />

              <div
                style={{
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <strong
                  style={{
                    display: "block",
                    fontSize: "16px",
                    marginBottom: "7px",
                  }}
                >
                  {film.title}
                </strong>

                <span
                  style={{
                    display: "block",
                    opacity: 0.75,
                    marginBottom: "8px",
                  }}
                >
                  {film.category ||
                    "Movie"}
                </span>

                <strong>
                  {filmPriceLabel(film) || "ACCESS"}
                </strong>

                <div
                  style={{
                    marginTop: "10px",
                    fontSize: "13px",
                    opacity: 0.8,
                  }}
                >
                  ▶ Duba Film
                </div>
              </div>
            </article>
          )
        )}
      </div>
    </section>
  );
}

function TrailerRow({
  title,
  films,
  posterSrc,
  openFilm,
  handlePosterError,
  trailerPlayerUrl,
  trailerLabel,
}) {
  const [previewId, setPreviewId] = useState(null);

  const hoverTimerRef = useRef(null);
  const sectionRef = useRef(null);
  const rowRef = useRef(null);
  const cardRefs = useRef(new Map());
  const pauseUntilRef = useRef(0);

  function pauseTrailerAuto(
    milliseconds = 8000
  ) {
    pauseUntilRef.current =
      Date.now() + milliseconds;
  }

  // ===================================================
  // LIGHT BUNNY PRECONNECT
  // ===================================================

  useEffect(() => {
    const section = sectionRef.current;

    if (!section) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];

        if (!entry?.isIntersecting) return;

        const origins = [
          "https://player.mediadelivery.net",
          "https://video.bunnycdn.com",
        ];

        origins.forEach((origin) => {
          const alreadyExists =
            document.head.querySelector(
              `link[data-nigfilm-preconnect="${origin}"]`
            );

          if (alreadyExists) return;

          const link = document.createElement("link");

          link.rel = "preconnect";
          link.href = origin;
          link.crossOrigin = "anonymous";

          link.setAttribute(
            "data-nigfilm-preconnect",
            origin
          );

          document.head.appendChild(link);
        });

        observer.disconnect();
      },
      {
        root: null,
        rootMargin: "250px 0px",
        threshold: 0.01,
      }
    );

    observer.observe(section);

    return () => {
      observer.disconnect();
    };
  }, []);

  // ===================================================
  // STOP PREVIEW IF CARD LEAVES SCREEN
  // ===================================================

  useEffect(() => {
    if (!previewId) {
      return;
    }

    const card =
      cardRefs.current.get(
        String(previewId)
      );

    if (!card) {
      return;
    }

    const observer =
      new IntersectionObserver(
        (entries) => {
          const entry = entries[0];

          if (
            !entry?.isIntersecting ||
            entry.intersectionRatio < 0.35
          ) {
            clearTimeout(
              hoverTimerRef.current
            );

            setPreviewId(null);
          }
        },
        {
          threshold: [
            0,
            0.35,
            0.5,
            1,
          ],
        }
      );

    observer.observe(card);

    return () => {
      observer.disconnect();
    };
  }, [previewId]);

  // ===================================================
  // START PREVIEW
  // ===================================================
function startPreview(film) {
  const trailerUrl =
    trailerPlayerUrl(film);

  if (!trailerUrl) {
    return;
  }

  clearTimeout(
    hoverTimerRef.current
  );

  // Stop any currently playing preview first
  setPreviewId(null);

  hoverTimerRef.current =
    setTimeout(() => {
      setPreviewId(
        film.id
      );
    }, 650);
}
  // ===================================================
  // STOP PREVIEW
  // ===================================================

  function stopPreview() {
    clearTimeout(
      hoverTimerRef.current
    );

    setPreviewId(null);
  }

  useEffect(() => {
    return () => {
      clearTimeout(
        hoverTimerRef.current
      );
    };
  }, []);

  useEffect(() => {
    if (
      !Array.isArray(films) ||
      films.length < 2
    ) {
      return;
    }

    const timer = setInterval(() => {
      const row = rowRef.current;

      if (
        !row ||
        previewId ||
        Date.now() <
          pauseUntilRef.current
      ) {
        return;
      }

      const card =
        row.querySelector(
          ".trailer-card"
        );

      if (!card) {
        return;
      }

      const style =
        window.getComputedStyle(row);

      const gap =
        Number.parseFloat(
          style.columnGap ||
            style.gap ||
            "0"
        ) || 0;

      const step =
        card.getBoundingClientRect()
          .width + gap;

      const nearEnd =
        row.scrollLeft +
          row.clientWidth >=
        row.scrollWidth -
          step * 0.75;

      row.scrollTo({
        left: nearEnd
          ? 0
          : row.scrollLeft +
            step,
        behavior: "smooth",
      });
    }, 6500);

    return () =>
      clearInterval(timer);
  }, [films, previewId]);

  if (
    !Array.isArray(films) ||
    films.length === 0
  ) {
    return null;
  }

  return (
    <section
      ref={sectionRef}
      className="movie-row-section trailer-row-section"
    >
      <div className="row-heading">
        <h3>
          🎞️ {title}
        </h3>

        <span>
          {films.length}
        </span>
      </div>

      <div
        ref={rowRef}
        className="trailer-row"
        style={{
          scrollSnapType: "x mandatory",
          scrollBehavior: "smooth",
          overscrollBehaviorX:
            "contain",
        }}
        onPointerDown={() =>
          pauseTrailerAuto(10000)
        }
        onTouchStart={() =>
          pauseTrailerAuto(10000)
        }
        onWheel={() =>
          pauseTrailerAuto(8000)
        }
      >
        {films.map((film) => {
          const trailerUrl =
            trailerPlayerUrl(film);

          const previewing =
            Number(previewId) ===
            Number(film.id);

          return (
            <article
              ref={(node) => {
                const key =
                  String(film.id);

                if (node) {
                  cardRefs.current.set(
                    key,
                    node
                  );
                } else {
                  cardRefs.current.delete(
                    key
                  );
                }
              }}

              className={`trailer-card ${
                previewing
                  ? "is-previewing"
                  : ""
              }`}

              key={film.id}

              style={{
                scrollSnapAlign:
                  "start",
              }}

              onMouseEnter={() => {
                pauseTrailerAuto(9000);
                startPreview(film);
              }}

              onMouseLeave={
                stopPreview
              }
            >
              <div
                className="trailer-thumb"

                onClick={() => {
                  if (!trailerUrl) {
                    openFilm(film);
                    return;
                  }

                  clearTimeout(
                    hoverTimerRef.current
                  );

                  setPreviewId(
                    (current) =>
                      Number(current) ===
                      Number(film.id)
                        ? null
                        : film.id
                  );
                }}
              >
                {!previewing ? (
                  <>
                    <img
                      src={posterSrc(film)}
                      alt={film.title}
                      loading="lazy"
                      decoding="async"
                      onError={
                        handlePosterError
                      }
                    />

                    <div className="trailer-preview-overlay">
                      <span className="trailer-preview-play">
                        ▶
                      </span>

                      <span className="trailer-preview-text">
                        {trailerLabel}
                      </span>
                    </div>
                  </>
                ) : (
                  <iframe
                    className="trailer-auto-preview"

                    src={`${trailerUrl}${
                      trailerUrl.includes("?")
                        ? "&"
                        : "?"
                    }autoplay=true&muted=true`}

                    title={`${film.title} trailer preview`}

                    loading="eager"

                    allow="autoplay; encrypted-media; picture-in-picture"

                    allowFullScreen
                  />
                )}
              </div>

              <div className="trailer-card-bottom">
                <strong>
                  {film.title}
                </strong>

                <button
                  type="button"

                  onClick={(event) => {
                    event.stopPropagation();

                    clearTimeout(
                      hoverTimerRef.current
                    );

                    setPreviewId(null);

                    openFilm(film);
                  }}
                >
                  Duba Film →
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
// =====================================================
// MOVIE GRID
// =====================================================

function MovieGrid({
  films,
  posterSrc,
  openFilm,
  purchased,
  handlePosterError,
}) {
  return (
    <div className="movie-grid">
      {films.map(
        (rawFilm) => {
          const film =
            rawFilm?.film ||
            rawFilm;

          return (
            <article
              className="movie-card"
              key={film.id}
            >
              <div
                className="poster-container"
                role="button"
                tabIndex={0}
                onClick={() =>
                  openFilm(
                    film
                  )
                }
                onKeyDown={(
                  event
                ) => {
                  if (
                    event.key ===
                      "Enter" ||
                    event.key ===
                      " "
                  ) {
                    openFilm(
                      film
                    );
                  }
                }}
              >
                <img
                  src={posterSrc(
                    film
                  )}
                  alt={
                    film.title
                  }
                  className="poster"
                  loading="lazy"
                  onError={handlePosterError}
                />

                {!purchased && (
                  <span className="price">
                    {filmPriceLabel(film) || "ACCESS"}
                  </span>
                )}

                <div className="play-button">
                  ▶
                </div>
              </div>

              <div className="movie-info">
                <h3>
                  {
                    film.title
                  }
                </h3>

                <p>
                  {film.category ||
                    "Movie"}
                </p>

                <button
                  type="button"
                  onClick={() =>
                    openFilm(
                      film
                    )
                  }
                >
                  {purchased
                    ? "▶ Watch Movie"
                    : "View Movie"}
                </button>
              </div>
            </article>
          );
        }
      )}
    </div>
  );
}

// =====================================================
// BUNNY FULL MOVIE PLAYER
// Resume + 10s backward/forward
// =====================================================

let bunnyPlayerScriptPromise = null;

function ensureBunnyPlayerJs() {
  if (
    window.playerjs?.Player
  ) {
    return Promise.resolve();
  }

  if (bunnyPlayerScriptPromise) {
    return bunnyPlayerScriptPromise;
  }

  bunnyPlayerScriptPromise =
    new Promise(
      (resolve, reject) => {
        const existing =
          document.getElementById(
            "nigfilm-playerjs-script"
          );

        if (existing) {
          existing.addEventListener(
            "load",
            () => resolve(),
            { once: true }
          );

          existing.addEventListener(
            "error",
            () =>
              reject(
                new Error(
                  "Player.js bai load ba."
                )
              ),
            { once: true }
          );

          if (
            window.playerjs?.Player
          ) {
            resolve();
          }

          return;
        }

        const script =
          document.createElement(
            "script"
          );

        script.id =
          "nigfilm-playerjs-script";

        script.src =
          "https://assets.mediadelivery.net/playerjs/playerjs-latest.min.js";

        script.async = true;

        script.onload = () =>
          resolve();

        script.onerror = () =>
          reject(
            new Error(
              "Player.js bai load ba."
            )
          );

        document.head.appendChild(
          script
        );
      }
    );

  return bunnyPlayerScriptPromise;
}

function parsePlayerTiming(
  raw
) {
  if (!raw) {
    return {};
  }

  if (
    typeof raw === "object"
  ) {
    return raw;
  }

  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function BunnyMoviePlayer({
  src,
  title,
  filmId,
  userId,
  language,
  onProgressChange,
}) {
  const iframeRef =
    useRef(null);

  const playerRef =
    useRef(null);

  const lastSavedSecondRef =
    useRef(-1);

  const resumeAttemptedRef =
    useRef(false);

  const [
    apiReady,
    setApiReady,
  ] = useState(false);

  const [
    playerError,
    setPlayerError,
  ] = useState("");

  const [
    currentSeconds,
    setCurrentSeconds,
  ] = useState(0);

  const [
    durationSeconds,
    setDurationSeconds,
  ] = useState(0);

  const storageKey =
    `nigfilm_watch_progress_${userId}`;

  const uniqueSrc =
    useMemo(() => {
      const separator =
        String(src).includes("?")
          ? "&"
          : "?";

      return (
        `${src}${separator}` +
        `nigfilmPlayer=${encodeURIComponent(
          `${filmId}-${userId || "guest"}`
        )}`
      );
    }, [
      src,
      filmId,
      userId,
    ]);

  function readSavedProgress() {
    if (!userId) {
      return null;
    }

    try {
      const raw =
        localStorage.getItem(
          storageKey
        );

      const all =
        raw
          ? JSON.parse(raw)
          : {};

      return (
        all?.[
          Number(filmId)
        ] || null
      );
    } catch {
      return null;
    }
  }

  useEffect(() => {
    let cancelled = false;

    setApiReady(false);
    setPlayerError("");

    ensureBunnyPlayerJs()
      .then(() => {
        if (!cancelled) {
          setApiReady(true);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setPlayerError(
            error?.message ||
              "An kasa shirya video controls."
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (
      !apiReady ||
      !iframeRef.current ||
      !window.playerjs?.Player
    ) {
      return;
    }

    const player =
      new window.playerjs.Player(
        iframeRef.current
      );

    playerRef.current =
      player;

    let disposed = false;

    const saveProgress = (
      seconds,
      duration
    ) => {
      if (
        !userId ||
        !Number.isFinite(seconds) ||
        seconds < 0
      ) {
        return;
      }

      const safeDuration =
        Number.isFinite(duration)
          ? duration
          : 0;

      const rounded =
        Math.floor(seconds);

      // Save at most once every ~3 seconds.
      if (
        rounded !== 0 &&
        Math.abs(
          rounded -
            lastSavedSecondRef.current
        ) < 3
      ) {
        return;
      }

      lastSavedSecondRef.current =
        rounded;

      if (
        safeDuration > 0 &&
        seconds >=
          safeDuration - 10
      ) {
        onProgressChange?.(
          filmId,
          null
        );

        return;
      }

      onProgressChange?.(
        filmId,
        {
          seconds,
          duration:
            safeDuration,
          updatedAt:
            Date.now(),
        }
      );
    };

    const handleReady = () => {
      if (
        disposed ||
        resumeAttemptedRef.current
      ) {
        return;
      }

      resumeAttemptedRef.current =
        true;

      const saved =
        readSavedProgress();

      const savedSeconds =
        Number(
          saved?.seconds || 0
        );

      if (
        Number.isFinite(
          savedSeconds
        ) &&
        savedSeconds >= 5
      ) {
        try {
          player.setCurrentTime(
            savedSeconds
          );
        } catch {
          // Keep playing from start if resume is unsupported.
        }
      }

      try {
        player.getDuration(
          (duration) => {
            const value =
              Number(duration);

            if (
              Number.isFinite(value)
            ) {
              setDurationSeconds(
                value
              );
            }
          }
        );
      } catch {
        // Duration will also arrive through timeupdate.
      }
    };

    const handleTimeUpdate = (
      raw
    ) => {
      if (disposed) {
        return;
      }

      const timing =
        parsePlayerTiming(raw);

      const seconds =
        Number(
          timing.seconds ?? 0
        );

      const duration =
        Number(
          timing.duration ?? 0
        );

      if (
        Number.isFinite(seconds)
      ) {
        setCurrentSeconds(
          seconds
        );
      }

      if (
        Number.isFinite(duration) &&
        duration > 0
      ) {
        setDurationSeconds(
          duration
        );
      }

      saveProgress(
        seconds,
        duration
      );
    };

    const handleEnded = () => {
      setCurrentSeconds(
        durationSeconds || 0
      );

      onProgressChange?.(
        filmId,
        null
      );
    };

    const handlePlayerError = () => {
      if (!disposed) {
        setPlayerError(
          language === "HAUSA"
            ? "An samu matsala a video player. Ka sake gwadawa."
            : "The video player encountered an error. Please try again."
        );
      }
    };

    player.on(
      "ready",
      handleReady
    );

    player.on(
      "timeupdate",
      handleTimeUpdate
    );

    player.on(
      "ended",
      handleEnded
    );

    player.on(
      "error",
      handlePlayerError
    );

    return () => {
      disposed = true;

      try {
        player.off(
          "ready",
          handleReady
        );

        player.off(
          "timeupdate",
          handleTimeUpdate
        );

        player.off(
          "ended",
          handleEnded
        );

        player.off(
          "error",
          handlePlayerError
        );
      } catch {
        // Ignore cleanup differences between Player.js versions.
      }

      if (
        playerRef.current ===
        player
      ) {
        playerRef.current =
          null;
      }
    };
  }, [
    apiReady,
    uniqueSrc,
    filmId,
    userId,
    language,
    onProgressChange,
  ]);

  function seekBy(
    amount
  ) {
    const player =
      playerRef.current;

    if (!player) {
      return;
    }

    try {
      player.getCurrentTime(
        (value) => {
          const current =
            Number(value || 0);

          const duration =
            Number(
              durationSeconds || 0
            );

          let next =
            current + amount;

          next =
            Math.max(
              0,
              next
            );

          if (duration > 0) {
            next =
              Math.min(
                next,
                Math.max(
                  0,
                  duration - 0.25
                )
              );
          }

          player.setCurrentTime(
            next
          );
        }
      );
    } catch {
      setPlayerError(
        language === "HAUSA"
          ? "Seek bai yi aiki ba tukuna."
          : "Seek is not available right now."
      );
    }
  }

  const progressPercent =
    durationSeconds > 0
      ? Math.max(
          0,
          Math.min(
            100,
            (currentSeconds /
              durationSeconds) *
              100
          )
        )
      : 0;

  return (
    <div className="nigfilm-full-player">
      {!apiReady &&
        !playerError && (
          <div className="movie-security-note">
            ⏳{" "}
            {language === "HAUSA"
              ? "Ana shirya video player..."
              : "Preparing video player..."}
          </div>
        )}

      {apiReady && (
        <>
          <div
            className="bunny-player"
            style={{
              position: "relative",
            }}
          >
            <iframe
              ref={iframeRef}
              src={uniqueSrc}
              title={title}
              loading="lazy"
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />

            <button
              type="button"
              aria-label={
                language === "HAUSA"
                  ? "Mayar da video baya da sakan 10"
                  : "Rewind 10 seconds"
              }
              title={
                language === "HAUSA"
                  ? "Baya 10s"
                  : "Rewind 10s"
              }
              onClick={() =>
                seekBy(-10)
              }
              style={{
                position:
                  "absolute",
                left: "16px",
                top: "50%",
                transform:
                  "translateY(-50%)",
                zIndex: 20,
                width: "52px",
                height: "52px",
                display: "flex",
                flexDirection:
                  "column",
                alignItems:
                  "center",
                justifyContent:
                  "center",
                gap: "0",
                padding: 0,
                border:
                  "1px solid rgba(255,255,255,.50)",
                borderRadius:
                  "50%",
                background:
                  "rgba(0,0,0,.58)",
                color: "#fff",
                boxShadow:
                  "0 6px 18px rgba(0,0,0,.32)",
                backdropFilter:
                  "blur(4px)",
                WebkitBackdropFilter:
                  "blur(4px)",
                cursor: "pointer",
              }}
            >
              <span
                style={{
                  fontSize:
                    "21px",
                  lineHeight: 1,
                }}
              >
                ↶
              </span>
              <small
                style={{
                  marginTop:
                    "-2px",
                  fontSize:
                    "10px",
                  fontWeight: 900,
                  lineHeight: 1,
                }}
              >
                10
              </small>
            </button>

            <button
              type="button"
              aria-label={
                language === "HAUSA"
                  ? "Kai video gaba da sakan 10"
                  : "Forward 10 seconds"
              }
              title={
                language === "HAUSA"
                  ? "Gaba 10s"
                  : "Forward 10s"
              }
              onClick={() =>
                seekBy(10)
              }
              style={{
                position:
                  "absolute",
                right: "16px",
                top: "50%",
                transform:
                  "translateY(-50%)",
                zIndex: 20,
                width: "52px",
                height: "52px",
                display: "flex",
                flexDirection:
                  "column",
                alignItems:
                  "center",
                justifyContent:
                  "center",
                gap: "0",
                padding: 0,
                border:
                  "1px solid rgba(255,255,255,.50)",
                borderRadius:
                  "50%",
                background:
                  "rgba(0,0,0,.58)",
                color: "#fff",
                boxShadow:
                  "0 6px 18px rgba(0,0,0,.32)",
                backdropFilter:
                  "blur(4px)",
                WebkitBackdropFilter:
                  "blur(4px)",
                cursor: "pointer",
              }}
            >
              <span
                style={{
                  fontSize:
                    "21px",
                  lineHeight: 1,
                }}
              >
                ↷
              </span>
              <small
                style={{
                  marginTop:
                    "-2px",
                  fontSize:
                    "10px",
                  fontWeight: 900,
                  lineHeight: 1,
                }}
              >
                10
              </small>
            </button>
          </div>

          <div
            style={{
              height: "5px",
              overflow: "hidden",
              borderRadius:
                "999px",
              background:
                "rgba(255,255,255,.10)",
              marginBottom:
                "8px",
            }}
          >
            <div
              style={{
                width:
                  `${progressPercent}%`,
                height: "100%",
                background:
                  "var(--gold)",
                transition:
                  "width .25s linear",
              }}
            />
          </div>
        </>
      )}

      {playerError && (
        <div className="auth-error">
          {playerError}
        </div>
      )}
    </div>
  );
}

// =====================================================
// CONTINUE WATCHING ROW
// =====================================================

function ContinueWatchingRow({
  title,
  films,
  watchProgress,
  posterSrc,
  openFilm,
  handlePosterError,
  onRemoveOne,
  onClearAll,
  language = "HAUSA",
}) {
  if (
    !Array.isArray(films) ||
    films.length === 0
  ) {
    return null;
  }

  return (
    <section className="movie-row-section">
      <div className="row-heading">
        <h3>
          ▶ {title}
        </h3>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <span>
            {films.length}
          </span>

          <button
            type="button"
            onClick={() =>
              onClearAll?.()
            }
            style={{
              padding: "5px 9px",
              border:
                "1px solid rgba(239,68,68,.35)",
              borderRadius: "8px",
              background:
                "rgba(239,68,68,.08)",
              color: "#ef4444",
              fontSize: "10px",
              fontWeight: 900,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
            title={
              language === "HAUSA"
                ? "Cire duk daga Ci gaba da Kallo"
                : "Clear all Continue Watching"
            }
          >
            {language === "HAUSA"
              ? "Cire Duka"
              : "Clear All"}
          </button>
        </div>
      </div>

      <div className="movie-row">
        {films.map((film) => {
          const progress =
            watchProgress[
              Number(film.id)
            ] || {};

          const seconds =
            Number(
              progress.seconds || 0
            );

          const duration =
            Number(
              progress.duration || 0
            );

          const percent =
            duration > 0
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    (seconds /
                      duration) *
                      100
                  )
                )
              : 0;

          return (
            <article
              className="row-card"
              key={film.id}
              style={{
                position: "relative",
              }}
            >
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onRemoveOne?.(
                    film.id
                  );
                }}
                aria-label={
                  language === "HAUSA"
                    ? `Cire ${film.title} daga Ci gaba da Kallo`
                    : `Remove ${film.title} from Continue Watching`
                }
                title={
                  language === "HAUSA"
                    ? "Cire daga Ci gaba da Kallo"
                    : "Remove from Continue Watching"
                }
                style={{
                  position: "absolute",
                  top: "7px",
                  right: "7px",
                  zIndex: 8,
                  width: "28px",
                  height: "28px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent:
                    "center",
                  padding: 0,
                  border:
                    "1px solid rgba(255,255,255,.28)",
                  borderRadius: "50%",
                  background:
                    "rgba(0,0,0,.76)",
                  color: "#fff",
                  fontSize: "16px",
                  fontWeight: 900,
                  lineHeight: 1,
                  cursor: "pointer",
                  boxShadow:
                    "0 4px 12px rgba(0,0,0,.28)",
                }}
              >
                ×
              </button>

              <button
                type="button"
                className="row-poster-button"
                onClick={() =>
                  openFilm(film)
                }
                style={{
                  width: "100%",
                  aspectRatio: "2 / 3",
                  borderRadius: "15px",
                  overflow: "hidden",
                }}
              >
                <img
                  src={
                    posterSrc(film)
                  }
                  alt={film.title}
                  loading="lazy"
                  decoding="async"
                  onError={
                    handlePosterError
                  }
                />

                <span className="row-play">
                  ▶
                </span>

                <div
                  style={{
                    position:
                      "absolute",
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: "5px",
                    background:
                      "rgba(0,0,0,.55)",
                  }}
                >
                  <div
                    style={{
                      width:
                        `${percent}%`,
                      height: "100%",
                      background:
                        "var(--gold)",
                    }}
                  />
                </div>
              </button>

              <div className="row-card-info">
                <strong>
                  {film.title}
                </strong>

                <span>
                  {percent > 0
                    ? `${Math.round(
                        percent
                      )}%`
                    : "Continue"}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

// =====================================================
// BOTTOM NAV
// =====================================================

function BottomNav({
  page,
  goHome,
  goSearch,
  goAllMovies,
  loadMyMovies,
  openProfile,
  openSeries,
  isLoggedIn = true,
  activeCategory = "All",
}) {
  const icon = (path) => (
    <span aria-hidden="true">
      <svg viewBox="0 0 24 24" width="22" height="22">{path}</svg>
    </span>
  );

  return (
    <>
      <div className="bottom-space" />

      <nav className="bottom-nav nf-bottom-nav">
        <button
          type="button"
          className={page === "home" && activeCategory !== "Series" ? "active" : ""}
          onClick={goHome}
        >
          {icon(<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />)}
          Home
        </button>

        <button
          type="button"
          className={page === "allMovies" ? "active" : ""}
          onClick={goAllMovies}
        >
          {icon(<><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M10 9.5v5l4.5-2.5z" fill="currentColor" /></>)}
          Movies
        </button>

        <button
          type="button"
          className={page === "home" && activeCategory === "Series" ? "active" : ""}
          onClick={openSeries || goSearch}
        >
          {icon(<><rect x="3" y="7" width="18" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M8 3l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></>)}
          Series
        </button>

        <button
          type="button"
          className={page === "myMovies" ? "active" : ""}
          onClick={() => loadMyMovies()}
        >
          {icon(<><path d="M5 4h4v16H5zM11 4h4v16h-4z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /><path d="M17 5l3.5 1-3.6 14-3.4-1" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></>)}
          Library
        </button>

        <button
          type="button"
          className={page === "profile" ? "active" : ""}
          onClick={openProfile}
        >
          {icon(<><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M4 21c1.2-4 4.2-6 8-6s6.8 2 8 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></>)}
          {isLoggedIn ? "Profile" : "Log in"}
        </button>
      </nav>
    </>
  );
}

// =====================================================
// FORMAT FILE SIZE
// =====================================================

function formatFileSize(
  bytes
) {
  const size =
    Number(bytes || 0);

  if (size <= 0) {
    return "0 MB";
  }

  if (
    size >=
    1024 *
      1024 *
      1024
  ) {
    return `${(
      size /
      (1024 *
        1024 *
        1024)
    ).toFixed(2)} GB`;
  }

  return `${(
    size /
    (1024 * 1024)
  ).toFixed(2)} MB`;
}

// =====================================================
// SAFE JSON
// =====================================================

async function readJson(
  response
) {
  const text =
    await response.text();

  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      `Server ya dawo da response mara JSON (${response.status}).`
    );
  }
}

// =====================================================
// REDESIGN V2 — SHARED HELPERS + HOME COMPONENTS
// =====================================================

function filmPriceLabel(film) {
  const price = Number(film?.price || 0);
  return price > 0 ? `₦${price.toLocaleString()}` : "";
}

function filmCreatedTime(film) {
  const raw = String(film?.createdAt || "");
  const match = raw.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return 0;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function isNewFilm(film, days = 7) {
  const created = filmCreatedTime(film);
  if (!created) return false;
  return Date.now() - created < days * 24 * 60 * 60 * 1000;
}

function filmStudioLabel(film) {
  return film?.studio?.name || film?.category || "NIGFILM";
}

function nameInitials(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "NF";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function HomeHero({ films, posterSrc, openFilm, handlePosterError, language }) {
  const [index, setIndex] = useState(0);
  const pauseUntilRef = useRef(0);
  const count = Array.isArray(films) ? films.length : 0;

  useEffect(() => {
    if (count < 2) return undefined;
    const timer = setInterval(() => {
      if (Date.now() < pauseUntilRef.current) return;
      setIndex((current) => (current + 1) % count);
    }, 6500);
    return () => clearInterval(timer);
  }, [count]);

  if (count === 0) return null;

  const safeIndex = index % count;

  function goTo(next) {
    pauseUntilRef.current = Date.now() + 12000;
    setIndex(((next % count) + count) % count);
  }

  return (
    <section className="nf-hero" aria-roledescription="carousel">
      {films.map((film, slideIndex) => {
        const price = filmPriceLabel(film);
        const active = slideIndex === safeIndex;
        return (
          <article
            key={film.id}
            className={`nf-hero-slide${active ? " active" : ""}`}
            aria-hidden={!active}
          >
            <img
              className="nf-hero-backdrop"
              src={posterSrc(film)}
              alt=""
              loading={slideIndex === 0 ? "eager" : "lazy"}
              decoding="async"
              onError={handlePosterError}
            />
            <div className="nf-hero-shade" />
            <div className="nf-hero-body">
              <img
                className="nf-hero-poster"
                src={posterSrc(film)}
                alt={film.title}
                loading={slideIndex === 0 ? "eager" : "lazy"}
                decoding="async"
                onError={handlePosterError}
              />
              <div className="nf-hero-text">
                <div className="nf-hero-meta">
                  {isNewFilm(film) && <span className="nf-chip nf-chip-new">{language === "HAUSA" ? "Sabo" : "New"}</span>}
                  {film.featured && <span className="nf-chip nf-chip-gold">★ {language === "HAUSA" ? "Zaɓaɓɓe" : "Featured"}</span>}
                  {price && <span className="nf-chip nf-chip-price">{price}</span>}
                  <span className="nf-hero-studio">{filmStudioLabel(film)} · HD</span>
                </div>
                <h2>
                  <button type="button" onClick={() => openFilm(film)} tabIndex={active ? 0 : -1}>
                    {film.title}
                  </button>
                </h2>
                {film.description && <p className="nf-hero-desc">{film.description}</p>}
                <div className="nf-hero-actions">
                  <button type="button" className="nf-btn nf-btn-primary" onClick={() => openFilm(film)} tabIndex={active ? 0 : -1}>
                    ▶ {language === "HAUSA" ? "Kalli yanzu" : "Watch now"}
                  </button>
                  <button type="button" className="nf-btn nf-btn-ghost" onClick={() => openFilm(film)} tabIndex={active ? 0 : -1}>
                    ⓘ {language === "HAUSA" ? "Bayani" : "Details"}
                  </button>
                </div>
              </div>
            </div>
          </article>
        );
      })}

      {count > 1 && (
        <>
          <button type="button" className="nf-hero-arrow prev" aria-label="Previous" onClick={() => goTo(safeIndex - 1)}>‹</button>
          <button type="button" className="nf-hero-arrow next" aria-label="Next" onClick={() => goTo(safeIndex + 1)}>›</button>
          <div className="nf-hero-dots">
            {films.map((film, dotIndex) => (
              <button
                key={film.id}
                type="button"
                aria-label={`${dotIndex + 1}`}
                className={dotIndex === safeIndex ? "active" : ""}
                onClick={() => goTo(dotIndex)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function VipSection({ language, plans = [], hasPremium, openPremium }) {
  const ha = language === "HAUSA";
  const sortedPlans = [...plans].sort((a, b) => Number(a.durationDays || 0) - Number(b.durationDays || 0));
  const popularIndex = sortedPlans.length >= 3 ? 1 : sortedPlans.length - 1;

  return (
    <section className="nf-vip" id="nf-vip">
      <div className="nf-vip-intro">
        <p className="nf-eyebrow">👑 NIGFILM PREMIUM</p>
        <h2>
          {ha ? <>Kalli fina-finai da yawa.<br /><span>Biyan kuɗi ɗaya.</span></> : <>Watch more films.<br /><span>One membership.</span></>}
        </h2>
        <ul>
          <li>{ha ? "Kalli fina-finan Premium a HD" : "Stream Premium films in HD"}</li>
          <li>{ha ? "Yana aiki a website da Android app" : "Works on the website and the Android app"}</li>
          <li>{ha ? "Biya da kati, transfer ko USSD" : "Pay by card, transfer or USSD"}</li>
        </ul>
        {hasPremium && <div className="nf-vip-active">👑 {ha ? "Premium ɗinka yana aiki" : "Your Premium is active"}</div>}
      </div>

      {sortedPlans.length > 0 ? (
        <div className="nf-plan-list">
          {sortedPlans.map((plan, planIndex) => {
            const amount = Number(plan.amount || 0);
            const days = Number(plan.durationDays || 0);
            const perDay = days > 0 ? Math.round(amount / days) : 0;
            const popular = planIndex === popularIndex && sortedPlans.length > 1;
            return (
              <button
                type="button"
                key={plan.id}
                className={`nf-plan-card${popular ? " popular" : ""}`}
                onClick={openPremium}
              >
                {popular && <span className="nf-plan-flag">{ha ? "Shahararre" : "Popular"}</span>}
                <span className="nf-plan-name">{plan.name || plan.id}</span>
                <strong>₦{amount.toLocaleString()}</strong>
                <small>{days} {ha ? "kwanaki" : "days"}{perDay ? ` · ₦${perDay.toLocaleString()}/${ha ? "rana" : "day"}` : ""}</small>
                <span className="nf-plan-cta">{hasPremium ? (ha ? "Ƙara Premium" : "Extend") : (ha ? "Zaɓi" : "Choose plan")}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="nf-plan-list">
          <button type="button" className="nf-plan-card popular" onClick={openPremium}>
            <span className="nf-plan-flag">👑 Premium</span>
            <span className="nf-plan-name">{ha ? "Tsare-tsaren Premium" : "Premium plans"}</span>
            <small>{ha ? "Shiga ka ga farashi da tsare-tsare" : "Log in to see prices and plans"}</small>
            <span className="nf-plan-cta">{ha ? "Duba tsare-tsare" : "See plans"}</span>
          </button>
        </div>
      )}
    </section>
  );
}

function StudiosGrid({ studios = [], films = [], openStudio, language }) {
  if (!Array.isArray(studios) || studios.length === 0) return null;
  return (
    <section className="nf-studios" id="nf-studios">
      <div className="row-heading">
        <h3>{language === "HAUSA" ? "Kamfanonin Fassara" : "Dubbing studios"}</h3>
      </div>
      <div className="nf-studio-grid">
        {studios.map((studio) => {
          const total = films.filter((film) => Number(film.studioId) === Number(studio.id)).length;
          return (
            <button key={studio.id} type="button" className="nf-studio-card" onClick={() => openStudio(studio)}>
              {studio.logoUrl ? (
                <img src={studio.logoUrl} alt="" loading="lazy" />
              ) : (
                <span className="nf-studio-initials">{nameInitials(studio.name)}</span>
              )}
              <strong>{studio.name}</strong>
              <small>{total} {language === "HAUSA" ? "fina-finai" : "films"}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SiteFooter({ language, goHome, goAllMovies, openSeries, openPremium, openMyMovies }) {
  const ha = language === "HAUSA";
  return (
    <footer className="nf-footer">
      <div className="nf-footer-brand">
        <div className="nf-logo">
          <img src="/nigfilm-logo.png" alt="" />
          <span>NIG<b>FILM</b></span>
        </div>
        <p>{ha ? "Gidan fina-finan Hausa da fassara." : "Your home for Hausa and dubbed films."}</p>
      </div>
      <div className="nf-footer-cols">
        <div>
          <strong>{ha ? "Kallo" : "Watch"}</strong>
          <button type="button" onClick={goHome}>Home</button>
          <button type="button" onClick={goAllMovies}>{ha ? "Fina-finai" : "Movies"}</button>
          <button type="button" onClick={openSeries}>Series</button>
          <button type="button" onClick={openPremium}>Premium</button>
        </div>
        <div>
          <strong>{ha ? "Account" : "Account"}</strong>
          <button type="button" onClick={openMyMovies}>{ha ? "Fina-finai na" : "My Movies"}</button>
        </div>
        <div>
          <strong>{ha ? "Kamfani" : "Company"}</strong>
          <a href="/about.html">About</a>
          <a href="/contact.html">Contact</a>
        </div>
        <div>
          <strong>Legal</strong>
          <a href="/privacy.html">Privacy Policy</a>
        </div>
      </div>
      <p className="nf-footer-copy">© {new Date().getFullYear()} NIGFILM. All rights reserved.</p>
    </footer>
  );
}

export default App;






// ===================================================
// FILM WATCH STAGE (player area at top of film page)
// ===================================================

function withAutoplay(url) {
  if (!url) return "";
  if (/[?&]autoplay=/.test(url)) return url;
  return `${url}${String(url).includes("?") ? "&" : "?"}autoplay=true`;
}

const NfIcon = {
  play: (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" /></svg>
  ),
  lock: (
    <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5" /><path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" /></svg>
  ),
  card: (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round"><rect x="3" y="5.5" width="18" height="13" rx="2.5" /><path d="M3 10h18M7 15h3" /></svg>
  ),
  crown: (
    <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round"><path d="M3.5 8.5 8 12l4-6 4 6 4.5-3.5-1.8 9.5H5.3Z" /></svg>
  ),
  heart: (
    <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z" /></svg>
  ),
  heartFill: (
    <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z" fill="currentColor" /></svg>
  ),
  share: (
    <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="18" cy="5.5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="18.5" r="2.5" /><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1" /></svg>
  ),
  download: (
    <svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></svg>
  ),
  eye: (
    <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></svg>
  ),
  eyeOff: (
    <svg viewBox="0 0 24 24" width="19" height="19" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 3l18 18M10.6 6a9.6 9.6 0 0 1 1.4-.1c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.7 3.4M6.4 7.6A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4-.9M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
  ),
  login: (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l4-4-4-4M14 12H4" /></svg>
  ),
  back: (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
  ),
};

function FilmWatchStage({
  movie,
  posterUrl,
  handlePosterError,
  canWatch,
  trailerUrl,
  renderPlayer,
  language,
  priceLabel,
  paymentLoading,
  lockSignal,
  onBuy,
  onVip,
  onBack,
  badge,
}) {
  const [mode, setMode] = useState("poster");
  const trailerRef = useRef(null);
  const isHausa = language === "HAUSA";

  useEffect(() => {
    if (lockSignal > 0 && !canWatch) setMode("locked");
  }, [lockSignal, canWatch]);

  useEffect(() => {
    if (canWatch && mode === "locked") setMode("poster");
  }, [canWatch, mode]);

  useEffect(() => {
    if (mode !== "trailer" || !trailerRef.current) return undefined;
    let disposed = false;
    ensureBunnyPlayerJs()
      .then(() => {
        if (disposed || !trailerRef.current || !window.playerjs?.Player) return;
        const player = new window.playerjs.Player(trailerRef.current);
        player.on("ready", () => {
          try {
            player.on("ended", () => {
              if (!disposed) setMode("locked");
            });
          } catch {
            // Player without events: the unlock chip stays available.
          }
        });
      })
      .catch(() => {});
    return () => {
      disposed = true;
    };
  }, [mode]);

  function handlePlay() {
    if (canWatch) {
      setMode("playing");
      return;
    }
    setMode(trailerUrl ? "trailer" : "locked");
  }

  if (mode === "playing" && canWatch) {
    return (
      <section className="nf-stage nf-stage-playing" id="nigfilm-player-section">
        {renderPlayer()}
      </section>
    );
  }

  return (
    <section className="nf-stage" id="nigfilm-player-section">
      <div className="nf-stage-frame">
        {mode === "trailer" ? (
          <>
            <iframe
              ref={trailerRef}
              src={withAutoplay(trailerUrl)}
              title={`${movie.title} trailer`}
              allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
              allowFullScreen
            />
            <button type="button" className="nf-stage-skip" onClick={() => setMode("locked")}>
              {NfIcon.lock}
              <span>{isHausa ? "Buɗe film" : "Unlock film"}</span>
            </button>
          </>
        ) : (
          <>
            <img className="nf-stage-backdrop" src={posterUrl} alt="" onError={handlePosterError} />
            <div className="nf-stage-shade" />
            {mode === "locked" ? (
              <div className="nf-stage-lock" role="dialog" aria-label={isHausa ? "Buɗe film" : "Unlock film"}>
                <span className="nf-stage-lock-icon">{NfIcon.lock}</span>
                <h3>{isHausa ? "Buɗe film don ci gaba da kallo" : "Unlock to keep watching"}</h3>
                <p>
                  {isHausa
                    ? "Saya cikakken film ko kunna VIP domin kallo babu tsayawa."
                    : "Buy the full film or get VIP to watch without limits."}
                </p>
                <div className="nf-stage-lock-actions">
                  <button type="button" className="nf-btn nf-btn-gold" disabled={paymentLoading} onClick={onBuy}>
                    {NfIcon.card}
                    <span>
                      {paymentLoading
                        ? isHausa ? "Ana buɗewa..." : "Opening..."
                        : `${isHausa ? "Saya" : "Buy"} ${priceLabel || ""}`.trim()}
                    </span>
                  </button>
                  <button type="button" className="nf-btn nf-btn-ghost-gold" onClick={onVip}>
                    {NfIcon.crown}
                    <span>{isHausa ? "Sami VIP" : "Get VIP"}</span>
                  </button>
                </div>
                {trailerUrl && (
                  <button type="button" className="nf-stage-replay" onClick={() => setMode("trailer")}>
                    {isHausa ? "Sake kallon trailer" : "Replay trailer"}
                  </button>
                )}
              </div>
            ) : (
              <button type="button" className="nf-stage-play" onClick={handlePlay} aria-label="Play">
                <span className="nf-stage-play-circle">{NfIcon.play}</span>
                <span className="nf-stage-play-label">
                  {canWatch ? (isHausa ? "Kalla" : "Play") : trailerUrl ? (isHausa ? "Kalli trailer" : "Play trailer") : (isHausa ? "Kalla" : "Play")}
                </span>
              </button>
            )}
          </>
        )}
        <button type="button" className="nf-stage-back" onClick={onBack} aria-label={isHausa ? "Koma baya" : "Go back"}>
          {NfIcon.back}
        </button>
        {badge && <span className={`nf-stage-badge nf-stage-badge-${badge.tone}`}>{badge.label}</span>}
        {mode !== "trailer" && trailerUrl && !canWatch && mode !== "locked" && (
          <span className="nf-stage-tag">TRAILER</span>
        )}
      </div>
    </section>
  );
}

const SAVED_FILMS_KEY = "nigfilm_saved_films";

function readSavedFilms() {
  try {
    const list = JSON.parse(localStorage.getItem(SAVED_FILMS_KEY) || "[]");
    return Array.isArray(list) ? list.map(Number) : [];
  } catch {
    return [];
  }
}

function FilmActionTiles({ movie, language, canDownload, onDownload, onLocked }) {
  const [saved, setSaved] = useState(() => readSavedFilms().includes(Number(movie.id)));
  const [toast, setToast] = useState("");
  const isHausa = language === "HAUSA";

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(""), 2200);
    return () => clearTimeout(timer);
  }, [toast]);

  function toggleSave() {
    const list = readSavedFilms();
    const id = Number(movie.id);
    const next = list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
    try {
      localStorage.setItem(SAVED_FILMS_KEY, JSON.stringify(next));
    } catch {
      // Storage unavailable; keep the in-memory state.
    }
    const nowSaved = next.includes(id);
    setSaved(nowSaved);
    setToast(nowSaved ? (isHausa ? "An ajiye film" : "Saved") : (isHausa ? "An cire film" : "Removed"));
  }

  async function share() {
    const url = window.location.href;
    const data = { title: movie.title, text: `${movie.title} — NIGFILM`, url };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
    } catch (error) {
      if (error?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setToast(isHausa ? "An kwafi link" : "Link copied");
    } catch {
      window.prompt(isHausa ? "Kwafi link:" : "Copy link:", url);
    }
  }

  return (
    <div className="nf-tiles">
      <button type="button" className={`nf-tile ${saved ? "is-on" : ""}`} onClick={toggleSave} aria-pressed={saved}>
        {saved ? NfIcon.heartFill : NfIcon.heart}
        <span>{saved ? (isHausa ? "An ajiye" : "Saved") : (isHausa ? "Ajiye" : "Save")}</span>
      </button>
      <button type="button" className="nf-tile" onClick={share}>
        {NfIcon.share}
        <span>{isHausa ? "Raba" : "Share"}</span>
      </button>
      <button
        type="button"
        className={`nf-tile ${canDownload ? "" : "is-locked"}`}
        onClick={canDownload ? onDownload : onLocked}
      >
        {NfIcon.download}
        <span>{isHausa ? "Sauke" : "Download"}</span>
      </button>
      {toast && <div className="nf-toast" role="status">{toast}</div>}
    </div>
  );
}
