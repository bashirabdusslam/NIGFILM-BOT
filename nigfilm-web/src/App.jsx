import { AppUpdatePrompt } from "./AppUpdate";
import { AdBreakOverlay, useInterstitialBreaks } from "./InterstitialBreaks";
import { isAdMobSupported, loadAdConfig } from "./admob";
import { AdminNotifications, PushBanner, PushPreference, stopAndroidPush, useAndroidPush } from "./PushNotifications";
import AdminTransactions from "./AdminTransactions";
import { ManualPaymentButton, ManualPaymentAdmin, ManualPaymentHistory } from "./ManualPayments";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import * as tus from "tus-js-client";
import { setUploadConfig, startFileUpload, startLinkUpload, subscribeUploads } from "./uploadManager";
import "./App.css";
import { Icon } from "./Icons";
import AdminCategories from "./AdminCategories";
import AdminAds from "./AdminAds";
import FilmComments from "./FilmComments";
import { DEFAULT_CATEGORIES, categoryIconName, filmMatchesCategory, normalizeCategories } from "./categories";

// =====================================================
// CONFIG
// =====================================================

const API_URL =
  globalThis.__NIGFILM_CONFIG__?.API_URL ||
  import.meta.env.VITE_API_URL ||
   "https://nigfilm-bot.onrender.com";
setUploadConfig({
  apiUrl: API_URL,
  getToken: () => localStorage.getItem("nigfilm_session_token") || "",
});
// Guest (bako): na'urar tana da ID na boye. Idan an goge app, ID din yana gogewa.
function isNativeApp() {
  return Boolean(window.Capacitor?.isNativePlatform?.());
}

function getGuestDeviceId() {
  let id = localStorage.getItem("nigfilm_device_id") || "";
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(id)) {
    const bytes = new Uint8Array(16);
    (globalThis.crypto || window.crypto).getRandomValues(bytes);
    id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("nigfilm_device_id", id);
  }
  return id;
}

function isGuestAccount(account) {
  return Boolean(account?.isGuest) || String(account?.phone || "").toLowerCase().startsWith("guest-");
}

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

  const isGuest = isGuestAccount(user);

  const [guestAuthOpen, setGuestAuthOpen] =
    useState(false);

  const [guestBannerHidden, setGuestBannerHidden] =
    useState(false);

  const guestCreatingRef = useRef(false);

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

const [downloadingFilmId, setDownloadingFilmId] =
  useState(null);
const [downloadNotice, setDownloadNotice] =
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

// Add Film: video source ("file" from device or "link" = Bunny fetch) + optional poster
const [adminNewVideoMode, setAdminNewVideoMode] =
  useState("file");
const [adminNewVideoFile, setAdminNewVideoFile] =
  useState(null);
const [adminNewVideoUrl, setAdminNewVideoUrl] =
  useState("");
const [adminNewPosterFile, setAdminNewPosterFile] =
  useState(null);
const adminNewPosterPreview = useMemo(
  () => (adminNewPosterFile ? URL.createObjectURL(adminNewPosterFile) : ""),
  [adminNewPosterFile]
);
useEffect(() => () => { if (adminNewPosterPreview) URL.revokeObjectURL(adminNewPosterPreview); }, [adminNewPosterPreview]);
const [adminEditPosterFile, setAdminEditPosterFile] = useState(null);
const [adminPosterSaving, setAdminPosterSaving] = useState(false);

// Sends a poster image for a film; returns { ok, message, film }.
async function uploadFilmPoster(filmId, file) {
  // Read the image first so an unreadable file gives a clear message instead of "Failed to fetch".
  let bytes;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    return { ok: false, message: "Ba a iya karanta hoton ba. Sake zaɓar poster ɗin.", film: null };
  }
  const response = await fetch(`${API_URL}/api/admin/films/${filmId}/poster`, {
    method: "POST",
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      Authorization: `Bearer ${getSessionToken()}`,
    },
    body: bytes,
  });
  const data = await readJson(response);
  const film = data?.film
    ? { ...data.film, id: Number(data.film.id), posterUrl: data.film.posterUrl && !String(data.film.posterUrl).startsWith("/api/films/")
        ? data.film.posterUrl
        : `/api/films/${data.film.id}/poster?v=${Date.now()}` }
    : null;
  return { ok: response.ok, message: data?.message || (response.ok ? "An saka poster." : "An kasa saka poster."), film };
}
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

  const videoUrl = adminNewVideoUrl.trim();

  if (adminNewVideoMode === "link" && videoUrl && !/^https?:\/\/\S+$/i.test(videoUrl)) {
    setAdminCreateError("Link na video bai dace ba. Ya fara da https://");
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

    const createdFilm = data?.film;
    const notes = ["✅ An kirkiri film cikin nasara."];

    // Poster (optional)
    if (createdFilm?.id && adminNewPosterFile) {
      try {
        const poster = await uploadFilmPoster(createdFilm.id, adminNewPosterFile);
        notes.push(poster.ok ? "🖼️ An saka poster." : `⚠️ Poster: ${poster.message} (Za ka iya sake saka shi a Manage Films → Edit.)`);
      } catch {
        notes.push("⚠️ An kasa saka poster. Za ka iya sake gwadawa daga baya.");
      }
    }

    // Video: from device (resumable upload in background) or from link (Bunny fetch)
    if (createdFilm?.id && adminNewVideoMode === "file" && adminNewVideoFile) {
      startFileUpload({
        apiUrl: API_URL,
        getToken: getSessionToken,
        filmId: createdFilm.id,
        title: createdFilm.title,
        file: adminNewVideoFile,
      });
      notes.push("⬆️ Upload ya fara. Zai ci gaba ko ka bar wannan shafi — duba ƙasan dama.");
    } else if (createdFilm?.id && adminNewVideoMode === "link" && videoUrl) {
      try {
        await startLinkUpload({
          apiUrl: API_URL,
          getToken: getSessionToken,
          filmId: createdFilm.id,
          title: createdFilm.title,
          url: videoUrl,
        });
        notes.push("🔗 Ana jawo video daga link… Bunny zai yi encoding bayan haka.");
      } catch (linkError) {
        notes.push(`⚠️ Video daga link: ${linkError?.message || "bai yi nasara ba"}. Za ka iya sake gwadawa a Bunny Video Upload.`);
      }
    } else {
      notes.push("Ba a saka video ba tukuna. Je Bunny Video Upload don saka shi.");
    }

    setAdminCreateSuccess(notes.join(" "));
    setAdminNewVideoFile(null);
    setAdminNewVideoUrl("");
    setAdminNewPosterFile(null);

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
const backStateRef = useRef({});
backStateRef.current = { page, language, user, publicPage };
useEffect(() => {
  // Registered once: re-registering on every page change left stale listeners
  // behind (addListener is async), so an old "home" listener asked to exit.
  let lastBackPress = 0;
  let removed = false;
  let handle;

  CapacitorApp.addListener("backButton", () => {
    const { page: currentPage, language: lang, user: currentUser, publicPage: currentPublic } = backStateRef.current;

    // An open bottom sheet (e.g. Comments) closes first.
    if (typeof window.__nfCloseSheet === "function") {
      window.__nfCloseSheet();
      return;
    }

    if (!currentUser && currentPublic && currentPublic !== "landing") {
      setAuthError("");
      setPublicPage("landing");
      return;
    }

    if (currentPage && currentPage !== "home") {
      if (window.history.state?.nigfilm) {
        window.history.back();
      } else {
        setSelectedFilm(null);
        setPage("home");
        window.history.replaceState({ nigfilm: true, page: "home", filmId: null }, "", window.location.href);
      }
      return;
    }

    const now = Date.now();
    if (now - lastBackPress < 2000) {
      CapacitorApp.exitApp();
      return;
    }
    lastBackPress = now;
    showExitHint(lang === "HAUSA" ? "Sake danna Back domin fita." : "Press Back again to exit.");
  }).then((h) => {
    if (removed) h.remove(); else handle = h;
  }).catch(() => {});

  return () => {
    removed = true;
    handle?.remove();
  };
}, []);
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

  // Categories are managed by the admin and stored on the server.
  const [categories, setCategories] =
    useState(DEFAULT_CATEGORIES);

  const applyCategories = useCallback((list) => {
    const clean = normalizeCategories(list);
    if (clean) setCategories(clean);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_URL}/api/categories`, { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data?.success) applyCategories(data.categories);
      })
      .catch(() => {
        // Keep the built-in categories if the server is unreachable.
      });
    return () => controller.abort();
  }, [applyCategories]);

  useEffect(() => {
    const names = categories.map((item) => item.name);
    if (names.length && !names.includes(adminNewCategory)) {
      setAdminNewCategory(names[0]);
    }
  }, [categories, adminNewCategory]);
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

  // Website: "Watch Free with Ads" uses My Ads (house ads) when the admin
  // has at least one active; otherwise the web keeps "Watch 5 Ads".
  const [webHouseAdsOn, setWebHouseAdsOn] = useState(false);

  useEffect(() => {
    if (isAdMobSupported()) return undefined;
    let cancelled = false;
    const check = () =>
      loadAdConfig(API_URL).then((config) => {
        if (!cancelled) {
          setWebHouseAdsOn(
            Array.isArray(config?.houseAds) && config.houseAds.length > 0
          );
        }
      });
    check();
    const timer = setInterval(check, 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  // Android app: films the viewer chose to watch free with AdMob ads
  // (from "Watch Options" -> "Watch free with ads").
  const [
    adFreeChoiceIds,
    setAdFreeChoiceIds,
  ] = useState(() => new Set());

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

  // Bunny page: "file" (device upload) or "link" (Bunny fetch from URL)
  const [adminVideoMode, setAdminVideoMode] =
    useState("file");
  const [adminVideoUrl, setAdminVideoUrl] =
    useState("");
  const [uploadJobId, setUploadJobId] =
    useState(null);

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
      page === "premium"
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
        if (window.__nfScrollToComments === filmId) {
          window.__nfScrollToComments = null;
          setTimeout(() => document.getElementById("film-comments")?.scrollIntoView({ behavior: "smooth", block: "start" }), 600);
        }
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

              ...(isGuest && getSessionToken()
                ? { guestToken: getSessionToken() }
                : {}),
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

      setGuestAuthOpen(false);
      setPublicPage("landing");

      setPassword("");

      setPage("home");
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

              ...(isGuest && getSessionToken()
                ? { guestToken: getSessionToken() }
                : {}),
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

      setGuestAuthOpen(false);
      setPublicPage("landing");

      setPassword("");

      setPage("home");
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

  function logout(options = {}) {
    const reopenAsGuest = isNativeApp() && options?.guest !== false;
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

    if (reopenAsGuest) {
      void ensureGuest({
        openAuth: options?.openAuth !== false,
        message: typeof options?.message === "string" ? options.message : "",
      });
    }
  }

  // ===================================================
  // GUEST (BAKO) - kallo/siyayya ba tare da account ba
  // ===================================================

  async function ensureGuest({ openAuth = false, message = "" } = {}) {
    if (guestCreatingRef.current) return;
    guestCreatingRef.current = true;
    try {
      const response = await fetch(`${API_URL}/api/auth/guest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId: getGuestDeviceId() }),
      });
      const data = await readJson(response);
      if (!response.ok || !data?.user?.id || !data?.session?.token) {
        throw new Error(data?.message || "Guest bai yi nasara ba.");
      }
      const guestUser = { ...data.user, isGuest: true };
      localStorage.setItem("nigfilm_user", JSON.stringify(guestUser));
      localStorage.setItem("nigfilm_session_token", data.session.token);
      setUser(guestUser);
      if (openAuth) {
        setAuthMode("login");
        setGuestAuthOpen(true);
        setPublicPage("auth");
      }
      if (message) setAuthError(message);
    } catch (error) {
      console.error("GUEST ERROR:", error);
      if (message) {
        setAuthMode("login");
        setPublicPage("auth");
        setAuthError(message);
      }
    } finally {
      guestCreatingRef.current = false;
    }
  }

  function openGuestAuth(mode = "register") {
    setAuthMode(mode);
    setAuthError("");
    setGuestAuthOpen(true);
    setPublicPage("auth");
  }

  // App ya bude ba tare da login ba: a kirkiri guest a boye.
  useEffect(() => {
    if (!isNativeApp()) return;
    if (user || getSessionToken()) return;
    void ensureGuest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (publicPage !== "auth" && guestAuthOpen) setGuestAuthOpen(false);
  }, [publicPage, guestAuthOpen]);

  // Account daya, waya daya: idan server ya dawo da 401, an shiga a wata waya.
  const sessionLostRef = useRef(null);
  sessionLostRef.current = () => {
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem("nigfilm_user") || "null");
    } catch {
      saved = null;
    }
    if (isGuestAccount(saved)) {
      localStorage.removeItem("nigfilm_user");
      localStorage.removeItem("nigfilm_session_token");
      setUser(null);
      if (isNativeApp()) void ensureGuest();
      return;
    }
    const message =
      language === "HAUSA"
        ? "An shiga account dinka a wata waya. Ka sake shiga."
        : "Your account was signed in on another phone. Please sign in again.";
    logout({ openAuth: true, message });
    setAuthMode("login");
    setAuthError(message);
    setPublicPage("auth");
  };

  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    let checking = false;

    function authHeaderOf(init) {
      const headers = init?.headers;
      if (!headers) return "";
      if (typeof headers.get === "function") return headers.get("Authorization") || "";
      return headers.Authorization || headers.authorization || "";
    }

    async function verifySession() {
      const token = localStorage.getItem("nigfilm_session_token") || "";
      if (!token || checking) return;
      checking = true;
      try {
        const response = await originalFetch(`${API_URL}/api/auth/session`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (
          response.status === 401 &&
          token === (localStorage.getItem("nigfilm_session_token") || "")
        ) {
          sessionLostRef.current?.();
        }
      } catch {
        // babu internet: kada a fitar da shi
      } finally {
        checking = false;
      }
    }

    window.fetch = async (input, init) => {
      const response = await originalFetch(input, init);
      try {
        const url = typeof input === "string" ? input : input?.url || "";
        const token = localStorage.getItem("nigfilm_session_token") || "";
        if (
          response.status === 401 &&
          token &&
          url.startsWith(API_URL) &&
          !url.includes("/api/auth/session") &&
          authHeaderOf(init) === `Bearer ${token}`
        ) {
          void verifySession();
        }
      } catch {
        // ignore
      }
      return response;
    };

    void verifySession();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void verifySession();
    }, 2 * 60 * 1000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void verifySession();
    };
    document.addEventListener("visibilitychange", onVisible);
    let resumeHandle = null;
    try {
      const maybe = CapacitorApp.addListener("resume", () => void verifySession());
      Promise.resolve(maybe).then((h) => { resumeHandle = h; }).catch(() => {});
    } catch {
      // ba native ba
    }

    return () => {
      window.fetch = originalFetch;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      resumeHandle?.remove?.();
    };
  }, []);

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

    if (downloadingFilmId) {
      return;
    }

    setVideoError("");
    setDownloadNotice("");

    const isNativeApp = Boolean(
      window.Capacitor?.isNativePlatform?.()
    );

    let downloadUrl =
      `${API_URL}/api/web/movies/` +
      `${film.id}/download` +
      `?webUserId=${user.id}&format=json`;

    setDownloadingFilmId(film.id);

    try {
      if (film.hiddenFromCatalog) {
        const ticketResponse = await fetch(`${API_URL}/api/web/movies/${film.id}/download-ticket`, {
          method: "POST",
          headers: { Authorization: `Bearer ${getSessionToken()}` },
        });
        const ticketData = await readJson(ticketResponse);
        if (!ticketResponse.ok || !ticketData?.ticket) throw new Error(ticketData?.message || "An kasa shirya download.");
        downloadUrl += `&ticket=${encodeURIComponent(ticketData.ticket)}`;
      }

      const response = await fetch(downloadUrl, {
        headers: { Authorization: `Bearer ${getSessionToken()}` },
        cache: "no-store",
      });
      const data = await readJson(response);

      const fileUrl = data?.downloadUrl || data?.url;

      if (!response.ok || !fileUrl) {
        throw new Error(data?.message || "An kasa shirya download.");
      }

      if (isNativeApp) {
        // Android app: hand the link to the phone's browser (Chrome),
        // which downloads it (server sends "Content-Disposition:
        // attachment"), so progress shows in Chrome's Downloads.
        window.location.href = fileUrl;
      } else {
        // Web: the attachment header makes the browser save the file
        // and stay on this page (Chrome shows it in Downloads; iPhone
        // Safari asks "Download?" and saves it to Files).
        const link = document.createElement("a");
        link.href = fileUrl;
        link.download = data?.filename || "";
        link.rel = "noopener";
        link.style.display = "none";
        document.body.appendChild(link);
        link.click();
        link.remove();
      }

      setVideoError("");
      setDownloadNotice(
        language === "HAUSA"
          ? (isNativeApp ? "Download ya fara a Chrome. Duba Downloads na Chrome." : "Download ya fara. Duba Downloads a wayarka.")
          : (isNativeApp ? "Download started in Chrome. Check Chrome's Downloads." : "Download started. Check your phone's Downloads.")
      );
      window.setTimeout(() => setDownloadNotice(""), 10000);
    } catch (error) {
      setVideoError(
        error?.message === "Failed to fetch"
          ? "An kasa haɗuwa da server. Duba internet ka sake gwadawa."
          : error?.message || "An kasa shirya download."
      );
    } finally {
      setDownloadingFilmId(null);
    }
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

          // Replace uploads into the film's existing Bunny video ID, so a missing
          // upload-complete route (404) means nothing needs updating.
          if (!completeResponse.ok && completeResponse.status !== 404) {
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

  function adminFilmTitle(filmId) {
    return films.find((film) => Number(film.id) === Number(filmId))?.title || "";
  }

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

    setUploadError("");
    setUploadSuccess("");
    setUploadProgress(0);
    setUploading(true);

    // Resumable tus upload, managed outside this page so it keeps going
    // while the admin moves around the app (see uploadManager.js).
    const jobId = await startFileUpload({
      apiUrl: API_URL,
      getToken: getSessionToken,
      filmId,
      title: adminFilmTitle(filmId) || adminVideoFile.name,
      file: adminVideoFile,
    });

    setUploadJobId(jobId);
  }

  // ===================================================
  // ADMIN - VIDEO FROM LINK (Bunny fetch)
  // ===================================================

  async function fetchFilmFromLink() {
    const filmId = Number(adminFilmId);
    const url = adminVideoUrl.trim();

    if (!Number.isInteger(filmId) || filmId <= 0) {
      setUploadError("Ka zaɓi film da farko.");
      return;
    }

    if (!/^https?:\/\/\S+$/i.test(url)) {
      setUploadError("Ka saka link na video mai kyau (https://...).");
      return;
    }

    const run = async (replace) => {
      const { id } = await startLinkUpload({
        apiUrl: API_URL,
        getToken: getSessionToken,
        filmId,
        title: adminFilmTitle(filmId) || `Film #${filmId}`,
        url,
        replace,
      });
      setUploadJobId(id);
      setUploadSuccess("🔗 Ana jawo video daga link… Bunny zai yi encoding bayan haka.");
      setAdminVideoUrl("");
      loadBunnyStatus(filmId);
    };

    try {
      setUploading(true);
      setUploadError("");
      setUploadSuccess("Ana jawo video daga link…");
      await run(false);
    } catch (error) {
      if (error?.status === 409 && error?.data?.needsReplace) {
        const confirmed = window.confirm(
          `"${adminFilmTitle(filmId)}" yana da video tuni.\n\nKana son maye gurbinsa da video daga wannan link?`
        );
        if (confirmed) {
          try {
            await run(true);
          } catch (replaceError) {
            setUploadSuccess("");
            setUploadError(replaceError?.message || "An kasa jawo video daga link.");
          }
        } else {
          setUploadSuccess("");
        }
      } else {
        setUploadSuccess("");
        setUploadError(error?.message || "An kasa jawo video daga link.");
      }
    } finally {
      setUploading(false);
    }
  }

  // Mirror the background upload job into this page's progress UI.
  useEffect(() => {
    if (!uploadJobId) return undefined;
    let announced = false;
    return subscribeUploads((jobs) => {
      const job = jobs.find((item) => item.id === uploadJobId);
      if (!job) {
        setUploading(false);
        return;
      }
      if (job.kind === "file") {
        setUploading(["preparing", "uploading", "retrying"].includes(job.status));
        setUploadProgress(Number(job.progress || 0));
        if (job.status === "error" || job.status === "paused") {
          setUploadError(job.message?.replace(/^❌\s*/, "") || "Upload ya tsaya.");
        } else {
          setUploadError("");
        }
      }
      if (!announced && ["encoding", "fetching", "ready"].includes(job.status) && (job.kind === "link" || job.progress >= 100)) {
        announced = true;
        if (job.kind === "file") {
          setUploadSuccess(`✅ "${job.title}" ya shiga Bunny Stream. Bunny zai fara transcoding.`);
          setAdminVideoFile(null);
        }
        loadBunnyStatus(job.filmId);
      }
      if (job.status === "ready") loadBunnyStatus(job.filmId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadJobId]);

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
  setAdminEditPosterFile(null);
  setAdminManageError("");
  setAdminManageSuccess("");
}

  async function saveAdminFilmPoster() {
    if (!adminEditingFilm?.id || !adminEditPosterFile) {
      setAdminManageError("Zaɓi hoton poster tukuna.");
      return;
    }
    try {
      setAdminPosterSaving(true);
      setAdminManageError("");
      setAdminManageSuccess("");
      const result = await uploadFilmPoster(adminEditingFilm.id, adminEditPosterFile);
      if (!result.ok) throw new Error(result.message);
      if (result.film) {
        const merge = (film) => (Number(film.id) === Number(result.film.id) ? { ...film, ...result.film } : film);
        setFilms((current) => current.map(merge));
        setAdminCatalogFilms((current) => current.map(merge));
        setAdminEditingFilm((current) => (current ? { ...current, ...result.film } : current));
      }
      setAdminEditPosterFile(null);
      setAdminManageSuccess("🖼️ An saka poster.");
    } catch (error) {
      setAdminManageError(error?.message || "An kasa saka poster.");
    } finally {
      setAdminPosterSaving(false);
    }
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
    setAdminEditPosterFile(null);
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
        !trailerStatus?.enabled;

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

          const selectedCategory =
            activeCategory === "All"
              ? null
              : categories.find(
                  (item) => item.name === activeCategory
                );

          const matchesCategory =
            filmMatchesCategory(
              film,
              selectedCategory
            );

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
      categories,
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

  if ((!user || (isGuest && guestAuthOpen) || (browserBuy && !getSessionToken())) && publicPage === "auth") {
    const leaveAuth = (then) => () => {
      setAuthError("");
      setPublicPage("landing");
      then?.();
    };
    return (
      <div className="auth-page">
        <div className="auth-card">
          <button
            type="button"
            className="auth-back-home"
            onClick={() => {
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
            <Icon name="arrowLeft" /> Back to Movies
          </button>

          <div className="auth-logo">
            NIG<span>FILM</span>
          </div>

          <p className="auth-subtitle">
            Fina-finai a hannunka.
          </p>

          {isGuest && guestAuthOpen && (
            <div className="movie-security-note" style={{ marginBottom: "12px" }}>
              <Icon name="shield" />{" "}
              {language === "HAUSA"
                ? "Duk abinda ka saya ko Premium da ka biya ba tare da account ba, za a hada shi da account dinka idan ka shiga ko ka kirkira."
                : "Anything you bought or Premium you paid for without an account will move to your account when you sign in or register."}
            </div>
          )}

          <div className="auth-switch">
            <button
              type="button"
              className={
                authMode === "register"
                  ? "active"
                  : ""
              }
              onClick={() => {
                setAuthMode("register");
                setAuthError("");
              }}
            >
              Register
            </button>

            <button
              type="button"
              className={
                authMode === "login"
                  ? "active"
                  : ""
              }
              onClick={() => {
                setAuthMode("login");
                setAuthError("");
              }}
            >
              Login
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
            {showResetPassword
              ? <Icon name="eyeOff" />
              : <Icon name="eye" />}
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
        <Icon name="arrowLeft" /> Back to Login
      </button>
    </p>
  </form>
) : authMode === "register" ? (
            <form
              className="auth-form"
              onSubmit={handleRegister}
            >
              <h2>Create Account</h2>

              <p>
                Ƙirƙiri account domin kallon
                fina-finai da samun cikakken damar
                NIGFILM.
              </p>

              <label>
                Full Name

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
                Phone Number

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
                  {showPassword ? <Icon name="eyeOff" /> : <Icon name="eye" />}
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
                  : "Create Account"}
              </button>

              <p className="auth-bottom-text">
                Kana da account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                  }}
                >
                  Login
                </button>
              </p>
            </form>
          ) : (
            <form
              className="auth-form"
              onSubmit={handleLogin}
            >
              <h2>Welcome Back</h2>

              <p>
                Shiga NIGFILM account ɗinka.
              </p>

              <label>
                Phone Number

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
                  {showPassword ? <Icon name="eyeOff" /> : <Icon name="eye" />}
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
                  ? "Ana shiga..."
                  : "Login"}
              </button>

              <p className="auth-bottom-text"><button type="button" className="forgot-password-link" onClick={() => { setForgotPhone(phone); setForgotStep("request"); setForgotError(""); setForgotSuccess(""); setAuthMode("forgot"); }}>Forgot Password?</button></p>
<p className="auth-bottom-text">
                Ba ka da account?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("register");
                    setAuthError("");
                  }}
                >
                  Register
                </button>
              </p>
            </form>
          )}
        </div>
        <BottomNav
          page="profile"
          goHome={leaveAuth(() => { setPage("home"); window.history.replaceState({ nigfilm: true, page: "home", filmId: null }, "", window.location.href); })}
          goSearch={leaveAuth(goSearch)}
          goAllMovies={leaveAuth(goAllMovies)}
          loadMyMovies={() => {}}
          openProfile={() => {}}
        />
      </div>
    );
  }
// ===================================================
  // COMMON HEADER
  // ===================================================

  const appHeader = (
    <header className="header">
      <div>
        <p className="welcome">
          {timeGreeting()}
{user?.fullName ? `, ${user.fullName}` : ""}
        </p>

        <div className="brand">
 

  <h1>
    NIG<span>FILM</span>
  </h1>
</div>
      </div>

      {isGuest && !guestBannerHidden && (
        <div
          className="movie-security-note"
          style={{ flexBasis: "100%", order: 3, display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap", marginTop: "8px", fontSize: "12px" }}
        >
          <span style={{ flex: "1 1 200px" }}>
            {language === "HAUSA"
              ? "Babu account: idan ka goge app ko ka canza waya, za ka rasa abinda ka saya."
              : "No account: deleting the app or changing phones loses your purchases."}
          </span>
          <button type="button" className="secondary-button" style={{ minHeight: "32px", padding: "4px 10px" }} onClick={() => openGuestAuth("register")}>
            {language === "HAUSA" ? "Kirkiri Account" : "Create Account"}
          </button>
          <button type="button" className="mini-control" aria-label="Close" onClick={() => setGuestBannerHidden(true)}>
            <Icon name="check" />
          </button>
        </div>
      )}

      <div className="header-actions">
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
          className="mini-control"
          title={t("theme")}
          onClick={() =>
            setTheme((current) =>
              current === "BLACK_GOLD" ? "WHITE_GOLD" : "BLACK_GOLD"
            )
          }
        >
          {theme === "BLACK_GOLD" ? <Icon name="moon" /> : <Icon name="sun" />}
        </button>

        <button
          type="button"
          className="profile"
          title={t("profile")}
          onClick={() => {
  if (!requireAuth("login")) return;
  openProfile();
}}
        >
          <Icon name="user" />
        </button>
      </div>
    </header>
  );
  const header = <>{appHeader}<PushBanner push={push} language={language} /><AppUpdatePrompt apiUrl={API_URL} language={language} /></>;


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

    // Debug test APK only (VITE_DEBUG_FREE_WATCH=true in the CI debug build):
    // skip the old 5-ads gate so the AdMob interstitials can be tested.
    const debugFreeWatch =
      String(import.meta.env.VITE_DEBUG_FREE_WATCH || "") === "true";

    // Android app: free viewers watch straight away with an AdMob
    // interstitial before the film and every 5 minutes of playback
    // (replaces the old "watch 5 ads" unlock inside the app; the web
    // keeps the old unlock).
    // Only once we know the viewer did not buy and has no Premium, so a
    // free viewer can never slip in without ads while status is loading.
    const appAdsMode =
      isAdMobSupported() || debugFreeWatch || webHouseAdsOn;

    // Free-with-ads starts only after the viewer picks it in Watch Options.
    const freeWithAds =
      appAdsMode &&
      adFreeChoiceIds.has(Number(selectedFilm.id)) &&
      !myMoviesLoading &&
      premiumStatus !== null &&
      !premiumLoading;

    const canWatchMovie =
      purchased ||
      (!selectedFilm.hiddenFromCatalog &&
        (hasPremium || hasAdUnlock || freeWithAds));

    // Watching free with ads only: keep "Watch Options" open so the
    // viewer can still buy or get Premium any time to stop the ads.
    const adsOnlyAccess =
      freeWithAds &&
      !purchased &&
      !hasPremium &&
      !hasAdUnlock;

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

    // AdMob interstitials: Android app + free viewer only.
    // Bought this film -> no ads. Active Premium -> no ads.
    // premiumStatus === null means "not known yet" -> no ads (never risk
    // showing ads to a paying Premium user).
    const showInterstitialAds =
      (isAdMobSupported()
        ? canWatchMovie
        : webHouseAdsOn && freeWithAds) &&
      !purchased &&
      !myMoviesLoading &&
      premiumStatus !== null &&
      !premiumLoading &&
      !hasPremium;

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

        <main className="movie-details" style={{ paddingTop: "10px" }}>
          <section
            style={{
              position: "relative",
              width: "100%",
              minHeight: "420px",
              borderRadius: "24px",
              overflow: "hidden",
              background: "linear-gradient(180deg, rgba(0,0,0,.05), rgba(0,0,0,.92))",
              border: "1px solid rgba(212,175,55,.16)",
              boxShadow: "0 18px 50px rgba(0,0,0,.28)",
            }}
          >
            <img
              src={posterSrc(movie)}
              alt={movie.title}
              onError={handlePosterError}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
              }}
            />

            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(180deg, rgba(0,0,0,.16) 0%, rgba(0,0,0,.36) 42%, rgba(0,0,0,.96) 100%)",
              }}
            />

            <button
              type="button"
              onClick={goBack}
              aria-label={language === "HAUSA" ? "Koma baya" : "Go back"}
              style={{
                position: "absolute",
                top: "14px",
                left: "14px",
                zIndex: 2,
                width: "42px",
                height: "42px",
                borderRadius: "50%",
                border: "1px solid rgba(255,255,255,.18)",
                background: "rgba(10,10,10,.62)",
                color: "#fff",
                fontSize: "21px",
                cursor: "pointer",
                backdropFilter: "blur(10px)",
              }}
            >
              <Icon name="arrowLeft" />
            </button>

            <div
              style={{
                position: "absolute",
                top: "14px",
                right: "14px",
                zIndex: 2,
              }}
            >
              <span
                style={{
                  padding: "7px 10px",
                  borderRadius: "999px",
                  background: purchased
                    ? "rgba(38,166,91,.90)"
                    : hasPremium
                      ? "rgba(212,175,55,.94)"
                      : hasAdUnlock
                        ? "rgba(37,99,235,.90)"
                        : "rgba(15,15,15,.72)",
                  color: hasPremium ? "#111" : "#fff",
                  fontSize: "11px",
                  fontWeight: 900,
                  letterSpacing: ".4px",
                  backdropFilter: "blur(8px)",
                }}
              >
                {purchased
                  ? "OWNED"
                  : hasPremium
                    ? "PREMIUM"
                    : hasAdUnlock
                      ? "UNLOCKED"
                      : "ACCESS"}
              </span>
            </div>

            <div
              style={{
                position: "relative",
                zIndex: 1,
                minHeight: "420px",
                display: "flex",
                flexDirection: "column",
                justifyContent: "flex-end",
                padding: "120px 18px 20px",
                color: "#fff",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "8px",
                  marginBottom: "10px",
                }}
              >
                <span
                  style={{
                    padding: "6px 9px",
                    borderRadius: "999px",
                    background: "rgba(255,255,255,.12)",
                    border: "1px solid rgba(255,255,255,.14)",
                    fontSize: "11px",
                    fontWeight: 800,
                    backdropFilter: "blur(8px)",
                  }}
                >
                  <Icon name="clapper" /> {movie.category || "Movie"}
                </span>

                {purchased && (
                  <span
                    style={{
                      padding: "6px 9px",
                      borderRadius: "999px",
                      background: "rgba(38,166,91,.18)",
                      border: "1px solid rgba(38,166,91,.34)",
                      fontSize: "11px",
                      fontWeight: 800,
                    }}
                  >
                    <Icon name="check" /> Purchased
                  </span>
                )}
              </div>

              <h2
                style={{
                  margin: 0,
                  maxWidth: "720px",
                  fontSize: "clamp(28px, 8vw, 44px)",
                  lineHeight: 1.03,
                  letterSpacing: "-.8px",
                  textShadow: "0 3px 16px rgba(0,0,0,.55)",
                }}
              >
                {movie.title}
              </h2>

              <p
                style={{
                  margin: "12px 0 0",
                  maxWidth: "760px",
                  fontSize: "14px",
                  lineHeight: 1.65,
                  color: "rgba(255,255,255,.84)",
                  display: "-webkit-box",
                  WebkitBoxOrient: "vertical",
                  WebkitLineClamp: 4,
                  overflow: "hidden",
                }}
              >
                {movie.description ||
                  "Babu cikakken bayanin wannan film tukuna."}
              </p>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(0,1fr) auto",
                  gap: "10px",
                  marginTop: "18px",
                }}
              >
                <button
                  type="button"
                 onClick={(event) => {
  if (!user) {
    if (!requireAuth("login")) return;
  }

  if (canWatchMovie && !adsOnlyAccess) {
                      document
                        .getElementById("nigfilm-player-section")
                        ?.scrollIntoView({
                          behavior: "smooth",
                          block: "start",
                        });
                      return;
                    }

                    openWatchOptionsAtButton(event);
                  }}
                  style={{
                    minHeight: "48px",
                    border: 0,
                    borderRadius: "13px",
                    background: "var(--gold)",
                    color: "#111",
                    fontWeight: 950,
                    fontSize: "14px",
                    cursor: "pointer",
                  }}
                >
                  <Icon name="play" />{" "}
                  {canWatchMovie && !adsOnlyAccess
                    ? language === "HAUSA"
                      ? "Kalli Yanzu"
                      : "Watch Now"
                    : adsOnlyAccess
                      ? language === "HAUSA"
                        ? "Cire Talla / Saya"
                        : "Remove Ads / Buy"
                    : language === "HAUSA"
                      ? "Zaɓin Kallo"
                      : "Watch Options"}
                </button>

                <button
                  type="button"
                  onClick={openMyMovies}
                  aria-label="My Movies"
                  style={{
                    width: "48px",
                    height: "48px",
                    borderRadius: "13px",
                    border: "1px solid rgba(255,255,255,.16)",
                    background: "rgba(15,15,15,.66)",
                    color: "#fff",
                    fontSize: "19px",
                    cursor: "pointer",
                    backdropFilter: "blur(8px)",
                  }}
                >
                  <Icon name="clapper" />
                </button>
              </div>
            </div>
          </section>

          <section
            style={{
              marginTop: "18px",
              display: "grid",
              gap: "14px",
            }}
          >
            {!canWatchMovie && trailerPlayerUrl(movie) && (
              <div
                className="trailer-panel"
                style={{
                  margin: 0,
                  borderRadius: "18px",
                  overflow: "hidden",
                }}
              >
                <div className="trailer-panel-heading">
                  <span><Icon name="film" /></span>
                  <strong>{t("trailer")}</strong>
                </div>

                <div className="bunny-player trailer-player">
                  <iframe
                    src={trailerPlayerUrl(movie)}
                    title={`${movie.title} trailer`}
                    loading="lazy"
                    allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              </div>
            )}

            <div
              id="nigfilm-player-section"
              style={{
                scrollMarginTop: "90px",
              }}
            >
              {canWatchMovie && playerUrl && (
                <BunnyMoviePlayer
                  src={playerUrl}
                  title={movie.title}
                  filmId={movie.id}
                  userId={user?.id}
                  language={language}
                  onProgressChange={handleWatchProgressChange}
                  adsEnabled={showInterstitialAds}
                />
              )}

              {canWatchMovie && !playerUrl && (
                <div className="movie-security-note">
                  <Icon name="clock" /> Video ɗin wannan film bai shirya a Bunny Stream ba tukuna.
                </div>
              )}
            </div>

            {(videoError || paymentError || adUnlockError) && (
              <div className="auth-error">
                {videoError || paymentError || adUnlockError}
              </div>
            )}

            {adUnlockSuccess && (
              <div className="admin-upload-success">
                {adUnlockSuccess}
              </div>
            )}

            {downloadNotice && !videoError && (
              <div className="download-notice" role="status">
                <Icon name="download" /> {downloadNotice}
              </div>
            )}

            {!purchased &&
              !hasPremium &&
              !hasAdUnlock &&
              !freeWithAds &&
              adUnlockStatus && (
                <div className="movie-security-note">
                  <Icon name="tv" />{" "}
                  {language === "HAUSA"
                    ? `Tallan da aka gama: ${adUnlockStatus.watchedAds || 0}/${adUnlockStatus.requiredAds || 5}`
                    : `Ads completed: ${adUnlockStatus.watchedAds || 0}/${adUnlockStatus.requiredAds || 5}`}
                </div>
              )}

            <div
              style={{
                display: "grid",
                gridTemplateColumns:
                  canWatchMovie && (purchased || hasPremium)
                    ? "1fr 1fr"
                    : "1fr",
                gap: "10px",
              }}
            >
              {canWatchMovie && (purchased || hasPremium) && (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => downloadMovie(movie)}
                  style={{ minHeight: "46px" }}
                >
                  <Icon name="download" />{" "}
                  {downloadingFilmId === movie.id
                    ? language === "HAUSA"
                      ? "Ana shiryawa..."
                      : "Preparing..."
                    : language === "HAUSA"
                      ? "Sauke Film"
                      : "Download"}
                </button>
              )}

              <button
                type="button"
                className="secondary-button"
                onClick={goHome}
                style={{ minHeight: "46px" }}
              >
                <Icon name="film" />{" "}
                {language === "HAUSA"
                  ? "Sauran Films"
                  : "More Movies"}
              </button>
            </div>

            {!purchased && !hasPremium && <ManualPaymentButton apiUrl={API_URL} token={getSessionToken()}
              kind="FILM" filmId={movie.id} onAccess={() => { loadMyMovies(false); loadPremiumStatus(); }} />}

            <div
              style={{
                padding: "13px 14px",
                borderRadius: "14px",
                background:
                  "var(--card-bg, rgba(255,255,255,.04))",
                border:
                  "1px solid var(--border, rgba(212,175,55,.14))",
                fontSize: "12px",
                lineHeight: 1.55,
                opacity: 0.88,
              }}
            >
              {purchased
                ? language === "HAUSA"
                  ? <><Icon name="check" /> Wannan film yana cikin My Movies ɗinka.</>
                  : <><Icon name="check" /> This movie is in your library.</>
                : hasPremium
                  ? language === "HAUSA"
                    ? <><Icon name="crown" /> Premium ɗinka yana aiki.</>
                    : <><Icon name="crown" /> Your Premium access is active.</>
                  : freeWithAds && !hasAdUnlock
                    ? language === "HAUSA"
                      ? <><Icon name="tv" /> Kallo kyauta da talla: talla kafin fim, sannan duk minti 5. Saya ko Premium babu talla.</>
                      : <><Icon name="tv" /> Free with ads: one before the film, then every 5 minutes. Buy or Premium for no ads.</>
                  : hasAdUnlock
                    ? language === "HAUSA"
                      ? <><Icon name="tv" /> An buɗe wannan film ta hanyar talla.</>
                      : <><Icon name="tv" /> This movie is unlocked through ads.</>
                    : language === "HAUSA"
                      ? "Za ka iya saya, amfani da Premium, ko kallon talla 5 domin buɗe film."
                      : "Buy the movie, use Premium, or watch 5 ads to unlock it."}
            </div>
          </section>

          <div id="film-comments" />
          <FilmComments
            apiUrl={API_URL}
            filmId={selectedFilm.id}
            token={user ? getSessionToken() : ""}
            loggedIn={Boolean(user)}
            language={language}
            onLogin={() => requireAuth("login")}
          />

          {relatedMovies.length > 0 && (
            <section
              style={{
                marginTop: "28px",
              }}
            >
              <div className="row-heading">
                <h3>
                  {language === "HAUSA"
                    ? "Makamantan Films"
                    : "More Like This"}
                </h3>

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
                  <Icon name="play" />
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
                {canWatchMovie && !adsOnlyAccess ? (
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
                        <span className="watch-option-icon"><Icon name="play" /></span>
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
                        <span className="watch-option-arrow"><Icon name="chevronRight" /></span>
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
                        <span className="watch-option-icon"><Icon name="download" /></span>
                        <span className="watch-option-copy">
                          <strong>Download Movie</strong>
                          <small>
                            {language === "HAUSA"
                              ? "Sauke film ɗin zuwa na'urarka."
                              : "Download the movie to your device."}
                          </small>
                        </span>
                        <span className="watch-option-arrow"><Icon name="chevronRight" /></span>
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
                      <span className="watch-option-icon"><Icon name="crown" /></span>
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
                      <span className="watch-option-arrow"><Icon name="chevronRight" /></span>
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
                      <span className="watch-option-icon"><Icon name="creditCard" /></span>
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
                      <span className="watch-option-arrow"><Icon name="chevronRight" /></span>
                    </button>
                    <ManualPaymentButton
                      apiUrl={API_URL} token={getSessionToken()}
                      kind="FILM" filmId={movie.id}
                      variant="card"
                      onAccess={() => { loadMyMovies(false); loadPremiumStatus(); }}
                    />
                    <button
                      type="button"
                      className="watch-option-card ads-option"
                      disabled={
                        !appAdsMode &&
                        (adWatchLoading ||
                          adUnlockLoading)
                      }
                      onClick={() => {
                        if (appAdsMode) {
                          // App: watch free with AdMob (ad before the
                          // film, then each ad opens the next 5 min).
                          setAdFreeChoiceIds((current) => {
                            const next = new Set(current);
                            next.add(Number(movie.id));
                            return next;
                          });
                          setWatchOptionsOpen(false);
                          setTimeout(() => {
                            document
                              .getElementById("nigfilm-player-section")
                              ?.scrollIntoView({
                                behavior: "smooth",
                                block: "start",
                              });
                          }, 120);
                          return;
                        }

                        watchRewardedAd(
                          movie.id
                        );
                      }}
                    >
                      <span className="watch-option-icon">
                        <Icon name="tv" />
                      </span>

                      <span className="watch-option-copy">
                        <strong>
                          {appAdsMode
                            ? language === "HAUSA"
                              ? "Kalli Kyauta da Talla"
                              : "Watch Free with Ads"
                            : adWatchLoading
                            ? language === "HAUSA"
                              ? "Ana shirya talla..."
                              : "Preparing Ad..."
                            : "Watch 5 Ads & Unlock"}
                        </strong>

                        <small>
                          {appAdsMode
                            ? language === "HAUSA"
                              ? "Talla kafin film, sannan talla duk minti 5."
                              : "An ad before the film, then one every 5 minutes."
                            : language === "HAUSA"
                            ? `Kalli talla 5 ka buɗe wannan film na awa 24. ${adUnlockStatus?.watchedAds || 0}/${adUnlockStatus?.requiredAds || 5}`
                            : `Watch 5 ads to unlock this movie for 24 hours. ${adUnlockStatus?.watchedAds || 0}/${adUnlockStatus?.requiredAds || 5}`}
                        </small>
                      </span>

                      <span className="watch-option-arrow">
                        <Icon name="chevronRight" />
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
                  <span className="watch-option-icon"><Icon name="video" /></span>
                  <span className="watch-option-copy">
                    <strong>How to Buy / Activate Premium</strong>
                    <small>
                      {language === "HAUSA"
                        ? "Kalli tutorial na yadda ake siyan film ko kunna Premium."
                        : "Watch a guide on buying a movie or activating Premium."}
                    </small>
                  </span>
                  <span className="watch-option-arrow"><Icon name="chevronRight" /></span>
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
                  <Icon name="video" />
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
                  <Icon name="clapper" /> Ba ka sayi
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
              <Icon name="clapper" /> Babu fina-finai a yanzu.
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
  if (page === "adminCategories") {
    return <div className="app">{header}{user?.role === "ADMIN"
      ? <AdminCategories apiUrl={API_URL} token={getSessionToken()} onBack={openProfile} onChange={applyCategories} />
      : <main><p>Admin access required.</p><button onClick={goHome}>Home</button></main>}</div>;
  }
  if (page === "adminAds") {
    return <div className="app">{header}{user?.role === "ADMIN"
      ? <AdminAds apiUrl={API_URL} token={getSessionToken()} onBack={openProfile} />
      : <main><p>Admin access required.</p><button onClick={goHome}>Home</button></main>}</div>;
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
                <Icon name="arrowLeft" /> Home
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
        {categories.map((item) => (
          <option key={item.id} value={item.name}>
            {item.name}
          </option>
        ))}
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

    <div className="admin-upload-field">
      <label htmlFor="admin-new-poster">🖼️ Poster (optional)</label>
      <input
        id="admin-new-poster"
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={adminCreateLoading}
        onChange={(event) =>
          setAdminNewPosterFile(event.target.files?.[0] || null)
        }
      />
      {adminNewPosterPreview && (
        <img
          src={adminNewPosterPreview}
          alt="Poster preview"
          style={{ width: "120px", borderRadius: "10px", marginTop: "8px", objectFit: "cover" }}
        />
      )}
    </div>

    <div className="admin-upload-field">
      <label>🎞️ Video</label>
      <div className="video-source-options">
        <button
          type="button"
          className={adminNewVideoMode === "file" ? "is-selected" : ""}
          disabled={adminCreateLoading}
          onClick={() => setAdminNewVideoMode("file")}
        >
          📁 Daga waya/kwamfuta
          <small>Upload file kai tsaye</small>
        </button>
        <button
          type="button"
          className={adminNewVideoMode === "link" ? "is-selected" : ""}
          disabled={adminCreateLoading}
          onClick={() => setAdminNewVideoMode("link")}
        >
          🔗 Daga link
          <small>Bunny zai jawo video</small>
        </button>
      </div>

      {adminNewVideoMode === "file" ? (
        <>
          <input
            type="file"
            accept="video/*,.mp4,.mkv,.mov,.avi"
            disabled={adminCreateLoading}
            onChange={(event) =>
              setAdminNewVideoFile(event.target.files?.[0] || null)
            }
          />
          <p className="video-source-hint">
            {adminNewVideoFile
              ? `📄 ${adminNewVideoFile.name} · ${formatFileSize(adminNewVideoFile.size)}`
              : "Upload zai ci gaba ko ka fita daga wannan shafi. Idan network ya katse, zai ci gaba da kansa."}
          </p>
        </>
      ) : (
        <>
          <input
            type="url"
            inputMode="url"
            value={adminNewVideoUrl}
            placeholder="https://.../film.mp4"
            disabled={adminCreateLoading}
            onChange={(event) => setAdminNewVideoUrl(event.target.value)}
          />
          <p className="video-source-hint">
            Saka link na video kai tsaye (.mp4). Bunny zai sauke shi da kansa — ba sai ka jira ba.
          </p>
        </>
      )}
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

          <select
            value={adminEditCategory}
            onChange={(event) =>
              setAdminEditCategory(
                event.target.value
              )
            }
          >
            {adminEditCategory &&
              !categories.some(
                (item) => item.name === adminEditCategory
              ) && (
                <option value={adminEditCategory}>
                  {adminEditCategory} (na da)
                </option>
              )}
            {categories.map((item) => (
              <option key={item.id} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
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

        <div className="admin-upload-field">
          <label htmlFor="admin-edit-poster">🖼️ Poster</label>
          <input
            id="admin-edit-poster"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={adminPosterSaving}
            onChange={(event) => setAdminEditPosterFile(event.target.files?.[0] || null)}
          />
          {adminEditPosterFile && (
            <button
              type="button"
              className="secondary-button"
              disabled={adminPosterSaving}
              onClick={saveAdminFilmPoster}
            >
              {adminPosterSaving ? "⏳ Ana saka poster..." : "🖼️ Saka poster"}
            </button>
          )}
        </div>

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

              <div className="video-source-options">
                <button
                  type="button"
                  className={adminVideoMode === "file" ? "is-selected" : ""}
                  disabled={uploading}
                  onClick={() => {
                    setAdminVideoMode("file");
                    setUploadError("");
                  }}
                >
                  📁 Daga waya/kwamfuta
                  <small>Upload file kai tsaye</small>
                </button>
                <button
                  type="button"
                  className={adminVideoMode === "link" ? "is-selected" : ""}
                  disabled={uploading}
                  onClick={() => {
                    setAdminVideoMode("link");
                    setUploadError("");
                  }}
                >
                  🔗 Daga link
                  <small>Bunny zai jawo video</small>
                </button>
              </div>

              {adminVideoMode === "link" && (
                <div className="admin-upload-field">
                  <label htmlFor="admin-video-url">
                    🔗 Link na video
                  </label>
                  <input
                    id="admin-video-url"
                    type="url"
                    inputMode="url"
                    value={adminVideoUrl}
                    placeholder="https://.../film.mp4"
                    disabled={uploading}
                    onChange={(event) => {
                      setAdminVideoUrl(event.target.value);
                      setUploadError("");
                    }}
                  />
                  <p className="video-source-hint">
                    Saka link na video kai tsaye (.mp4). Bunny zai sauke shi da kansa.
                  </p>
                </div>
              )}

              {adminVideoMode === "file" && (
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
                <p className="video-source-hint">
                  Upload zai ci gaba ko ka fita daga wannan shafi. Idan network ya katse, zai ci gaba da kansa.
                </p>
              </div>
              )}

              {adminVideoMode === "file" && adminVideoFile && (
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
                {adminVideoMode === "link" ? (
                  <button
                    type="button"
                    className="buy-now-button"
                    disabled={
                      uploading ||
                      !adminFilmId ||
                      !adminVideoUrl.trim()
                    }
                    onClick={fetchFilmFromLink}
                  >
                    {uploading
                      ? "🔗 Ana jawo video daga link…"
                      : "🔗 Jawo video daga link"}
                  </button>
                ) : !bunnyStatus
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

        <main className="movie-details">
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
                <Icon name="crown" /> Premium Membership
              </h2>

              <p className="details-description">
                {language === "HAUSA"
                  ? "Zaɓi tsarin Premium da ya dace da kai. Bayan an tabbatar da biyan kuɗi, Premium zai kunna a account ɗinka."
                  : "Choose the Premium plan that works for you. Your membership activates after payment is confirmed."}
              </p>

              {hasPremium && (
                <div className="movie-security-note">
                  <Icon name="crown" /> Premium ɗinka yana aiki yanzu.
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
                    (plan) => (
                      <article
                        key={plan.id}
                        className="preference-card"
                        style={{
                          padding: "20px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "12px",
                          minHeight: "230px",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "28px",
                          }}
                        >
                          <Icon name="crown" />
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
                              ? <><Icon name="crown" /> Extend Premium</>
                              : <><Icon name="crown" /> Go Premium</>}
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
                <Icon name="user" /> Profile
              </h2>

              <div className="details-meta">
                <span>
                  <Icon name="user" />{" "}
                  {isGuest
                    ? language === "HAUSA" ? "Bako (babu account)" : "Guest (no account)"
                    : user.fullName}
                </span>

                {!isGuest && (
                  <span>
                    <Icon name="phone" />{" "}
                    {user.phone}
                  </span>
                )}

                {user?.role ===
                  "ADMIN" && (
                  <span>
                    <Icon name="shield" /> Admin
                  </span>
                )}

                {premiumLoading ? (
                  <span>
                    <Icon name="crown" /> Checking Premium...
                  </span>
                ) : hasPremium ? (
                  <span>
                    <Icon name="crown" /> Premium Active
                  </span>
                ) : (
                  <span>
                    <Icon name="clapper" /> Standard Account
                  </span>
                )}
              </div>

              <p className="details-description">
                Duk fina-finan da
                ka saya suna cikin
                My Movies ɗinka.
              </p>

              {isGuest && (
                <div className="auth-error" style={{ display: "grid", gap: "10px" }}>
                  <span>
                    <Icon name="shield" />{" "}
                    {language === "HAUSA"
                      ? "Kana amfani da app ba tare da account ba. Idan ka goge app ko ka canza waya, za ka rasa duk abinda ka saya da Premium. Ka kirkiri account don ka adana su."
                      : "You are using the app without an account. If you delete the app or change phones, you will lose everything you bought and your Premium. Create an account to keep them."}
                  </span>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button type="button" className="secondary-button" onClick={() => openGuestAuth("register")}>
                      <Icon name="user" /> {language === "HAUSA" ? "Kirkiri Account" : "Create Account"}
                    </button>
                    <button type="button" className="secondary-button" onClick={() => openGuestAuth("login")}>
                      <Icon name="logout" /> {language === "HAUSA" ? "Shiga (Login)" : "Sign In"}
                    </button>
                  </div>
                </div>
              )}

              {premiumError && (
                <div className="auth-error">
                  {premiumError}
                </div>
              )}

              {hasPremium &&
                premiumStatus?.subscription && (
                  <div className="movie-security-note">
                    <Icon name="crown" /> Premium ɗinka yana aiki.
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
                <h3><Icon name="settings" /> {t("accountSettings")}</h3>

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
                    ? <><Icon name="crown" /> Premium Plans</>
                    : <><Icon name="crown" /> Go Premium</>}
                </button>

                <button
                  type="button"
                  className="buy-now-button"
                  onClick={
                    openMyMovies
                  }
                >
                  <Icon name="clapper" /> My Movies
                </button>

                <button
                  type="button"
                  className="secondary-button"
                  onClick={
                    goHome
                  }
                >
                  <Icon name="home" /> Home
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
                    <Icon name="settings" /> Admin Upload
                  </button>
                )}

             {user?.role === "ADMIN" && (
  <button
    type="button"
    className="secondary-button"
    onClick={openAdminManageFilms}
  >
    <Icon name="clapper" /> Manage Films
  </button>
)}

{user?.role === "ADMIN" && (
  <button
    type="button"
    className="secondary-button"
    onClick={openAdminPasswordResets}
  >
    <Icon name="key" /> Password Resets
  </button>
)}

<PushPreference push={push} language={language} />
{user?.role === "ADMIN" && <button type="button" className="secondary-button" onClick={() => navigateTo("adminNotifications")}><Icon name="bell" /> {language === "HAUSA" ? "Tura sanarwa" : "Send notifications"}</button>}
{user?.role === "ADMIN" && <button type="button" className="secondary-button" onClick={() => navigateTo("adminTransactions")}><Icon name="receipt" /> Dukkan Transactions</button>}
{user?.role === "ADMIN" && <button type="button" className="secondary-button" onClick={() => navigateTo("adminCategories")}><Icon name="tag" /> Categories</button>}
{user?.role === "ADMIN" && <button type="button" className="secondary-button" onClick={() => navigateTo("adminAds")}><Icon name="monitorPlay" /> Talla / Ads</button>}
<button type="button" className="secondary-button" onClick={() => navigateTo("manualPaymentHistory")}>
  <Icon name="bank" /> Buƙatun transfer / access
</button>
{user?.role === "ADMIN" && (
  <button type="button" className="secondary-button" onClick={() => navigateTo("manualPaymentAdmin")}>
    <Icon name="shield" /> Transfer da buɗe access
  </button>
)}
{!isGuest && (
<button
  type="button"
  className="secondary-button"
  onClick={logout}
>
  <Icon name="logout" /> Logout
</button>
)}
              </div>
            </div>
          </div>
        </main>

        <BottomNav
          page={page}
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

      <section className="search-section">
        <div className="search-box">
          <span>
            <Icon name="search" />
          </span>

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

      <section className="hero-banner">
        <div className="hero-overlay">
          <span className="badge">
            NIGFILM
          </span>

          <h2>
            {language === "HAUSA" ? (
              <>Kalli fina-finan<br />da kake so.</>
            ) : (
              <>Watch the movies<br />you love.</>
            )}
          </h2>

          <p>
            {t("premiumCinema")}
          </p>

          <button
            type="button"
            onClick={() => {
              document
                .getElementById(
                  "movies"
                )
                ?.scrollIntoView(
                  {
                    behavior:
                      "smooth",
                  }
                );
            }}
          >
            <Icon name="clapper" /> {t("browseMovies")}
          </button>
        </div>
      </section>

      <section className="section">
        <div className="section-heading">
          <h2>
            {t("categories")}
          </h2>
        </div>

        <div className="categories">
          {["All", ...categories.map((item) => item.name)].map(
            (category) => (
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
                <Icon name={categoryIconName(category)} />
                {category}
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
          <Icon name="building" /> {activeStudio.name}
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
                <Icon name="clapper" /> Babu film a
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
{studios.length > 0 && (
  <section className="section movies-section">
    <div className="section-heading">
      <div>
        <p className="small-title">
          {language === "HAUSA"
            ? "KAMFANONIN FASSARA"
            : "DUBBING STUDIOS"}
        </p>

        <h2>
          {language === "HAUSA"
            ? "Studios / Companies"
            : "Studios / Companies"}
        </h2>
      </div>
    </div>

    <div
      style={{
        display: "grid",
        gridTemplateColumns:
          "repeat(auto-fit, minmax(180px, 1fr))",
        gap: "14px",
      }}
    >
      {studios.map((studio) => (
        <button
          key={studio.id}
          type="button"
          className="preference-card"
          onClick={() => openStudio(studio)}
          style={{
            textAlign: "left",
            cursor: "pointer",
            padding: "18px",
            border: "1px solid var(--border)",
            borderRadius: "16px",
          }}
        >
          {studio.logoUrl && (
            <img
              src={studio.logoUrl}
              alt={studio.name}
              style={{
                width: "56px",
                height: "56px",
                objectFit: "cover",
                borderRadius: "12px",
                marginBottom: "10px",
              }}
            />
          )}

          <strong
            style={{
              display: "block",
              fontSize: "17px",
              marginBottom: "6px",
            }}
          >
            <Icon name="building" /> {studio.name}
          </strong>

          <small>
            {language === "HAUSA"
              ? "Danna ka ga fina-finansu"
              : "Tap to view their movies"}
          </small>
        </button>
      ))}
    </div>
  </section>
)}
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

              {/* Rows for categories the admin added (Profile > Categories). */}
              {categories
                .filter(
                  (category) =>
                    !["hausa", "india fassara", "american", "series"].includes(
                      category.name.trim().toLowerCase()
                    )
                )
                .map((category) => {
                  const categoryFilms = films.filter((film) =>
                    filmMatchesCategory(film, category)
                  );
                  if (!categoryFilms.length) return null;
                  return (
                    <MovieRow
                      key={`cat-row-${category.id}`}
                      title={category.name}
                      films={categoryFilms}
                      posterSrc={posterSrc}
                      openFilm={openFilm}
                      handlePosterError={handlePosterError}
                      autoSlide
                      limit={8}
                      onSeeAll={() => openFullCategory(category.name)}
                      seeAllLabel={
                        language === "HAUSA" ? "Duba Duk" : "See All"
                      }
                    />
                  );
                })}
            </div>
          )}
      </section>

      <BottomNav
        page={page}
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
                  <Icon name="lock" /> ACCESS
                </span>

                <span className="row-play">
                  <Icon name="play" />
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
    <section className="movie-row-section">
      {(title || label) && (
        <div className="row-heading">
          <h3>{title || label}</h3>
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
        {displayedFilms.map((film) => (
          <article
            className="row-card"
            key={film.id}
            style={{
              // Width comes from the .movie-row grid columns; a fixed
              // inline width here made cards overlap on phones.
              scrollSnapAlign:
                "start",
            }}
          >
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
                <Icon name="lock" /> ACCESS
              </span>

              <span className="row-play">
                <Icon name="play" />
              </span>
            </button>

            <div className="row-card-info">
              <strong>
                {film.title}
              </strong>
              <span>
                {film.category ||
                  "Movie"}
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
                  <Icon name="lock" /> ACCESS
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
          <Icon name="film" /> {title}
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
                        <Icon name="play" />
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
                    <Icon name="lock" /> ACCESS
                  </span>
                )}

                <div className="play-button">
                  <Icon name="play" />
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
  adsEnabled = false,
}) {
  const iframeRef =
    useRef(null);

  const playerRef =
    useRef(null);

  // AdMob interstitials (Android app, free users only).
  const adBreaks =
    useInterstitialBreaks({
      enabled: adsEnabled,
      playerRef,
      apiUrl: API_URL,
      filmId,
    });

  const adBreaksRef =
    useRef(adBreaks);

  adBreaksRef.current =
    adBreaks;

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

      adBreaksRef.current?.handleTimeUpdate(
        seconds,
        duration
      );
    };

    const handlePlay = () => {
      if (!disposed) {
        adBreaksRef.current?.handlePlay();
      }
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
      "play",
      handlePlay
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
          "play",
          handlePlay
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

            <AdBreakOverlay
              countdown={adBreaks.countdown}
              adActive={adBreaks.adActive}
              locked={adBreaks.locked}
              onRetry={adBreaks.retryAd}
              language={language}
              houseAd={adBreaks.houseAd}
              onHouseAdDone={adBreaks.finishHouseAd}
              apiUrl={API_URL}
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
                  <Icon name="play" />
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

function showExitHint(text) {
  let el = document.getElementById("nf-exit-hint");
  if (!el) {
    el = document.createElement("div");
    el.id = "nf-exit-hint";
    el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;left:50%;bottom:96px;transform:translateX(-50%);background:rgba(20,20,20,.94);color:#fff;padding:10px 16px;border-radius:999px;font-size:14px;z-index:100001;pointer-events:none;transition:opacity .2s";
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = "1";
  clearTimeout(showExitHint.timer);
  showExitHint.timer = setTimeout(() => { el.style.opacity = "0"; }, 1800);
}

function BottomNav({
  page,
  goHome,
  goSearch,
   goAllMovies,
  loadMyMovies,
  openProfile,
}) {
  return (
    <>
      <div className="bottom-space" />

      <nav className="bottom-nav">
        <button
          type="button"
          className={
            page === "home"
              ? "active"
              : ""
          }
          onClick={
            goHome
          }
        >
          <span><Icon name="home" /></span>
          Home
        </button>

        <button
          type="button"
          onClick={
            goSearch
          }
        >
          <span><Icon name="search" /></span>
          Search
        </button>
<button
  type="button"
  className={
    page === "allMovies"
      ? "active"
      : ""
  }
  onClick={
    goAllMovies
  }
>
  <span><Icon name="popcorn" /></span>
  All Movies
</button>
        <button
          type="button"
          className={
            page ===
            "myMovies"
              ? "active"
              : ""
          }
          onClick={() =>
            loadMyMovies()
          }
        >
          <span><Icon name="clapper" /></span>
          My Movies
        </button>

        <button
          type="button"
          className={
            page ===
            "profile"
              ? "active"
              : ""
          }
          onClick={
            openProfile
          }
        >
          <span><Icon name="user" /></span>
          Profile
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

export default App;





