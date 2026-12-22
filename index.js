import { createTelegramPosterLoader, telegramErrorCode } from "./handlers/telegramPoster.js";
import { registerPushNotifications } from "./handlers/pushNotifications.js";
import { isTelegramPaystackReference, recheckFilmOrder, registerFilmPaymentRecheck } from "./handlers/filmPaymentRecheck.js";
import { makeFilmMediaTicket, publicTrailer, validFilmMediaTicket } from "./handlers/filmVisibility.js";
import { findPasswordResetUser, requestPasswordReset } from "./handlers/passwordResetRequests.js";
import { registerPaymentSettings } from "./handlers/paymentSettings.js";
import { registerCategories } from "./handlers/categories.js";
import { registerHouseAds } from "./handlers/houseAds.js";
import { registerFilmComments } from "./handlers/filmComments.js";
import { registerFilmFromLink } from "./handlers/filmFromLink.js";
import { announceFilmById, startFilmAnnounceWatcher } from "./handlers/filmAnnounce.js";
import { flutterwaveReady, isFlutterwaveReference, registerFlutterwave, verifyFlutterwaveFilmByReference } from "./handlers/flutterwave.js";
import { createSilpayApi, registerSilpay, silpayReady } from "./handlers/silpay.js";
import { validPaystackWebhook } from "./handlers/paymentWebhookSignatures.js";
﻿import { registerAdminTransactions } from "./handlers/adminTransactions.js";
import { registerManualPayments } from "./handlers/manualPayments.js";
import { registerBillstack } from "./handlers/billstack.js";
import express from "express";
import crypto from "crypto";
import { Markup } from "telegraf";
import { Readable } from "node:stream";
import { ADMIN_ID, bot, prisma } from "./bot.js";

import registerAdminHandlers from "./handlers/admin.js";
import registerSalesHandlers from "./handlers/sales.js";
import registerBrowseHandlers from "./handlers/browse.js";
import registerFilmHandlers from "./handlers/films.js";
import registerStartHandlers from "./handlers/start.js";
import registerMyMoviesHandlers from "./handlers/mymovies.js";
import registerUsersHandlers from "./handlers/users.js";
import registerBroadcastHandlers from "./handlers/broadcast.js";
import registerTextHandlers from "./handlers/textHandler.js";
import registerPhotoHandlers from "./handlers/photoHandler.js";
import registerVideoHandlers from "./handlers/videoHandler.js";
import registerPaymentsHandlers from "./handlers/payments.js";
import registerBunnyFilmHandler from "./handlers/bunnyFilmHandler.js";

// ======================================================
// EXPRESS APP
// ======================================================

const app = express();

const PORT = process.env.PORT || 3000;

const PUBLIC_BASE_URL =
  process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:3000";

const WEB_APP_URL =
  process.env.WEB_APP_URL ||
  "http://localhost:5173";

const TELEGRAM_WEBHOOK_URL = (
  process.env.TELEGRAM_WEBHOOK_URL ||
  `${PUBLIC_BASE_URL}/telegram-webhook`
).trim();

const TELEGRAM_WEBHOOK_SECRET = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();

function isTelegramWebhookTrusted(req) {
  if (!TELEGRAM_WEBHOOK_SECRET) return false;
  const supplied = Buffer.from(req.get("X-Telegram-Bot-Api-Secret-Token") || "");
  const expected = Buffer.from(TELEGRAM_WEBHOOK_SECRET);
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

// ======================================================
// EXPRESS JSON + RAW BODY
// ======================================================

app.use(
  express.json({
    verify: (req, res, buffer) => {
      req.rawBody = buffer;
    },
  })
);

// ======================================================
// CORS
// ======================================================

app.use((req, res, next) => {
  res.setHeader(
    "Access-Control-Allow-Origin",
    "*"
  );

  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, PATCH, DELETE, OPTIONS"
  );

  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }

  next();
});

// ======================================================
// ADMIN MENU
// ======================================================
const adminMenu = Markup.inlineKeyboard([
  [
    Markup.button.callback(
      "🎬 Add Film",
      "admin_add_film"
    ),
    Markup.button.callback(
      "🎞️ Manage Films",
      "admin_manage_films"
    ),
  ],
  [
    Markup.button.callback(
      "📊 Sales",
      "admin_sales"
    ),
    Markup.button.callback(
      "👥 Users",
      "admin_users"
    ),
  ],
  [
    Markup.button.callback(
      "📢 Broadcast",
      "admin_broadcast"
    ),
  ],
]);
// ======================================================
// REGISTER TELEGRAM HANDLERS
// ======================================================

registerAdminHandlers(adminMenu);
registerSalesHandlers();
registerStartHandlers();
registerBrowseHandlers();
registerFilmHandlers();
registerMyMoviesHandlers();
registerUsersHandlers();
registerBroadcastHandlers();
registerTextHandlers();
registerPhotoHandlers();
registerVideoHandlers();
registerPaymentsHandlers({ baseUrl: PUBLIC_BASE_URL });
registerBunnyFilmHandler();
// ======================================================
// NIGFILM WEB API
// ======================================================
// ======================================================
// GET ALL FILMS
// ======================================================

// Admin ad settings (AdMob on/off, interval, source mode) + house ads ("My Ads").
const adControls = registerHouseAds({ app, prisma, requireAdmin });

// Film comments (ra'ayoyin masu kallo) under each film.
registerFilmComments({ app, prisma, requireWebUser });

// Android in-app update notice + app ad settings. Set ANDROID_LATEST_VERSION_CODE after each Play release;
// ANDROID_MIN_VERSION_CODE forces the update for builds older than it.

app.get("/api/app-version", async (req, res) => {
  const num = (v) => { const n = Number(String(v || "").trim()); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
  res.set("Cache-Control", "no-store");
  res.json({
    success: true,
    android: {
      latestVersionCode: num(process.env.ANDROID_LATEST_VERSION_CODE),
      minVersionCode: num(process.env.ANDROID_MIN_VERSION_CODE),
      storeUrl: process.env.ANDROID_UPDATE_URL?.trim() || "https://play.google.com/store/apps/details?id=com.nigfilm.app",
    },
    // Ads in the Android app (free users only). Saved admin values
    // (Admin -> "Talla / Ads") win; otherwise the env vars:
    // ADMOB_INTERSTITIAL_INTERVAL_MINUTES (default 5, 2-60) and
    // ADMOB_INTERSTITIAL_ENABLED=false.
    ads: await adControls.getAppAdsConfig(),
  });
});

app.get("/api/films", async (req, res) => {
  try {
    const films = await prisma.film.findMany({
      where: { hiddenFromCatalog: false },
      orderBy: {
        createdAt: "desc",
      },

      select: {
        id: true,
        title: true,
        description: true,
       category: true,
price: true,
studioId: true,

studio: {
  select: {
    id: true,
    name: true,
    slug: true,
    logoUrl: true,
  },
},

posterFileId: true,
        posterUrl: true,

        bunnyVideoId: true,
        webVideoUrl: true,

        featured: true,

        trailerEnabled: true,
        trailerUrl: true,
        trailerBunnyVideoId: true,

        createdAt: true,
      },
    });

    const result = films.map((film) => ({
      ...publicTrailer(film),

      posterUrl:
        film.posterUrl ||
        `/api/films/${film.id}/poster`,
    }));

    return res.status(200).json({
      success: true,
      count: result.length,
      films: result,
    });
  } catch (error) {
    console.error(
      "❌ GET FILMS API ERROR:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "An samu matsala wajen ɗauko fina-finai.",
    });
  }
});

// ======================================================
// GET SINGLE FILM
// ======================================================

app.get(
  "/api/films/:id",
  async (req, res) => {
    try {
      const filmId =
        Number(req.params.id);

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
            hiddenFromCatalog: false,
          },

          select: {
            id: true,
            title: true,
            description: true,
            category: true,
            price: true,

            posterFileId: true,
            posterUrl: true,

            bunnyVideoId: true,
            webVideoUrl: true,

            featured: true,

            trailerEnabled: true,
            trailerUrl: true,
            trailerBunnyVideoId: true,

            createdAt: true,
          },
        });

      if (!film) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      return res.status(200).json({
        success: true,

        film: {
          ...publicTrailer(film),

          posterUrl:
            film.posterUrl ||
            `/api/films/${film.id}/poster`,
        },
      });
    } catch (error) {
      console.error(
        "❌ GET SINGLE FILM API ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen ɗauko film.",
      });
    }
  }
);
// GET /api/categories now lives in handlers/categories.js (admin-managed).

// ======================================================
// SEARCH FILMS
// ======================================================

app.get(
  "/api/search",
  async (req, res) => {
    try {
      const query = String(
        req.query.q || ""
      ).trim();

      if (!query) {
        return res.status(200).json({
          success: true,
          count: 0,
          films: [],
        });
      }

      const films =
        await prisma.film.findMany({
          where: {
            hiddenFromCatalog: false,
            OR: [
              {
                title: {
                  contains: query,
                  mode: "insensitive",
                },
              },

              {
                description: {
                  contains: query,
                  mode: "insensitive",
                },
              },

              {
                category: {
                  contains: query,
                  mode: "insensitive",
                },
              },
            ],
          },

          orderBy: {
            createdAt: "desc",
          },

          select: {
            id: true,
            title: true,
            description: true,
            category: true,
            price: true,
            posterFileId: true,

bunnyVideoId: true,
webVideoUrl: true,

            createdAt: true,
          },
        });

      const result =
        films.map((film) => ({
          ...film,

          posterUrl:
            `/api/films/${film.id}/poster`,
        }));

      return res.status(200).json({
        success: true,
        count: result.length,
        films: result,
      });
    } catch (error) {
      console.error(
        "❌ SEARCH FILMS API ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen neman film.",
      });
    }
  }
);

// ======================================================
// FILM POSTER PROXY
// ======================================================

const getTelegramPoster = createTelegramPosterLoader({botToken:process.env.BOT_TOKEN});

app.get(
  "/api/films/:id/poster",
  async (req, res) => {
    try {
      const filmId =
        Number(req.params.id);

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.sendStatus(400);
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },

          select: {
            posterFileId: true,
          },
        });

      if (
        !film ||
        !film.posterFileId
      ) {
        return res.sendStatus(404);
      }

      const {bytes,mime,stale} = await getTelegramPoster(film.posterFileId);
      res.set({
        "Content-Type":mime,
        "X-Content-Type-Options":"nosniff",
        "Cache-Control":stale ? "public, max-age=60" : "public, max-age=3600",
      });
      return res.send(bytes);
    } catch (error) {
      console.error("❌ POSTER API ERROR:", telegramErrorCode(error));
      return res.sendStatus(502);
    }
  }
);
// ======================================================
// WEB AUTH HELPERS
// ======================================================

function normalizePhone(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .replace(/-/g, "");
}

function hashPassword(password) {
  const salt = crypto
    .randomBytes(16)
    .toString("hex");

  const hash = crypto
    .scryptSync(
      String(password),
      salt,
      64
    )
    .toString("hex");

  return `${salt}:${hash}`;
}

function verifyPassword(password, passwordHash) {
  try {
    const [salt, savedHash] =
      String(passwordHash || "").split(":");

    if (!salt || !savedHash) {
      return false;
    }

    const generatedHash =
      crypto.scryptSync(
        String(password),
        salt,
        64
      );

    const savedHashBuffer =
      Buffer.from(savedHash, "hex");

    if (
      generatedHash.length !==
      savedHashBuffer.length
    ) {
      return false;
    }

    return crypto.timingSafeEqual(
      generatedHash,
      savedHashBuffer
    );
  } catch {
    return false;
  }
}

function hashSessionToken(token) {
  return crypto
    .createHash("sha256")
    .update(String(token || ""))
    .digest("hex");
}

// Admin account(s) da ba za a taba fitar da su daga wasu na'urori ba.
const PROTECTED_ADMIN_PHONES = new Set(["08100704760", "+2348100704760", "2348100704760"]);

function isGuestPhone(phone) {
  return String(phone || "").toLowerCase().startsWith("guest-");
}

function isGuestWebUser(user) {
  return Boolean(user) && isGuestPhone(user.phone);
}

function publicWebUser(user) {
  return {
    id: user.id,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    mustChangePassword: Boolean(user.mustChangePassword),
    isGuest: isGuestWebUser(user),
  };
}

async function createWebSession(webUserId) {
  const userId = Number(webUserId);

  if (!Number.isInteger(userId) || userId <= 0) {
    throw new Error(
      "Invalid Web User ID for session."
    );
  }

  const token = crypto
    .randomBytes(48)
    .toString("hex");

  const tokenHash =
    hashSessionToken(token);

  const expiresAt = new Date(
    Date.now() +
      30 * 24 * 60 * 60 * 1000
  );

  const owner = await prisma.webUser.findUnique({
    where: { id: userId },
    select: { role: true, phone: true },
  });

  // Account daya, waya daya: sabon login yana fitar da tsoffin sessions.
  // Admin ba a taba shi ba, don kada ya rasa damar shiga.
  const keepOtherSessions =
    !owner ||
    owner.role === "ADMIN" ||
    PROTECTED_ADMIN_PHONES.has(String(owner.phone || ""));

  await prisma.webSession.deleteMany({
    where: keepOtherSessions
      ? { webUserId: userId, expiresAt: { lt: new Date() } }
      : { webUserId: userId },
  });

  await prisma.webSession.create({
    data: {
      webUserId: userId,
      tokenHash,
      expiresAt,
    },
  });

  return {
    token,
    expiresAt,
  };
}

// ======================================================
// GUEST USERS (kallo/siyayya ba tare da account ba)
// ======================================================

async function findGuestFromToken(token) {
  const raw = String(token || "").trim();
  if (!raw) return null;
  const session = await prisma.webSession.findUnique({
    where: { tokenHash: hashSessionToken(raw) },
    include: { user: true },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return isGuestWebUser(session.user) ? session.user : null;
}

// Hada siyayyar guest zuwa account na gaske, sannan a goge guest din.
async function mergeGuestIntoUser(guestId, userId) {
  const fromId = Number(guestId);
  const toId = Number(userId);
  if (!fromId || !toId || fromId === toId) return { merged: false };

  return prisma.$transaction(async (tx) => {
    const guest = await tx.webUser.findUnique({ where: { id: fromId } });
    if (!isGuestWebUser(guest)) return { merged: false };

    // WebPurchase da AdMovieUnlock suna da @@unique([webUserId, filmId])
    for (const model of ["webPurchase", "adMovieUnlock"]) {
      const owned = await tx[model].findMany({
        where: { webUserId: toId },
        select: { filmId: true },
      });
      const ownedFilms = owned.map((row) => row.filmId);
      if (ownedFilms.length) {
        await tx[model].deleteMany({
          where: { webUserId: fromId, filmId: { in: ownedFilms } },
        });
      }
      await tx[model].updateMany({
        where: { webUserId: fromId },
        data: { webUserId: toId },
      });
    }

    for (const model of [
      "webOrder",
      "premiumSubscription",
      "premiumOrder",
      "adRewardAttempt",
      "pushDevice",
      "billstackPayment",
      "manualAccessRequest",
    ]) {
      if (tx[model]?.updateMany) {
        await tx[model].updateMany({
          where: { webUserId: fromId },
          data: { webUserId: toId },
        });
      }
    }

    await tx.passwordReset.deleteMany({ where: { webUserId: fromId } });
    await tx.webSession.deleteMany({ where: { webUserId: fromId } });
    await tx.webUser.delete({ where: { id: fromId } });
    return { merged: true };
  }, { timeout: 20000 });
}

async function mergeGuestFromRequest(req, userId) {
  try {
    const guest = await findGuestFromToken(req.body?.guestToken);
    if (!guest) return false;
    const result = await mergeGuestIntoUser(guest.id, userId);
    if (result.merged) console.log("GUEST MERGED:", guest.id, "->", userId);
    return result.merged;
  } catch (error) {
    console.error("GUEST MERGE ERROR:", error);
    return false;
  }
}

const guestCreateHits = new Map();

app.post("/api/auth/guest", async (req, res) => {
  try {
    const deviceId = String(req.body?.deviceId || "").trim();
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(deviceId)) {
      return res.status(400).json({ success: false, message: "Device ID bai dace ba." });
    }

    const ip = String(req.headers["x-forwarded-for"] || req.ip || "").split(",")[0].trim();
    const now = Date.now();
    const hits = (guestCreateHits.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
    if (hits.length >= 30) {
      return res.status(429).json({ success: false, message: "An yi yawa. Ka jira kadan." });
    }
    hits.push(now);
    guestCreateHits.set(ip, hits);
    if (guestCreateHits.size > 5000) guestCreateHits.clear();

    const phone = `guest-${deviceId}`;
    let user = await prisma.webUser.findUnique({ where: { phone } });
    if (!user) {
      user = await prisma.webUser.create({
        data: {
          fullName: "Bako",
          phone,
          // Babu password: wannan hash ba zai taba dacewa da kowane password ba.
          passwordHash: `GUEST-NO-PASSWORD-${crypto.randomBytes(24).toString("hex")}`,
        },
      });
      console.log("GUEST USER CREATED:", user.id);
    }

    const session = await createWebSession(user.id);
    return res.status(200).json({
      success: true,
      user: publicWebUser(user),
      session: { token: session.token, expiresAt: session.expiresAt },
    });
  } catch (error) {
    console.error("GUEST CREATE ERROR:", error);
    return res.status(500).json({ success: false, message: "An kasa bude app a matsayin bako." });
  }
});

// Duba ko session yana aiki (app yana amfani da shi don sanin an shiga a wata waya).
app.get("/api/auth/session", (req, res, next) => requireWebUser(req, res, next), (req, res) => {
  return res.status(200).json({ success: true, user: publicWebUser(req.webUser) });
});

// ======================================================
// REGISTER
// ======================================================

app.post(
  "/api/auth/register",
  async (req, res) => {
    try {
      const fullName =
        String(
          req.body?.fullName || ""
        ).trim();

      const phone =
        normalizePhone(
          req.body?.phone
        );

      const password =
        String(
          req.body?.password || ""
        );

      // =================================
      // VALIDATION
      // =================================

      if (
        !fullName ||
        !phone ||
        !password
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Ka cika duk bayanan da ake buƙata.",
        });
      }

      if (fullName.length < 2) {
        return res.status(400).json({
          success: false,
          message:
            "Ka saka cikakken suna.",
        });
      }

      if (isGuestPhone(phone)) {
        return res.status(400).json({
          success: false,
          message: "Phone number bai dace ba.",
        });
      }

      if (phone.length < 10) {
        return res.status(400).json({
          success: false,
          message:
            "Phone number bai dace ba.",
        });
      }

      if (password.length < 6) {
        return res.status(400).json({
          success: false,
          message:
            "Password ya zama aƙalla haruffa 6.",
        });
      }

      // =================================
      // CHECK EXISTING USER
      // =================================

      const existingUser =
        await prisma.webUser.findUnique({
          where: {
            phone,
          },
        });

      if (existingUser) {
        return res.status(409).json({
          success: false,
          message:
            "An riga an yi register da wannan phone number.",
        });
      }

      // =================================
      // HASH PASSWORD
      // =================================

      const passwordHash =
        hashPassword(password);

      // =================================
      // CREATE USER
      // =================================

      const user =
        await prisma.webUser.create({
          data: {
            fullName,
            phone,
            passwordHash,
          },

          select: {
            id: true,
            fullName: true,
            phone: true,
            role: true,
            createdAt: true,
          },
        });

      // =================================
      // CREATE WEB SESSION
      // =================================

      const session =
        await createWebSession(
          user.id
        );

      const guestMerged =
        await mergeGuestFromRequest(req, user.id);

      console.log(
        "✅ WEB USER REGISTERED:",
        user.id
      );

      // =================================
      // RESPONSE
      // =================================

      return res.status(201).json({
        success: true,

        message:
          "Account an ƙirƙira cikin nasara.",

        user: { ...user, isGuest: false },

        guestMerged,

        session: {
          token:
            session.token,

          expiresAt:
            session.expiresAt,
        },
      });
    } catch (error) {
      console.error(
        "❌ WEB REGISTER ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen ƙirƙirar account.",
      });
    }
  }
);
// ======================================================
// LOGIN
// ======================================================

app.post(
  "/api/auth/login",
  async (req, res) => {
    try {
      const phone =
        normalizePhone(
          req.body?.phone
        );

      const password =
        String(
          req.body?.password || ""
        );

      // =================================
      // VALIDATION
      // =================================

      if (!phone || !password) {
        return res.status(400).json({
          success: false,
          message:
            "Ka saka phone number da password.",
        });
      }

      // =================================
      // FIND USER
      // =================================

      const user =
        await prisma.webUser.findUnique({
          where: {
            phone,
          },
        });

      if (!user || isGuestWebUser(user)) {
        return res.status(401).json({
          success: false,
          message:
            "Phone number ko password bai dace ba.",
        });
      }

      // =================================
      // VERIFY PASSWORD
      // =================================

      const passwordCorrect =
        verifyPassword(
          password,
          user.passwordHash
        );

      if (!passwordCorrect) {
        return res.status(401).json({
          success: false,
          message:
            "Phone number ko password bai dace ba.",
        });
      }

      // =================================
      // CREATE WEB SESSION
      // =================================

      const session =
        await createWebSession(
          user.id
        );

      const guestMerged =
        await mergeGuestFromRequest(req, user.id);

      console.log(
        "✅ WEB USER LOGIN:",
        user.id,
        user.role
      );

      // =================================
      // RESPONSE
      // =================================

      return res.status(200).json({
        success: true,

        message:
          "Login ya yi nasara.",

          user: {
  id: user.id,
  fullName: user.fullName,
  phone: user.phone,
  role: user.role,
  mustChangePassword:
    user.mustChangePassword,
  isGuest: false,
},
        guestMerged,

        session: {
          token:
            session.token,

          expiresAt:
            session.expiresAt,
        },
      });
    } catch (error) {
      console.error(
        "❌ WEB LOGIN ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen login.",
      });
    }
  }
);
// ======================================================
// FORGOT PASSWORD - REQUEST RESET
// ======================================================

app.post(
  "/api/auth/forgot-password/request",
  async (req, res) => {
    try {
      const phone = normalizePhone(
        req.body?.phone
      );

      if (!phone) {
        return res.status(400).json({
          success: false,
          message:
            "Ka saka phone number.",
        });
      }

      const genericResponse = {
        success: true,
        message:
          "An karɓi request ɗinka. Idan wannan phone number yana da account, admin zai duba request ɗin.",
      };

      const user = await findPasswordResetUser(prisma, phone);

      // Always return the same response, whether or not the account exists.
      if (user && await requestPasswordReset(prisma, user.id)) {
        console.log("PASSWORD RESET REQUEST CREATED");
        if (/^[1-9]\d*$/.test(String(ADMIN_ID || "").trim())) {
          void bot.telegram.sendMessage(
            String(ADMIN_ID).trim(),
            "Akwai sabuwar buƙatar Forgot Password. Je NIGFILM → Profile → Password Reset Requests don duba ta."
          ).catch(() => console.warn("PASSWORD RESET ADMIN NOTIFICATION FAILED"));
        }
      }

      return res.status(200).json(
        genericResponse
      );
    } catch (error) {
      console.error(
        "PASSWORD RESET REQUEST ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen aika reset request.",
      });
    }
  }
);
// ======================================================
// ADMIN - LIST PASSWORD RESET REQUESTS
// ======================================================

app.get(
  "/api/admin/password-reset-requests",
  requireAdmin,
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const requests =
        await prisma.passwordReset.findMany({
          where: {
            usedAt: null,
            codeHash: null,
            expiresAt: {
              gt: new Date(),
            },
          },

          orderBy: {
            createdAt: "desc",
          },

          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
                createdAt: true,
              },
            },
          },
        });

      return res.status(200).json({
        success: true,
        count: requests.length,
        requests: requests.map(
          (request) => ({
            id: request.id,
            createdAt: request.createdAt,
            expiresAt: request.expiresAt,
            user: request.user,
          })
        ),
      });
    } catch (error) {
      console.error(
        "ADMIN PASSWORD RESET LIST ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen dauko password reset requests.",
      });
    }
  }
);
// ======================================================
// ADMIN - APPROVE PASSWORD RESET + GENERATE CODE
// ======================================================

app.post(
  "/api/admin/password-reset-requests/:requestId/approve",
  requireAdmin,
  async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      const requestId =
        Number(req.params.requestId);

      if (
        !Number.isInteger(requestId) ||
        requestId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Reset request ID bai dace ba.",
        });
      }

      const resetRequest =
        await prisma.passwordReset.findUnique({
          where: {
            id: requestId,
          },

          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                phone: true,
              },
            },
          },
        });

      if (!resetRequest) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu reset request din ba.",
        });
      }

      if (resetRequest.usedAt) {
        return res.status(400).json({
          success: false,
          message:
            "An riga an gama amfani da wannan request.",
        });
      }

      if (
        resetRequest.expiresAt <
        new Date()
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Wannan reset request ya kare.",
        });
      }

      const code =
        String(
          crypto.randomInt(
            100000,
            1000000
          )
        );

      const codeHash =
        crypto
          .createHash("sha256")
          .update(code)
          .digest("hex");

      // Bayan admin approval,
      // code zai yi aiki na minti 30 kacal.
      const expiresAt =
        new Date(
          Date.now() +
            30 * 60 * 1000
        );

      const approved = await prisma.passwordReset.updateMany({
        where: { id: requestId, usedAt: null, codeHash: null, expiresAt: { gt: new Date() } },
        data: { codeHash, expiresAt },
      });
      if (!approved.count) {
        return res.status(409).json({
          success: false,
          message: "An riga an amince da wannan request ko kuma ya ƙare. Ka refresh jerin.",
        });
      }

      return res.status(200).json({
        success: true,

        message:
          "Reset code ya samu nasara.",

        resetCode: code,

        expiresAt,

        user: resetRequest.user,
      });
    } catch (error) {
      console.error(
        "ADMIN APPROVE PASSWORD RESET ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen samar da reset code.",
      });
    }
  }
);
// ======================================================
// USER - COMPLETE PASSWORD RESET
// ======================================================

app.post(
  "/api/auth/forgot-password/reset",
  async (req, res) => {
    try {
      const phone =
        normalizePhone(req.body?.phone);

      const code =
        String(req.body?.code || "").trim();

      const newPassword =
        String(
          req.body?.newPassword || ""
        );

      const confirmPassword =
        String(
          req.body?.confirmPassword || ""
        );

      if (
        !phone ||
        !code ||
        !newPassword ||
        !confirmPassword
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Ka cika dukkan bayanan da ake bukata.",
        });
      }

      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({
          success: false,
          message:
            "Reset code ya zama lambobi 6.",
        });
      }

      if (newPassword.length < 6) {
        return res.status(400).json({
          success: false,
          message:
            "Sabon password ya zama akalla haruffa 6.",
        });
      }

      if (
        newPassword !==
        confirmPassword
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Passwords din ba su yi daidai ba.",
        });
      }

      const user = await findPasswordResetUser(prisma, phone);

      if (!user) {
        return res.status(400).json({
          success: false,
          message:
            "Reset code ko phone number bai dace ba.",
        });
      }

      const codeHash =
        crypto
          .createHash("sha256")
          .update(code)
          .digest("hex");

      const resetRequest =
        await prisma.passwordReset.findFirst({
          where: {
            webUserId: user.id,
            codeHash,
            usedAt: null,
            expiresAt: {
              gt: new Date(),
            },
          },

          orderBy: {
            createdAt: "desc",
          },
        });

      if (!resetRequest) {
        return res.status(400).json({
          success: false,
          message:
            "Reset code bai dace ba ko ya kare.",
        });
      }

      const passwordHash =
        hashPassword(newPassword);

      await prisma.$transaction([
        prisma.webUser.update({
          where: {
            id: user.id,
          },

          data: {
            passwordHash,
            mustChangePassword: false,
          },
        }),

        prisma.passwordReset.update({
          where: {
            id: resetRequest.id,
          },

          data: {
            usedAt: new Date(),
          },
        }),

        // Fitar da account daga duk tsoffin sessions
        prisma.webSession.deleteMany({
          where: {
            webUserId: user.id,
          },
        }),
      ]);

      return res.status(200).json({
        success: true,
        message:
          "Password ya canza cikin nasara. Ka shiga da sabon password.",
      });
    } catch (error) {
      console.error(
        "COMPLETE PASSWORD RESET ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen canza password.",
      });
    }
  }
);
// ======================================================
// ADMIN - DIRECT RESET USER PASSWORD
// ======================================================

app.post(
  "/api/admin/users/:userId/reset-password",
  requireAdmin,
  async (req, res) => {
    try {
      const userId =
        Number(req.params.userId);

      const temporaryPassword =
        String(
          req.body?.temporaryPassword || ""
        );

      if (
        !Number.isInteger(userId) ||
        userId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "User ID bai dace ba.",
        });
      }

      if (temporaryPassword.length < 6) {
        return res.status(400).json({
          success: false,
          message:
            "Temporary password ya zama akalla haruffa 6.",
        });
      }

      const user =
        await prisma.webUser.findUnique({
          where: {
            id: userId,
          },

          select: {
            id: true,
            fullName: true,
            phone: true,
          },
        });

      if (!user) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu user din ba.",
        });
      }

      const passwordHash =
        hashPassword(
          temporaryPassword
        );

      await prisma.$transaction([
        prisma.webUser.update({
          where: {
            id: user.id,
          },

          data: {
            passwordHash,
            mustChangePassword: true,
          },
        }),

        // Kashe duk tsoffin login sessions
        prisma.webSession.deleteMany({
          where: {
            webUserId: user.id,
          },
        }),

        // Rufe duk pending reset requests
        prisma.passwordReset.updateMany({
          where: {
            webUserId: user.id,
            usedAt: null,
          },

          data: {
            usedAt: new Date(),
          },
        }),
      ]);

      return res.status(200).json({
        success: true,

        message:
          "Password din user ya samu reset. Dole user ya canza temporary password bayan login.",

        user,
      });
    } catch (error) {
      console.error(
        "ADMIN DIRECT PASSWORD RESET ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen reset password.",
      });
    }
  }
);
// ======================================================
// USER - CHANGE PASSWORD
// ======================================================

app.post(
  "/api/auth/change-password",
  requireWebUser,
  async (req, res) => {
    try {
      const userId = req.webUser.id;

      const currentPassword =
        String(
          req.body?.currentPassword || ""
        );

      const newPassword =
        String(
          req.body?.newPassword || ""
        );

      const confirmPassword =
        String(
          req.body?.confirmPassword || ""
        );

      if (
        !currentPassword ||
        !newPassword ||
        !confirmPassword
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Ka cika dukkan bayanan password.",
        });
      }

      if (newPassword.length < 6) {
        return res.status(400).json({
          success: false,
          message:
            "Sabon password ya zama akalla haruffa 6.",
        });
      }

      if (
        newPassword !==
        confirmPassword
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Sabbin passwords ba su yi daidai ba.",
        });
      }

      const user =
        await prisma.webUser.findUnique({
          where: {
            id: userId,
          },
        });

      if (!user) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu account din ba.",
        });
      }

      const currentPasswordCorrect =
        verifyPassword(
          currentPassword,
          user.passwordHash
        );

      if (!currentPasswordCorrect) {
        return res.status(400).json({
          success: false,
          message:
            "Current password bai dace ba.",
        });
      }

      const passwordHash =
        hashPassword(newPassword);

      await prisma.$transaction([
        prisma.webUser.update({
          where: {
            id: userId,
          },

          data: {
            passwordHash,
            mustChangePassword: false,
          },
        }),

        // Bayan canza password,
        // fitar da account daga duk devices.
        prisma.webSession.deleteMany({
          where: {
            webUserId: userId,
          },
        }),
      ]);

      return res.status(200).json({
        success: true,
        message:
          "Password ya canza cikin nasara. Ka sake login da sabon password.",
      });
    } catch (error) {
      console.error(
        "CHANGE PASSWORD ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen canza password.",
      });
    }
  }
);
registerAdminTransactions({ app, prisma, requireAdmin });
registerPushNotifications({
  app, prisma, requireAdmin, requireWebUser,
  parseImage: express.raw({ type: ["image/png", "image/jpeg"], limit: 900 * 1024, inflate: false }),
  baseUrl: PUBLIC_BASE_URL,
});
// Assigned once registerSilpay runs below; the admin recheck route only calls it at request time.
let recheckSilpay = null;
registerFilmPaymentRecheck({
  app, prisma, requireAdmin,
  recheckSilpay: reference => recheckSilpay(reference),
  verifyPaystack: readPaystackPayment,
  verifyFlutterwave: verifyFlutterwaveFilmByReference,
  fulfill: processWebFilmPayment,
  fulfillTelegram: fulfillTelegramPaystackOrder,
});


// "Saya ta bank transfer": each request gets its own SilPay account when SilPay is ready and
// unlocks automatically; without SilPay (or if it fails) it falls back to the admin account + approval.
const manualPayments = registerManualPayments({
  app, prisma, requireWebUser, requireAdmin,
  plans: () => PREMIUM_PLANS,
  silpay: {
    ready: () => silpayReady({ baseUrl: PUBLIC_BASE_URL }),
    api: createSilpayApi({ env: process.env }),
    env: process.env,
  },
});

// Admin-managed film categories (home screen chips).
registerCategories({ app, prisma, requireAdmin });

// Film video "Daga link": Bunny Stream fetches the video from a URL; plus poster upload.
registerFilmFromLink({ app, prisma, requireAdmin, bot, adminChatId: ADMIN_ID });

// Auto "Sabon Film" push once a new film's video is playable (once per film, not hidden).
startFilmAnnounceWatcher({ prisma, baseUrl: PUBLIC_BASE_URL });

// Allow "silpay" in the provider CHECK constraint (idempotent, runs once per boot).
(async () => {
  try {
    await prisma.$executeRawUnsafe(`ALTER TABLE "CheckoutPaymentSettings" DROP CONSTRAINT IF EXISTS "CheckoutPaymentSettings_provider"`);
    await prisma.$executeRawUnsafe(`ALTER TABLE "CheckoutPaymentSettings" ADD CONSTRAINT "CheckoutPaymentSettings_provider" CHECK ("provider" IN ('paystack', 'flutterwave', 'silpay'))`);
    console.log("CheckoutPaymentSettings provider constraint allows silpay");
  } catch (e) {
    console.error("provider constraint update failed:", e?.message);
  }
})();

const getSavedProvider = registerPaymentSettings({
  app, prisma, requireAdmin,
  isReady: provider => provider === "flutterwave"
    ? flutterwaveReady({ baseUrl: PUBLIC_BASE_URL, webUrl: WEB_APP_URL })
    : provider === "silpay"
      ? silpayReady({ baseUrl: PUBLIC_BASE_URL })
      : Boolean(process.env.PAYSTACK_SECRET_KEY?.trim()),
});

// A saved admin choice controls new Film and Premium checkouts.
registerFlutterwave({
  app, prisma, requireWebUser, plans: () => PREMIUM_PLANS,
  processWebPayment: processWebFilmPayment, processPremiumPayment,
  buildWebPaymentPage, baseUrl: PUBLIC_BASE_URL, webUrl: WEB_APP_URL, getSavedProvider,
});

// SilPay one-time transfer accounts when the saved provider (or WEB_PAYMENT_PROVIDER) is "silpay".
// Same initialize response as Flutterwave; authorizationUrl is a server-rendered transfer page.
({ recheckSilpay } = registerSilpay({
  app, prisma, requireWebUser,
  checkManualPayment: payment => manualPayments.checkSilpayManual(payment),
  plans: () => PREMIUM_PLANS,
  expiry: getPremiumExpiryDate,
  baseUrl: PUBLIC_BASE_URL,
  webUrl: WEB_APP_URL,
}));

// Billstack intercepts checkout only when BILLSTACK_ENABLED=true.
registerBillstack({
  app, prisma, requireWebUser,
  plans: () => PREMIUM_PLANS,
  expiry: getPremiumExpiryDate,
  baseUrl: PUBLIC_BASE_URL,
  webUrl: WEB_APP_URL,
});

// ======================================================
// WEB PAYSTACK PAYMENT INITIALIZE
// ======================================================

app.post(
  "/api/web/payments/initialize",
  (req, res, next) => {
    // The old app sends just the purchase recipient and film. This only
    // initializes a payable order; it does not authenticate the recipient.
    if (req.checkoutProvider === "paystack" &&
        req.headers.authorization === undefined &&
        (req.body?.returnTo === undefined || req.body?.returnTo === "app") &&
        req.body?.browserHandoff === undefined) {
      return next();
    }
    return requireWebUser(req, res, next);
  },
  async (req, res) => {
    try {
      const legacyCheckout = !req.webUser;
      const webUserId = req.webUser?.id ?? Number(req.body?.webUserId);
      const unavailable = () => res.status(400).json({
        success: false,
        message: "An kasa fara biyan wannan fim. Ka duba My Movies ko ka sake gwadawa.",
      });
      if (!Number.isSafeInteger(webUserId) || webUserId <= 0) {
        return unavailable();
      }
      const filmId = Number(req.body?.filmId);

      if (
        !Number.isInteger(
          filmId
        ) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      if (
        !process.env
          .PAYSTACK_SECRET_KEY
      ) {
        console.error(
          "❌ PAYSTACK_SECRET_KEY babu."
        );

        return res.status(500).json({
          success: false,
          message:
            "Paystack bai gama saitawa ba.",
        });
      }

      const user =
        await prisma.webUser.findUnique({
          where: {
            id: webUserId,
          },
          select: { id: true },
        });

      if (!user) {
        if (legacyCheckout) return unavailable();
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan Web User ba.",
        });
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },
        });

      if (!film || film.hiddenFromCatalog) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      // =================================
      // CHECK PURCHASE
      // =================================

      const existingPurchase =
        await prisma.webPurchase.findUnique({
          where: {
            webUserId_filmId: {
              webUserId:
                user.id,

              filmId:
                film.id,
            },
          },
        });

      if (existingPurchase) {
        if (legacyCheckout) return unavailable();
        return res.status(409).json({
          success: false,
          alreadyPurchased: true,

          message:
            "Ka riga ka sayi wannan film. Ka shiga My Movies.",
        });
      }

      // =================================
      // CREATE REFERENCE
      // =================================

      const reference =
        `WEB_${user.id}_${film.id}_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;

      // =================================
      // CREATE WEB ORDER
      // =================================

      const order =
        await prisma.webOrder.create({
          data: {
            webUserId:
              user.id,

            filmId:
              film.id,

            amount:
              Number(film.price),

            status:
              "pending",

            paymentReference:
              reference,
          },
        });


      const returnTo = req.body?.returnTo === "app" ? "app" : "web";


      // =================================
      // INITIALIZE PAYSTACK
      // =================================

      const paystackResponse =
        await fetch(
          "https://api.paystack.co/transaction/initialize",
          {
            method: "POST",

            headers: {
              Authorization:
                `Bearer ${process.env.PAYSTACK_SECRET_KEY.trim()}`,

              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              email:
                `webuser${user.id}@nigfilm.app`,

              // Kobo
              amount:
                Number(
                  film.price
                ) * 100,

              reference,
            callback_url:
  `${PUBLIC_BASE_URL}/web-payment-success?returnTo=${returnTo}`,

              metadata: {
                type:
                  "web_film_purchase",

                webUserId:
                  user.id,

                filmId:
                  film.id,

                webOrderId:
                  order.id,
              },
            }),
          }
        );

      const paystackData =
        await paystackResponse.json();

      if (
        !paystackResponse.ok ||
        !paystackData?.status ||
        !paystackData?.data
          ?.authorization_url
      ) {
        console.error(
          "❌ WEB PAYSTACK INITIALIZE ERROR:",
          paystackData
        );

        await prisma.webOrder.update({
          where: {
            id: order.id,
          },

          data: {
            status: "failed",
          },
        });

        return res.status(502).json({
          success: false,
          message:
            paystackData?.message ||
            "An kasa fara Paystack payment.",
        });
      }

      console.log(
        "✅ WEB PAYSTACK INITIALIZED:",
        reference
      );

      return res.status(200).json({
        success: true,

        authorizationUrl:
          paystackData.data
            .authorization_url,

        accessCode:
          paystackData.data
            .access_code,

        reference,

        order: {
          id: order.id,
          amount:
            order.amount,
          status:
            order.status,
        },
      });
    } catch (error) {
      console.error(
        "❌ WEB PAYMENT INITIALIZE ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen fara payment.",
      });
    }
  }
);
// ======================================================
// WEB PAYMENT CALLBACK
// ======================================================

app.get(
  "/web-payment-success",
  async (req, res) => {
    // =========================================
    // DETERMINE WHERE USER SHOULD RETURN
    // =========================================

    const returnTo =
      String(
        req.query.returnTo || "web"
      ).toLowerCase() === "app"
        ? "app"
        : "web";

    const returnUrl =
      returnTo === "app"
        ? "com.nigfilm.app://payment-success"
        : WEB_APP_URL;

    try {
      // =========================================
      // GET PAYMENT REFERENCE
      // =========================================

      const reference =
        String(
          req.query.reference || ""
        ).trim();

      if (!reference) {
        return res
          .status(400)
          .send(
            buildWebPaymentPage({
              success: false,

              title:
                "Payment Reference Missing",

              message:
                "Ba a samu payment reference ba.",

              returnUrl,
            })
          );
      }

      // =========================================
      // VERIFY PAYMENT WITH PAYSTACK
      // =========================================

      const verification =
        await verifyPaystackTransaction(
          reference
        );

      if (!verification.success) {
        return res
          .status(400)
          .send(
            buildWebPaymentPage({
              success: false,

              title:
                "Payment Not Confirmed",

              message:
                verification.message,

              returnUrl,
            })
          );
      }

      // =========================================
      // PROCESS FILM PURCHASE
      // =========================================

      const result =
        await processWebFilmPayment({
          reference,

          paidAmount:
            verification.amount,
        });

      if (!result.success) {
        return res
          .status(400)
          .send(
            buildWebPaymentPage({
              success: false,

              title:
                "Payment Problem",

              message:
                result.message,

              returnUrl,
            })
          );
      }

      // =========================================
      // SUCCESS
      // =========================================

      return res
        .status(200)
        .send(
          buildWebPaymentPage({
            success: true,

            title:
              "Payment Successful",

            message:
              "An tabbatar da payment ɗinka. Film ɗin ya shiga My Movies.",

            returnUrl,
          })
        );
    } catch (error) {
      console.error(
        "❌ WEB PAYMENT CALLBACK ERROR:",
        error
      );

      return res
        .status(500)
        .send(
          buildWebPaymentPage({
            success: false,

            title:
              "Payment Error",

            message:
              "An samu matsala wajen tabbatar da payment.",

            returnUrl,
          })
        );
    }
  }
);
// ======================================================
// PREMIUM PAYMENT CALLBACK
// ======================================================

app.get(
  "/premium-payment-success",
  async (req, res) => {
    const returnTo =
      String(
        req.query.returnTo || "web"
      ).toLowerCase() === "app"
        ? "app"
        : "web";

    const returnUrl =
      returnTo === "app"
        ? "com.nigfilm.app://payment-success"
        : WEB_APP_URL;

    try {
      const reference =
        String(
          req.query.reference || ""
        ).trim();

      if (!reference) {
        return res
          .status(400)
          .send(
            buildWebPaymentPage({
              success: false,

              title:
                "Premium Payment Reference Missing",

              message:
                "Ba a samu Premium payment reference ba.",

              returnUrl,
            })
          );
      }

      const verification =
        await verifyPaystackTransaction(
          reference
        );

      if (!verification.success) {
        return res
          .status(400)
          .send(
            buildWebPaymentPage({
              success: false,

              title:
                "Premium Payment Not Confirmed",

              message:
                verification.message,

              returnUrl,
            })
          );
      }

      const result =
        await processPremiumPayment({
          reference,

          paidAmount:
            verification.amount,
        });

      if (!result.success) {
        return res
          .status(400)
          .send(
            buildWebPaymentPage({
              success: false,

              title:
                "Premium Activation Problem",

              message:
                result.message,

              returnUrl,
            })
          );
      }

      return res
        .status(200)
        .send(
          buildWebPaymentPage({
            success: true,

            title:
              "Premium Activated",

            message:
              "An tabbatar da payment ɗinka. NIGFILM Premium ya kunna cikin nasara.",

            returnUrl,
          })
        );
    } catch (error) {
      console.error(
        "❌ PREMIUM PAYMENT CALLBACK ERROR:",
        error
      );

      return res
        .status(500)
        .send(
          buildWebPaymentPage({
            success: false,

            title:
              "Premium Payment Error",

            message:
              "An samu matsala wajen kunna Premium.",

            returnUrl,
          })
        );
    }
  }
);

// ======================================================
// WEB MY MOVIES API
// ======================================================

function optionalMovieSession(req, res, next) {
  return req.headers.authorization ? requireWebUser(req, res, next) : next();
}

app.get(
  "/api/web/users/:webUserId/movies",
  optionalMovieSession,
  async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const webUserId =
        Number(
          req.params.webUserId
        );

      if (
        !Number.isInteger(
          webUserId
        ) ||
        webUserId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Web User ID bai dace ba.",
        });
      }

      const purchases =
        await prisma.webPurchase.findMany({
          where: {
            webUserId,
            ...(req.webUser?.id === webUserId ? {} : { film: { hiddenFromCatalog: false } }),
          },

          orderBy: {
            createdAt: "desc",
          },

          include: {
            film: {
              select: {
                id: true,
                title: true,
                description: true,
                category: true,
                price: true,
                bunnyVideoId: true,
                webVideoUrl: true,
                createdAt: true,
              },
            },
          },
        });

      const movies =
        purchases.map(
          (purchase) => ({
            purchaseId:
              purchase.id,

            purchasedAt:
              purchase.createdAt,

            ...purchase.film,

            posterUrl:
              `/api/films/${purchase.film.id}/poster`,
          })
        );

      return res.status(200).json({
        success: true,
        count: movies.length,
        movies,
      });
    } catch (error) {
      console.error(
        "❌ WEB MY MOVIES ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen ɗauko My Movies.",
      });
    }
  }
);
// ======================================================
// WEB MOVIE VIDEO STREAM
// ======================================================

app.get(
  "/api/web/movies/:filmId/video",
  optionalMovieSession,
  async (req, res) => {
    try {
      const filmId = Number(req.params.filmId);
      const webUserId = Number(req.query.webUserId);

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0 ||
        !Number.isInteger(webUserId) ||
        webUserId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Film ID ko Web User ID bai dace ba.",
        });
      }
      // =================================
// VERIFY MOVIE ACCESS
// PURCHASE OR ACTIVE PREMIUM
// =================================

const purchase =
  await prisma.webPurchase.findUnique({
    where: {
      webUserId_filmId: {
        webUserId,
        filmId,
      },
    },
  });

const activePremium =
  await hasActivePremium(
    webUserId
  );

if (!purchase && !activePremium) {
  return res.status(403).json({
    success: false,
    message:
      "Sai ka sayi wannan film ko ka kunna Premium.",
  });
}

// =================================
// GET FILM
// =================================

const film =
  await prisma.film.findUnique({
    where: {
      id: filmId,
    },
  });

if (!film) {
  return res.status(404).json({
    success: false,
    message:
      "Ba a samu wannan film ba.",
  });
}
// =================================
// BUNNY VIDEO - BYPASS RENDER
// =================================

      if (film.hiddenFromCatalog) {
        res.set("Cache-Control", "private, no-store");
        const allowed = req.webUser?.id === webUserId ||
          validFilmMediaTicket(process.env.BUNNY_STREAM_TOKEN_KEY, req.query.ticket, webUserId, filmId);
        if (!purchase || !allowed) return res.status(404).json({ success: false, message: "Ba a samu wannan fim ba." });
      }

if (film?.bunnyVideoId) {
  const libraryId =
    process.env.BUNNY_STREAM_LIBRARY_ID;

  const apiKey =
    process.env.BUNNY_STREAM_API_KEY;

  const tokenKey =
    process.env.BUNNY_STREAM_TOKEN_KEY;

  const cdnHostname =
    process.env.BUNNY_STREAM_CDN_HOSTNAME;

  if (
    !libraryId ||
    !apiKey ||
    !tokenKey ||
    !cdnHostname
  ) {
    return res.status(500).json({
      success: false,
      message:
        "Bunny video config bai cika ba.",
    });
  }

  const infoResponse =
    await fetch(
      `https://video.bunnycdn.com/library/${libraryId}/videos/${film.bunnyVideoId}`,
      {
        headers: {
          AccessKey: apiKey,
          Accept: "application/json",
        },
      }
    );

  if (!infoResponse.ok) {
    return res.status(502).json({
      success: false,
      message:
        "An kasa samun bayanin video daga Bunny.",
    });
  }

  const bunnyVideo =
    await infoResponse.json();

  const available =
    String(
      bunnyVideo.availableResolutions || ""
    )
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

  const preferred =
    [
      "1080p",
      "720p",
      "480p",
      "360p",
      "240p",
    ].find((resolution) =>
      available.includes(resolution)
    );

  if (!preferred) {
    return res.status(409).json({
      success: false,
      message:
        "Film bai gama processing ba tukuna.",
    });
  }

  const hostname =
    cdnHostname
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "");

  const bunnyPath =
    `/${film.bunnyVideoId}/play_${preferred}.mp4`;

  const expires =
    Math.floor(Date.now() / 1000) +
    15 * 60;

  const signaturePayload =
    `${bunnyPath}${expires}`;

  const signature =
    crypto
      .createHmac("sha256", tokenKey)
      .update(signaturePayload)
      .digest("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");

  const token =
    `HS256-${signature}`;

  const bunnyVideoUrl =
    `https://${hostname}${bunnyPath}` +
    `?token=${encodeURIComponent(token)}` +
    `&expires=${expires}`;

  console.log(
    "▶️ WEB VIDEO REDIRECT TO BUNNY:",
    {
      webUserId,
      filmId,
      resolution: preferred,
    }
  );

  return res.redirect(
    302,
    bunnyVideoUrl
  );
}
      if (!film?.videoFileId) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu video file na wannan film ba.",
        });
      }

      // =================================
      // GET TELEGRAM FILE LINK
      // =================================

      const fileLink =
        await bot.telegram.getFileLink(
          film.videoFileId
        );

      const telegramResponse =
        await fetch(fileLink.href);

      if (!telegramResponse.ok) {
        console.error(
          "❌ TELEGRAM VIDEO FETCH FAILED:",
          telegramResponse.status
        );

        return res.status(502).json({
          success: false,
          message:
            "An kasa ɗauko video daga Telegram.",
        });
      }

      const contentType =
        telegramResponse.headers.get(
          "content-type"
        ) || "video/mp4";

      const contentLength =
        telegramResponse.headers.get(
          "content-length"
        );

      res.setHeader(
        "Content-Type",
        contentType
      );

      if (contentLength) {
        res.setHeader(
          "Content-Length",
          contentLength
        );
      }

      res.setHeader(
        "Cache-Control",
        "private, no-store"
      );

      const buffer =
        Buffer.from(
          await telegramResponse.arrayBuffer()
        );

      return res.send(buffer);
    } catch (error) {
      console.error(
        " WEB VIDEO STREAM ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen kunna film.",
      });
    }
  }
);
// ======================================================
// ADMIN - CREATE STUDIO
// ======================================================

app.post(
  "/api/admin/studios",
  requireAdmin,
  async (req, res) => {
    try {
      const name = String(
        req.body?.name || ""
      ).trim();

      const description = String(
        req.body?.description || ""
      ).trim();

      const logoUrl = String(
        req.body?.logoUrl || ""
      ).trim();

      if (!name) {
        return res.status(400).json({
          success: false,
          message:
            "Studio/company name is required.",
        });
      }

      const slug = name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

      if (!slug) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid studio name.",
        });
      }

      const existing =
        await prisma.studio.findFirst({
          where: {
            OR: [
              {
                name: {
                  equals: name,
                  mode: "insensitive",
                },
              },
              {
                slug,
              },
            ],
          },
        });

      if (existing) {
        return res.status(409).json({
          success: false,
          message:
            "Wannan studio/company yana nan tuni.",
        });
      }

      const studio =
        await prisma.studio.create({
          data: {
            name,
            slug,
            description:
              description || null,
            logoUrl:
              logoUrl || null,
          },
        });

      return res.status(201).json({
        success: true,
        studio,
      });
    } catch (error) {
      console.error(
        "CREATE STUDIO ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen kara studio.",
      });
    }
  }
);

// ======================================================
// PUBLIC - LIST STUDIOS
// ======================================================

app.get(
  "/api/studios",
  async (req, res) => {
    try {
      const studios =
        await prisma.studio.findMany({
          where: {
            active: true,
          },

          orderBy: {
            name: "asc",
          },

          include: {
            _count: {
              select: {
                films: { where: { hiddenFromCatalog: false } },
              },
            },
          },
        });

      return res.status(200).json({
        success: true,
        count: studios.length,
        studios,
      });
    } catch (error) {
      console.error(
        "LIST STUDIOS ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen dauko studios.",
      });
    }
  }
);

// ======================================================
// PUBLIC - GET ONE STUDIO + FILMS
// ======================================================

app.get(
  "/api/studios/:slug",
  async (req, res) => {
    try {
      const slug = String(
        req.params.slug || ""
      ).trim();

      const studio =
        await prisma.studio.findUnique({
          where: {
            slug,
          },

          include: {
            films: {
              where: { hiddenFromCatalog: false },
              orderBy: {
                createdAt: "desc",
              },
            },
          },
        });

      if (
        !studio ||
        !studio.active
      ) {
        return res.status(404).json({
          success: false,
          message:
            "Studio bai samu ba.",
        });
      }

      return res.status(200).json({
        success: true,
        studio: { ...studio, films: studio.films.map(publicTrailer) },
      });
    } catch (error) {
      console.error(
        "GET STUDIO ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen dauko studio.",
      });
    }
  }
);
// ======================================================
// BUNNY STREAM - CREATE VIDEO
// ======================================================

app.post(
  "/api/admin/bunny/create-video",
  async (req, res) => {
    try {
      const filmId = Number(req.body?.filmId);

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message: "Film ID bai dace ba.",
        });
      }

      const libraryId =
        process.env.BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env.BUNNY_STREAM_API_KEY;

      if (!libraryId || !apiKey) {
        return res.status(500).json({
          success: false,
          message:
            "Bunny Stream config bai cika ba.",
        });
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },
        });

      if (!film) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      // Idan video ya riga ya samu Bunny ID
      if (film.bunnyVideoId) {
        return res.status(200).json({
          success: true,
          alreadyExists: true,
          bunnyVideoId:
            film.bunnyVideoId,
          webVideoUrl:
            film.webVideoUrl,
        });
      }

      const bunnyResponse =
        await fetch(
          `https://video.bunnycdn.com/library/${libraryId}/videos`,
          {
            method: "POST",

            headers: {
              AccessKey: apiKey,
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              title: film.title,
            }),
          }
        );

      const bunnyData =
        await bunnyResponse.json();

      if (
        !bunnyResponse.ok ||
        !bunnyData?.guid
      ) {
        console.error(
          "❌ BUNNY CREATE VIDEO ERROR:",
          bunnyData
        );

        return res.status(502).json({
          success: false,
          message:
            "An kasa ƙirƙirar video a Bunny Stream.",
        });
      }

      const bunnyVideoId =
        bunnyData.guid;

      const webVideoUrl =
        `https://player.mediadelivery.net/embed/${libraryId}/${bunnyVideoId}`;

      await prisma.film.update({
        where: {
          id: film.id,
        },

        data: {
          bunnyVideoId,
          webVideoUrl,
        },
      });

      console.log(
        "✅ BUNNY VIDEO CREATED:",
        {
          filmId: film.id,
          bunnyVideoId,
        }
      );

      return res.status(200).json({
        success: true,
        filmId: film.id,
        bunnyVideoId,
        webVideoUrl,
      });
    } catch (error) {
      console.error(
        "❌ BUNNY CREATE VIDEO ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen ƙirƙirar Bunny video.",
      });
    }
  }
);
// ======================================================
// WEB - MY MOVIES
// ======================================================

app.get(
  "/api/web/my-movies",
  optionalMovieSession,
  async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const webUserId = Number(
        req.query.webUserId
      );

      if (
        !Number.isInteger(webUserId) ||
        webUserId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Web User ID bai dace ba.",
        });
      }

      const user =
        await prisma.webUser.findUnique({
          where: {
            id: webUserId,
          },
          select: {
            id: true,
          },
        });

      if (!user) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan user ba.",
        });
      }

      const purchases =
        await prisma.webPurchase.findMany({
          where: {
            webUserId,
            ...(req.webUser?.id === webUserId ? {} : { film: { hiddenFromCatalog: false } }),
          },

          orderBy: {
            createdAt: "desc",
          },

          include: {
            film: {
            select: {
  id: true,
  title: true,
  description: true,
  category: true,
  price: true,

  posterFileId: true,
  posterUrl: true,

  bunnyVideoId: true,
  webVideoUrl: true,

  featured: true,
  hiddenFromCatalog: true,

  trailerEnabled: true,
  trailerUrl: true,
  trailerBunnyVideoId: true,

  createdAt: true,
},
            },
          },
        });

      const movies =
        purchases.map(
          (purchase) => ({
            ...publicTrailer(purchase.film),

            posterUrl:
  purchase.film.posterUrl ||
  `/api/films/${purchase.film.id}/poster`,
          })
        );

      return res.status(200).json({
        success: true,
        count: movies.length,
        movies,
      });
    } catch (error) {
      console.error(
        "❌ WEB MY MOVIES ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen dauko My Movies.",
      });
    }
  }
);
// ======================================================
// WEB - DIRECT SECURE MOVIE DOWNLOAD
// ======================================================

app.post("/api/web/movies/:filmId/download-ticket", requireWebUser, async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const filmId = Number(req.params.filmId);
  if (!Number.isSafeInteger(filmId) || filmId <= 0) {
    return res.status(400).json({ success: false, message: "Film ID bai dace ba." });
  }
  try {
    const webUserId = req.webUser.id;
    const purchase = await prisma.webPurchase.findUnique({
      where: { webUserId_filmId: { webUserId, filmId } },
    });
    if (!purchase) return res.status(404).json({ success: false, message: "Ba a samu wannan fim ba." });
    const ticket = makeFilmMediaTicket(process.env.BUNNY_STREAM_TOKEN_KEY, webUserId, filmId);
    if (!ticket) return res.status(503).json({ success: false, message: "Download bai shirya ba." });
    return res.json({ success: true, ticket });
  } catch (error) {
    console.error("FILM DOWNLOAD TICKET ERROR:", error.code || error.name);
    return res.status(500).json({ success: false, message: "An kasa shirya download." });
  }
});

app.get(
  "/api/web/movies/:filmId/download",
  optionalMovieSession,
  async (req, res) => {
    try {
      const filmId = Number(
        req.params.filmId
      );

      const webUserId = Number(
        req.query.webUserId
      );

      // =================================
      // VALIDATION
      // =================================

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0 ||
        !Number.isInteger(webUserId) ||
        webUserId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID ko User ID bai dace ba.",
        });
      }

      // JSON mode is used by the web/app client and must come from
      // the signed-in owner of this account.
      if (
        req.query.format === "json" &&
        req.webUser?.id !== webUserId
      ) {
        return res.status(401).json({
          success: false,
          message: "Ka sake shiga account ɗinka kafin download.",
        });
      }
      // =================================
// VERIFY MOVIE ACCESS
// PURCHASE OR ACTIVE PREMIUM
// =================================

const purchase =
  await prisma.webPurchase.findFirst({
    where: {
      webUserId,
      filmId,
    },
  });

const activePremium =
  await hasActivePremium(
    webUserId
  );

if (!purchase && !activePremium) {
  return res.status(403).json({
    success: false,
    message:
      "Sai ka sayi wannan film ko ka kunna Premium.",
  });
}
      // =================================
      // GET FILM
      // =================================

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },

          select: {
            id: true,
            title: true,
            bunnyVideoId: true,
            hiddenFromCatalog: true,
          },
        });

      if (!film) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      if (film.hiddenFromCatalog) {
        res.set("Cache-Control", "private, no-store");
        const allowed = req.webUser?.id === webUserId ||
          validFilmMediaTicket(process.env.BUNNY_STREAM_TOKEN_KEY, req.query.ticket, webUserId, filmId);
        if (!purchase || !allowed) return res.status(404).json({ success: false, message: "Ba a samu wannan fim ba." });
      }

      if (!film.bunnyVideoId) {
        return res.status(404).json({
          success: false,
          message:
            "Wannan film bai haɗu da Bunny Stream ba.",
        });
      }

      // =================================
      // BUNNY CONFIG
      // =================================

      const libraryId =
        process.env.BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env.BUNNY_STREAM_API_KEY;

      const tokenKey =
        process.env.BUNNY_STREAM_TOKEN_KEY;

      const cdnHostname =
        process.env.BUNNY_STREAM_CDN_HOSTNAME;

      if (
        !libraryId ||
        !apiKey ||
        !tokenKey ||
        !cdnHostname
      ) {
        return res.status(500).json({
          success: false,
          message:
            "Bunny download config bai cika ba.",
        });
      }

      // =================================
      // GET BUNNY VIDEO INFO
      // =================================

      const infoResponse =
        await fetch(
          `https://video.bunnycdn.com/library/${libraryId}/videos/${film.bunnyVideoId}`,
          {
            headers: {
              AccessKey: apiKey,
              Accept: "application/json",
            },
          }
        );

      if (!infoResponse.ok) {
        const text =
          await infoResponse.text();

        console.error(
          "❌ BUNNY VIDEO INFO ERROR:",
          infoResponse.status,
          text
        );

        return res.status(502).json({
          success: false,
          message:
            "An kasa samun bayanin film daga Bunny.",
        });
      }

      const bunnyVideo =
        await infoResponse.json();

      // =================================
      // BEST AVAILABLE MP4
      // =================================

      const available =
        String(
          bunnyVideo.availableResolutions ||
            ""
        )
          .split(",")
          .map((item) =>
            item.trim()
          )
          .filter(Boolean);

      const preferred =
        [
          "1080p",
          "720p",
          "480p",
          "360p",
          "240p",
        ].find((resolution) =>
          available.includes(
            resolution
          )
        );

      if (!preferred) {
        return res.status(409).json({
          success: false,
          message:
            "Film bai gama processing ba tukuna.",
        });
      }

      // =================================
      // BUILD SIGNED BUNNY URL
      // =================================

      const hostname =
        cdnHostname
          .replace(/^https?:\/\//, "")
          .replace(/\/+$/, "");

      const bunnyPath =
        `/${film.bunnyVideoId}/play_${preferred}.mp4`;

      // Same Bunny CDN token scheme as the working Telegram download:
      // base64url(sha256(tokenKey + path + expires)).
      // (The old HS256 token + a dangling "+" that appended
      // "undefined" to the URL made every web download fail.)
      const expires =
        Math.floor(Date.now() / 1000) +
        3 * 60 * 60;

      const token = crypto
        .createHash("sha256")
        .update(tokenKey + bunnyPath + expires)
        .digest("base64url");

      const bunnyDownloadUrl =
        `https://${hostname}${bunnyPath}` +
        `?token=${encodeURIComponent(token)}` +
        `&expires=${expires}`;

      console.log("⬇️ DIRECT BUNNY DOWNLOAD:", {
        webUserId,
        filmId,
        resolution: preferred,
      });

      const safeName =
        String(film.title || `nigfilm-${film.id}`)
          .replace(/[^\w\s.-]+/g, "")
          .trim()
          .replace(/\s+/g, "-")
          .slice(0, 80) || `nigfilm-${film.id}`;

      // The web/app client asks for JSON so it can show errors
      // and open the signed URL itself.
      if (req.query.format === "json") {
        res.set("Cache-Control", "private, no-store");
        // downloadUrl streams the same MP4 through this server with
        // "Content-Disposition: attachment", so the browser saves the
        // file instead of opening a video player.
        const fileTicket = makeWebDownloadTicket(tokenKey, webUserId, film.id, preferred);
        return res.json({
          success: true,
          url: bunnyDownloadUrl,
          downloadUrl:
            `${publicApiBase(req)}/api/web/movies/${film.id}/file` +
            `?t=${encodeURIComponent(fileTicket)}`,
          filename: `${safeName}.mp4`,
          resolution: preferred,
        });
      }

      return res.redirect(302, bunnyDownloadUrl);
     
    } catch (error) {
      console.error(
        "❌ DIRECT DOWNLOAD ERROR:",
        error
      );

      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          message:
            "An samu matsala wajen download film.",
        });
      }
    }
  }
);
// ======================================================
// WEB - FORCED FILE DOWNLOAD (Content-Disposition: attachment)
// ======================================================
// Bunny's CDN serves MP4s inline, so a browser plays them instead of
// saving them. This route streams the signed Bunny MP4 through the API
// with an attachment header. The ticket is issued by the JSON download
// route above only after the purchase/Premium check, is bound to the
// user, film and quality, and expires after 6 hours. Range requests are
// passed through, so Chrome can pause/resume and nothing is buffered.

const WEB_DOWNLOAD_TTL_MS = 6 * 60 * 60 * 1000;
const WEB_DOWNLOAD_RESOLUTIONS = new Set(["1080p", "720p", "480p", "360p", "240p"]);

function webDownloadSignature(secret, userId, filmId, resolution, expires) {
  return crypto
    .createHmac("sha256", String(secret))
    .update(`web-file:${userId}:${filmId}:${resolution}:${expires}`)
    .digest("base64url");
}

function makeWebDownloadTicket(secret, userId, filmId, resolution, now = Date.now()) {
  const expires = now + WEB_DOWNLOAD_TTL_MS;
  return [userId, resolution, expires, webDownloadSignature(secret, userId, filmId, resolution, expires)].join(".");
}

function readWebDownloadTicket(secret, value, filmId, now = Date.now()) {
  const parts = String(value || "").split(".");
  if (!secret || parts.length !== 4) return null;
  const [userIdText, resolution, expiresText, mac] = parts;
  const userId = Number(userIdText);
  const expires = Number(expiresText);
  if (!Number.isSafeInteger(userId) || userId <= 0) return null;
  if (!WEB_DOWNLOAD_RESOLUTIONS.has(resolution)) return null;
  if (!Number.isSafeInteger(expires) || expires <= now) return null;
  const expected = Buffer.from(webDownloadSignature(secret, userId, filmId, resolution, expires));
  const supplied = Buffer.from(String(mac));
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
  return { userId, resolution };
}

function publicApiBase(req) {
  if (process.env.PUBLIC_API_URL) return process.env.PUBLIC_API_URL.replace(/\/+$/, "");
  const proto = String(req.headers["x-forwarded-proto"] || req.protocol || "https").split(",")[0].trim();
  return `${proto}://${req.get("host")}`;
}

function attachmentHeader(title, filmId) {
  const base = String(title || `NIGFILM ${filmId}`)
    .replace(/[\u0000-\u001f\u007f"\\/:*?<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100) || `NIGFILM ${filmId}`;
  const ascii = base.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").trim() || `NIGFILM ${filmId}`;
  return `attachment; filename="${ascii}.mp4"; filename*=UTF-8''${encodeURIComponent(`${base}.mp4`)}`;
}

app.get("/api/web/movies/:filmId/file", async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  const filmId = Number(req.params.filmId);
  const tokenKey = process.env.BUNNY_STREAM_TOKEN_KEY;
  const cdnHostname = process.env.BUNNY_STREAM_CDN_HOSTNAME;

  if (!Number.isSafeInteger(filmId) || filmId <= 0) {
    return res.status(400).send("Film ID bai dace ba.");
  }
  if (!tokenKey || !cdnHostname) {
    return res.status(503).send("Bunny download config bai cika ba.");
  }

  const ticket = readWebDownloadTicket(tokenKey, req.query.t, filmId);
  if (!ticket) {
    return res.status(403).send("Download link ya kare. Koma app ka sake danna Download.");
  }

  const controller = new AbortController();
  res.on("close", () => controller.abort());

  try {
    const film = await prisma.film.findUnique({
      where: { id: filmId },
      select: { id: true, title: true, bunnyVideoId: true },
    });
    if (!film?.bunnyVideoId) {
      return res.status(404).send("Ba a samu wannan film ba.");
    }

    const hostname = cdnHostname.replace(/^https?:\/\//, "").replace(/\/+$/, "");
    const bunnyPath = `/${film.bunnyVideoId}/play_${ticket.resolution}.mp4`;
    const expires = Math.floor(Date.now() / 1000) + 3 * 60 * 60;
    const token = crypto
      .createHash("sha256")
      .update(tokenKey + bunnyPath + expires)
      .digest("base64url");
    const bunnyUrl = `https://${hostname}${bunnyPath}?token=${encodeURIComponent(token)}&expires=${expires}`;

    const headers = { "Accept-Encoding": "identity" };
    if (req.headers.range) headers.Range = String(req.headers.range);
    if (req.headers["if-range"]) headers["If-Range"] = String(req.headers["if-range"]);

    const upstream = await globalThis.fetch(bunnyUrl, {
      method: req.method === "HEAD" ? "HEAD" : "GET",
      headers,
      signal: controller.signal,
    });

    if (![200, 206].includes(upstream.status)) {
      await upstream.body?.cancel().catch(() => {});
      console.error("WEB FILE DOWNLOAD BUNNY STATUS:", upstream.status, { filmId });
      if (upstream.status === 416) {
        const contentRange = upstream.headers.get("content-range");
        if (contentRange) res.set("Content-Range", contentRange);
        return res.status(416).end();
      }
      return res.status(502).send("An kasa samun film daga Bunny. A sake gwadawa.");
    }

    res.status(upstream.status);
    res.set({
      "Content-Type": "video/mp4",
      "Content-Disposition": attachmentHeader(film.title, film.id),
      "Accept-Ranges": "bytes",
      "X-Content-Type-Options": "nosniff",
    });
    for (const name of ["content-length", "content-range", "last-modified", "etag"]) {
      const value = upstream.headers.get(name);
      if (value) res.set(name, value);
    }

    if (req.method === "HEAD" || !upstream.body) {
      return res.end();
    }

    console.log("⬇️ WEB FILE DOWNLOAD:", {
      webUserId: ticket.userId,
      filmId,
      resolution: ticket.resolution,
      range: req.headers.range || null,
    });

    const { pipeline } = await import("node:stream/promises");
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch (error) {
    if (controller.signal.aborted || error?.code === "ERR_STREAM_PREMATURE_CLOSE") {
      return undefined; // the user cancelled or lost connection
    }
    console.error("WEB FILE DOWNLOAD ERROR:", error?.code || error?.name || error);
    if (!res.headersSent) {
      return res.status(500).send("An samu matsala wajen download film.");
    }
    res.destroy(error);
  }
  return undefined;
});

// ======================================================
// ADMIN - GET ALL FILMS FOR MANAGEMENT
// ======================================================

app.get(
  "/api/admin/films",
  requireAdmin,
  async (req, res) => {
    try {
      const films =
        await prisma.film.findMany({
          orderBy: {
            createdAt: "desc",
          },

          select: {
            id: true,
            title: true,
            description: true,
            category: true,
            price: true,

            posterFileId: true,
            posterUrl: true,

            bunnyVideoId: true,
            webVideoUrl: true,

            featured: true,
            hiddenFromCatalog: true,

            trailerEnabled: true,
            trailerUrl: true,
            trailerBunnyVideoId: true,

            createdAt: true,
            updatedAt: true,
          },
        });

      const result =
        films.map((film) => ({
          ...film,

          posterUrl:
            film.posterUrl ||
            `/api/films/${film.id}/poster`,
        }));

      return res.status(200).json({
        success: true,
        count: result.length,
        films: result,
      });
    } catch (error) {
      console.error(
        "❌ ADMIN GET FILMS ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen ɗauko fina-finai na Admin.",
      });
    }
  }
);

// ======================================================
// ADMIN - UPDATE FILM
// ======================================================

app.patch(
  "/api/admin/films/:filmId",
  requireAdmin,
  async (req, res) => {
    try {
      const filmId =
        Number(req.params.filmId);

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      const existingFilm =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },

          select: {
            id: true,
          },
        });

      if (!existingFilm) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      const title =
        req.body?.title !== undefined
          ? String(
              req.body.title
            ).trim()
          : undefined;

      const description =
        req.body?.description !==
        undefined
          ? String(
              req.body.description
            ).trim()
          : undefined;

      const category =
        req.body?.category !== undefined
          ? String(
              req.body.category
            ).trim()
          : undefined;

      let price;

      if (
        req.body?.price !== undefined
      ) {
        price =
          Number(req.body.price);

        if (
          !Number.isInteger(price) ||
          price < 0
        ) {
          return res.status(400).json({
            success: false,
            message:
              "Price bai dace ba.",
          });
        }
      }
           let studioId;

      if (req.body?.studioId !== undefined) {
        if (
          req.body.studioId === null ||
          req.body.studioId === ""
        ) {
          studioId = null;
        } else {
          studioId = Number(req.body.studioId);

          if (
            !Number.isInteger(studioId) ||
            studioId <= 0
          ) {
            return res.status(400).json({
              success: false,
              message:
                "Studio ID bai dace ba.",
            });
          }

          const studio =
            await prisma.studio.findUnique({
              where: {
                id: studioId,
              },
              select: {
                id: true,
              },
            });

          if (!studio) {
            return res.status(404).json({
              success: false,
              message:
                "Ba a samu wannan studio/company ba.",
            });
          }
        }
      }
      let featured;

      if (
        req.body?.featured !== undefined
      ) {
        if (
          typeof req.body.featured !==
          "boolean"
        ) {
          return res.status(400).json({
            success: false,
            message:
              "Featured ya zama true ko false.",
          });
        }

        featured =
          req.body.featured;
      }

      if (
        title !== undefined &&
        title.length < 1
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Title ba zai zama empty ba.",
        });
      }

      if (
        description !== undefined &&
        description.length < 1
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Description ba zai zama empty ba.",
        });
      }

      if (
        category !== undefined &&
        category.length < 1
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Category ba zai zama empty ba.",
        });
      }

      const data = {};

      if (title !== undefined) {
        data.title = title;
      }

      if (
        description !== undefined
      ) {
        data.description =
          description;
      }

      if (category !== undefined) {
        data.category = category;
      }

      if (price !== undefined) {
        data.price = price;
      }

      if (featured !== undefined) {
        data.featured =
          featured;
      }
           if (studioId !== undefined) {
        data.studioId = studioId;
      }
      if (
        Object.keys(data).length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Babu wani bayani da aka turo domin update.",
        });
      }

      const updatedFilm =
        await prisma.film.update({
          where: {
            id: filmId,
          },

          data,

          select: {
            id: true,
            title: true,
            description: true,
                        category: true,
            price: true,
            studioId: true,

            studio: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },

            posterFileId: true,
            posterUrl: true,

            bunnyVideoId: true,
            webVideoUrl: true,

            featured: true,
            hiddenFromCatalog: true,

            trailerEnabled: true,
            trailerUrl: true,
            trailerBunnyVideoId: true,

            createdAt: true,
            updatedAt: true,
          },
        });

      return res.status(200).json({
        success: true,

        message:
          "An gyara film cikin nasara.",

        film: {
          ...updatedFilm,

          posterUrl:
            updatedFilm.posterUrl ||
            `/api/films/${updatedFilm.id}/poster`,
        },
      });
    } catch (error) {
      console.error(
        "❌ ADMIN UPDATE FILM ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen gyara film.",
      });
    }
  }
);

// ======================================================
// ADMIN - FEATURED ON / OFF
// ======================================================

app.patch(
  "/api/admin/films/:filmId/featured",
  requireAdmin,
  async (req, res) => {
    try {
      const filmId =
        Number(req.params.filmId);

      const featured =
        req.body?.featured;

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      if (
        typeof featured !==
        "boolean"
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Featured ya zama true ko false.",
        });
      }

      const existingFilm =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },

          select: {
            id: true,
          },
        });

      if (!existingFilm) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      const film =
        await prisma.film.update({
          where: {
            id: filmId,
          },

          data: {
            featured,
          },

          select: {
            id: true,
            title: true,
            featured: true,
          },
        });

      return res.status(200).json({
        success: true,

        message:
          featured
            ? "An saka film a Featured."
            : "An cire film daga Featured.",

        film,
      });
    } catch (error) {
      console.error(
        "❌ ADMIN FEATURED ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen canza Featured.",
      });
    }
  }
);
// ======================================================
// ADMIN - ADD NEW FILM
// ======================================================

app.post(
  "/api/admin/films",
  requireAdmin,
  async (req, res) => {
    try {
      const title =
        String(
          req.body?.title || ""
        ).trim();

      const description =
        String(
          req.body?.description || ""
        ).trim();

      const category =
        String(
          req.body?.category || ""
        ).trim();

      const price =
        Number(
          req.body?.price
        );

      const featured =
        req.body?.featured === true;

      // =================================
      // STUDIO / COMPANY
      // =================================

      const rawStudioId =
        req.body?.studioId;

      let studioId = null;

      if (
        rawStudioId !== undefined &&
        rawStudioId !== null &&
        rawStudioId !== ""
      ) {
        studioId =
          Number(rawStudioId);

        if (
          !Number.isInteger(studioId) ||
          studioId <= 0
        ) {
          return res.status(400).json({
            success: false,
            message:
              "Studio ID bai dace ba.",
          });
        }

        const studio =
          await prisma.studio.findUnique({
            where: {
              id: studioId,
            },
          });

        if (!studio) {
          return res.status(404).json({
            success: false,
            message:
              "Ba a samu wannan studio/company ba.",
          });
        }

        if (!studio.active) {
          return res.status(400).json({
            success: false,
            message:
              "Wannan studio/company ba ya aiki a yanzu.",
          });
        }
      }

      // =================================
      // VALIDATION
      // =================================

      if (!title) {
        return res.status(400).json({
          success: false,
          message:
            "Ka saka sunan film.",
        });
      }

      if (!description) {
        return res.status(400).json({
          success: false,
          message:
            "Ka saka description.",
        });
      }

      if (!category) {
        return res.status(400).json({
          success: false,
          message:
            "Ka saka category.",
        });
      }

      if (
        !Number.isInteger(price) ||
        price < 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Ka saka price mai kyau.",
        });
      }

      // =================================
      // CREATE FILM
      // =================================

      const film =
        await prisma.film.create({
          data: {
            title,
            description,
            category,
            studioId,
            price,
            featured,

            posterFileId: null,
            posterUrl: null,

            bunnyVideoId: null,
            webVideoUrl: null,

            trailerEnabled: false,
            trailerUrl: null,
            trailerBunnyVideoId: null,
          },

          select: {
            id: true,
            title: true,
            description: true,
            category: true,

            studioId: true,

            studio: {
              select: {
                id: true,
                name: true,
                slug: true,
                logoUrl: true,
              },
            },

            price: true,

            posterFileId: true,
            posterUrl: true,

            bunnyVideoId: true,
            webVideoUrl: true,

            featured: true,

            trailerEnabled: true,
            trailerUrl: true,
            trailerBunnyVideoId: true,

            createdAt: true,
            updatedAt: true,
          },
        });

      console.log(
        "✅ ADMIN FILM CREATED:",
        film.id,
        film.title,
        film.studio?.name || "No studio"
      );

      return res.status(201).json({
        success: true,

        message:
          "An ƙirƙiri sabon film cikin nasara.",

        film: {
          ...film,

          posterUrl:
            film.posterUrl ||
            `/api/films/${film.id}/poster`,
        },
      });
    } catch (error) {
      console.error(
        "❌ ADMIN CREATE FILM ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen ƙirƙirar sabon film.",
      });
    }
  }
);
// ======================================================
// REQUIRE WEB USER
// ======================================================

async function requireWebUser(
  req,
  res,
  next
) {
  try {
    const authorization =
      String(
        req.headers.authorization ||
          ""
      );

    if (
      !authorization.startsWith(
        "Bearer "
      )
    ) {
      return res.status(401).json({
        success: false,
        message:
          "Authentication required.",
      });
    }

    const token =
      authorization
        .slice(7)
        .trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message:
          "Session token bai samu ba.",
      });
    }

    const tokenHash =
      hashSessionToken(token);

    const session =
      await prisma.webSession.findUnique({
        where: {
          tokenHash,
        },

        include: {
          user: true,
        },
      });

    if (!session) {
      return res.status(401).json({
        success: false,
        message:
          "Session bai dace ba.",
      });
    }

    if (
      session.expiresAt <
      new Date()
    ) {
      await prisma.webSession
        .delete({
          where: {
            id: session.id,
          },
        })
        .catch(() => {});

      return res.status(401).json({
        success: false,
        message:
          "Session ya kare.",
      });
    }

    req.webUser =
      session.user;

    req.webSession =
      session;

    return next();
  } catch (error) {
    console.error(
      "❌ REQUIRE WEB USER ERROR:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "An samu matsala wajen tabbatar da account.",
    });
  }
}
// ======================================================
// NIGFILM PREMIUM PLANS
// ======================================================
const PREMIUM_PLANS = {
  WEEKLY: {
    name: "Weekly",
    amount: 800,
    durationDays: 7,
  },

  MONTHLY: {
    name: "Monthly",
    amount: 2000,
    durationDays: 30,
  },

  YEARLY: {
    name: "Yearly",
    amount: 25000,
    durationDays: 365,
  },
};
// ======================================================
// PREMIUM EXPIRY CALCULATOR
// ======================================================

function getPremiumExpiryDate(
  planKey,
  startDate = new Date()
) {
  const plan =
    PREMIUM_PLANS[planKey];

  if (!plan) {
    return null;
  }

  const expiresAt =
    new Date(startDate);

  expiresAt.setDate(
    expiresAt.getDate() +
      Number(plan.durationDays)
  );

  return expiresAt;
}
// ======================================================
// CHECK ACTIVE PREMIUM
// ======================================================

async function getActivePremium(
  webUserId
) {
  const userId =
    Number(webUserId);

  if (
    !Number.isInteger(userId) ||
    userId <= 0
  ) {
    return null;
  }

  const now =
    new Date();

  const subscription =
    await prisma.premiumSubscription.findFirst({
      where: {
        webUserId: userId,

        status: "ACTIVE",

        expiresAt: {
          gt: now,
        },
      },

      orderBy: {
        expiresAt: "desc",
      },
    });

  return subscription || null;
}

async function hasActivePremium(
  webUserId
) {
  const subscription =
    await getActivePremium(
      webUserId
    );

  return Boolean(subscription);
}
// ======================================================
// WATCH 5 ADS - CONFIG
// ======================================================

const AD_UNLOCK_REQUIRED_ADS = 5;
const AD_UNLOCK_DURATION_MS =
  24 * 60 * 60 * 1000;

const AD_ATTEMPT_DURATION_MS =
  10 * 60 * 1000;

// ======================================================
// HASH AD ATTEMPT TOKEN
// ======================================================

function hashAdAttemptToken(token) {
  return crypto
    .createHash("sha256")
    .update(String(token || ""))
    .digest("hex");
}

// ======================================================
// CHECK ACTIVE AD MOVIE UNLOCK
// ======================================================

async function getActiveAdMovieUnlock(
  webUserId,
  filmId
) {
  const userId = Number(webUserId);
  const movieId = Number(filmId);

  if (
    !Number.isInteger(userId) ||
    userId <= 0 ||
    !Number.isInteger(movieId) ||
    movieId <= 0
  ) {
    return null;
  }

  const now = new Date();

  const unlock =
    await prisma.adMovieUnlock.findUnique({
      where: {
        webUserId_filmId: {
          webUserId: userId,
          filmId: movieId,
        },
      },
    });

  if (!unlock) {
    return null;
  }

  if (
    unlock.status === "UNLOCKED" &&
    unlock.expiresAt &&
    unlock.expiresAt > now
  ) {
    return unlock;
  }

  if (
    unlock.status === "UNLOCKED" &&
    (!unlock.expiresAt ||
      unlock.expiresAt <= now)
  ) {
    await prisma.adMovieUnlock.update({
      where: {
        id: unlock.id,
      },
      data: {
        status: "EXPIRED",
      },
    });

    return null;
  }

  return null;
}

async function hasActiveAdMovieUnlock(
  webUserId,
  filmId
) {
  const unlock =
    await getActiveAdMovieUnlock(
      webUserId,
      filmId
    );

  return Boolean(unlock);
}
// =================================
// REQUIRE ADMIN
// =================================

async function requireAdmin(
  req,
  res,
  next
) {
  try {
    const authorization =
      String(
        req.headers.authorization ||
          ""
      );

    if (
      !authorization.startsWith(
        "Bearer "
      )
    ) {
      return res.status(401).json({
        success: false,
        message:
          "Authentication required.",
      });
    }

    const token =
      authorization
        .slice(7)
        .trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message:
          "Session token bai samu ba.",
      });
    }

    const tokenHash =
      hashSessionToken(token);

    const session =
      await prisma.webSession.findUnique({
        where: {
          tokenHash,
        },

        include: {
          user: true,
        },
      });

    if (!session) {
      return res.status(401).json({
        success: false,
        message:
          "Session bai dace ba.",
      });
    }

    if (
      session.expiresAt <
      new Date()
    ) {
      await prisma.webSession
        .delete({
          where: {
            id: session.id,
          },
        })
        .catch(() => {});

      return res.status(401).json({
        success: false,
        message:
          "Session ya ƙare.",
      });
    }

    if (
      session.user.role !==
      "ADMIN"
    ) {
      return res.status(403).json({
        success: false,
        message:
          "Admin access required.",
      });
    }

    req.webUser =
      session.user;

    req.webSession =
      session;

    return next();
  } catch (error) {
    console.error(
      "❌ REQUIRE ADMIN ERROR:",
      error
    );

    return res.status(500).json({
      success: false,
      message:
        "An samu matsala wajen tabbatar da Admin.",
    });
  }
}
// ======================================================
// WATCH 5 ADS - GET UNLOCK STATUS
// ======================================================

app.get(
  "/api/web/ads/unlock-status/:filmId",
  requireWebUser,
  async (req, res) => {
    try {
      const webUserId = req.webUser.id;
      const filmId = Number(
        req.params.filmId
      );

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
            hiddenFromCatalog: false,
          },
          select: {
            id: true,
          },
        });

      if (!film) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      let unlock =
        await prisma.adMovieUnlock.findUnique({
          where: {
            webUserId_filmId: {
              webUserId,
              filmId,
            },
          },
        });

      const now = new Date();

      if (
        unlock?.status === "UNLOCKED" &&
        unlock.expiresAt &&
        unlock.expiresAt <= now
      ) {
        unlock =
          await prisma.adMovieUnlock.update({
            where: {
              id: unlock.id,
            },
            data: {
              status: "EXPIRED",
              watchedAds: 0,
              unlockedAt: null,
              expiresAt: null,
            },
          });
      }

      const active =
        unlock?.status === "UNLOCKED" &&
        unlock?.expiresAt &&
        unlock.expiresAt > now;

      return res.status(200).json({
        success: true,

        filmId,

        watchedAds:
          active
            ? AD_UNLOCK_REQUIRED_ADS
            : Math.min(
                unlock?.watchedAds || 0,
                AD_UNLOCK_REQUIRED_ADS
              ),

        requiredAds:
          AD_UNLOCK_REQUIRED_ADS,

        unlocked:
          Boolean(active),

        expiresAt:
          active
            ? unlock.expiresAt
            : null,
      });
    } catch (error) {
      console.error(
        "❌ AD UNLOCK STATUS ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen duba Ad Unlock.",
      });
    }
  }
);

// ======================================================
// WATCH 5 ADS - START ATTEMPT
// ======================================================

app.post(
  "/api/web/ads/start-attempt",
  requireWebUser,
  async (req, res) => {
    try {
      const webUserId = req.webUser.id;
      const filmId = Number(
        req.body?.filmId
      );

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
            hiddenFromCatalog: false,
          },
          select: {
            id: true,
          },
        });

      if (!film) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      const purchase =
        await prisma.webPurchase.findUnique({
          where: {
            webUserId_filmId: {
              webUserId,
              filmId,
            },
          },
          select: {
            id: true,
          },
        });

      const premium =
        await hasActivePremium(
          webUserId
        );

      if (purchase || premium) {
        return res.status(200).json({
          success: true,
          alreadyHasAccess: true,
          message:
            "Kana da damar kallon wannan film tuni.",
        });
      }

      const existingUnlock =
        await getActiveAdMovieUnlock(
          webUserId,
          filmId
        );

      if (existingUnlock) {
        return res.status(200).json({
          success: true,
          alreadyUnlocked: true,
          watchedAds:
            AD_UNLOCK_REQUIRED_ADS,
          requiredAds:
            AD_UNLOCK_REQUIRED_ADS,
          expiresAt:
            existingUnlock.expiresAt,
        });
      }

      await prisma.adRewardAttempt.updateMany({
        where: {
          webUserId,
          filmId,
          status: "PENDING",
          expiresAt: {
            lte: new Date(),
          },
        },
        data: {
          status: "EXPIRED",
        },
      });

      const existingPending =
        await prisma.adRewardAttempt.findFirst({
          where: {
            webUserId,
            filmId,
            status: "PENDING",
            expiresAt: {
              gt: new Date(),
            },
          },
          orderBy: {
            createdAt: "desc",
          },
        });

      if (existingPending) {
        return res.status(409).json({
          success: false,
          message:
            "Akwai Ad attempt da bai gama ba tukuna.",
        });
      }

      const rawToken =
        crypto
          .randomBytes(32)
          .toString("hex");

      const attemptTokenHash =
        hashAdAttemptToken(
          rawToken
        );

      const expiresAt =
        new Date(
          Date.now() +
            AD_ATTEMPT_DURATION_MS
        );

      await prisma.adRewardAttempt.create({
        data: {
          webUserId,
          filmId,
          attemptTokenHash,
          status: "PENDING",
          expiresAt,
        },
      });

      return res.status(201).json({
        success: true,
        attemptToken: rawToken,
        expiresAt,
      });
    } catch (error) {
      console.error(
        "❌ START AD ATTEMPT ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen fara Ad.",
      });
    }
  }
);

// ======================================================
// WATCH 5 ADS - COMPLETE ATTEMPT
// ======================================================

app.post(
  "/api/web/ads/complete-attempt",
  requireWebUser,
  async (req, res) => {
    try {
      const webUserId = req.webUser.id;

      const filmId = Number(
        req.body?.filmId
      );

      const attemptToken =
        String(
          req.body?.attemptToken || ""
        ).trim();

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0 ||
        !attemptToken
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Ad completion request bai cika ba.",
        });
      }

      const attemptTokenHash =
        hashAdAttemptToken(
          attemptToken
        );

      const attempt =
        await prisma.adRewardAttempt.findUnique({
          where: {
            attemptTokenHash,
          },
        });

      if (
        !attempt ||
        attempt.webUserId !== webUserId ||
        attempt.filmId !== filmId
      ) {
        return res.status(403).json({
          success: false,
          message:
            "Ad attempt bai dace ba.",
        });
      }

      if (attempt.status === "REWARDED") {
        return res.status(409).json({
          success: false,
          message:
            "An riga an kirga wannan Ad.",
        });
      }

      if (attempt.status !== "PENDING") {
        return res.status(409).json({
          success: false,
          message:
            "Wannan Ad attempt baya aiki.",
        });
      }

      if (
        attempt.expiresAt <= new Date()
      ) {
        await prisma.adRewardAttempt.update({
          where: {
            id: attempt.id,
          },
          data: {
            status: "EXPIRED",
          },
        });

        return res.status(410).json({
          success: false,
          message:
            "Lokacin wannan Ad attempt ya kare.",
        });
      }

      const result =
        await prisma.$transaction(
          async (tx) => {
            const freshAttempt =
              await tx.adRewardAttempt.findUnique({
                where: {
                  id: attempt.id,
                },
              });

            if (
              !freshAttempt ||
              freshAttempt.status !==
                "PENDING" ||
              freshAttempt.expiresAt <=
                new Date()
            ) {
              return {
                counted: false,
              };
            }

            await tx.adRewardAttempt.update({
              where: {
                id: freshAttempt.id,
              },
              data: {
                status: "REWARDED",
                rewardedAt:
                  new Date(),
              },
            });

            let unlock =
              await tx.adMovieUnlock.upsert({
                where: {
                  webUserId_filmId: {
                    webUserId,
                    filmId,
                  },
                },

                create: {
                  webUserId,
                  filmId,
                  watchedAds: 1,
                  requiredAds:
                    AD_UNLOCK_REQUIRED_ADS,
                  status:
                    "IN_PROGRESS",
                },

                update: {
                  watchedAds: {
                    increment: 1,
                  },
                  requiredAds:
                    AD_UNLOCK_REQUIRED_ADS,
                  status:
                    "IN_PROGRESS",
                  unlockedAt: null,
                  expiresAt: null,
                },
              });

            const watchedAds =
              Math.min(
                unlock.watchedAds,
                AD_UNLOCK_REQUIRED_ADS
              );

            if (
              watchedAds >=
              AD_UNLOCK_REQUIRED_ADS
            ) {
              const unlockedAt =
                new Date();

              const expiresAt =
                new Date(
                  unlockedAt.getTime() +
                    AD_UNLOCK_DURATION_MS
                );

              unlock =
                await tx.adMovieUnlock.update({
                  where: {
                    id: unlock.id,
                  },
                  data: {
                    watchedAds:
                      AD_UNLOCK_REQUIRED_ADS,
                    status:
                      "UNLOCKED",
                    unlockedAt,
                    expiresAt,
                  },
                });
            }

            return {
              counted: true,
              unlock,
            };
          }
        );

      if (!result.counted) {
        return res.status(409).json({
          success: false,
          message:
            "Ba a kirga wannan Ad ba.",
        });
      }

      const unlocked =
        result.unlock.status ===
        "UNLOCKED";

      return res.status(200).json({
        success: true,

        counted: true,

        watchedAds:
          Math.min(
            result.unlock.watchedAds,
            AD_UNLOCK_REQUIRED_ADS
          ),

        requiredAds:
          AD_UNLOCK_REQUIRED_ADS,

        unlocked,

        expiresAt:
          unlocked
            ? result.unlock.expiresAt
            : null,

        message:
          unlocked
            ? "An bude film na awa 24."
            : `Ka kalli ${result.unlock.watchedAds}/${AD_UNLOCK_REQUIRED_ADS} Ads.`,
      });
    } catch (error) {
      console.error(
        "❌ COMPLETE AD ATTEMPT ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen kirga Ad.",
      });
    }
  }
);
// ======================================================
// PUSH NOTIFICATIONS - REGISTER DEVICE
// ======================================================

app.post(
  "/api/web/push/register",
  requireWebUser,
  async (req, res) => {
    try {
      const webUserId = req.webUser.id;

      const token = String(
        req.body?.token || ""
      ).trim();

      const platform = String(
        req.body?.platform || "android"
      )
        .trim()
        .toLowerCase();

      if (token.length < 20 || token.length > 4096) {
        return res.status(400).json({
          success: false,
          message: "FCM token bai dace ba.",
        });
      }

      if (
        !["android", "ios"].includes(platform)
      ) {
        return res.status(400).json({
          success: false,
          message: "Platform bai dace ba.",
        });
      }

      const device =
        await prisma.pushDevice.upsert({
          where: {
            token,
          },

          update: {
            webUserId,
            platform,
            enabled: true,
          },

          create: {
            webUserId,
            token,
            platform,
            enabled: true,
          },

          select: {
            id: true,
            platform: true,
            enabled: true,
            updatedAt: true,
          },
        });

      return res.status(200).json({
        success: true,
        message:
          "Push notification device registered.",
        device,
      });
    } catch (error) {
      console.error(
        "❌ PUSH DEVICE REGISTER ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen ajiye notification device.",
      });
    }
  }
);
// ======================================================
// WEB PREMIUM - GET PREMIUM STATUS
// ======================================================

app.get(
  "/api/web/premium/status",
  requireWebUser,
  async (req, res) => {
    try {
      const webUserId =
        req.webUser.id;

      const subscription =
        await getActivePremium(
          webUserId
        );

      if (!subscription) {
        return res.status(200).json({
          success: true,
          premium: false,
          subscription: null,
        });
      }

      return res.status(200).json({
        success: true,

        premium: true,

        subscription: {
          id:
            subscription.id,

          plan:
            subscription.plan,

          status:
            subscription.status,

          amount:
            subscription.amount,

          startsAt:
            subscription.startsAt,

          expiresAt:
            subscription.expiresAt,
        },
      });

    } catch (error) {
      console.error(
        "❌ PREMIUM STATUS ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen duba Premium status.",
      });
    }
  }
);
// ======================================================
// WEB PREMIUM - GET PLANS
// ======================================================

app.get(
  "/api/web/premium/plans",
  requireWebUser,
  async (req, res) => {
    try {
      const plans =
        Object.entries(
          PREMIUM_PLANS
        ).map(
          ([key, value]) => ({
            id: key,
            name: value.name,
            amount: value.amount,
            durationDays:
              value.durationDays,
          })
        );

      return res.status(200).json({
        success: true,
        plans,
      });

    } catch (error) {
      console.error(
        "❌ PREMIUM PLANS ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen dauko Premium plans.",
      });
    }
  }
);
// ======================================================
// WEB PREMIUM - INITIALIZE PAYMENT
// ======================================================

app.post(
  "/api/web/premium/initialize",
  requireWebUser,
  async (req, res) => {
    try {
      const webUserId =
        req.webUser.id;

      const requestedPlan =
        String(
          req.body?.plan || ""
        )
          .trim()
          .toUpperCase();

      // =================================
      // VALIDATE PLAN
      // =================================

      const plan =
        PREMIUM_PLANS[
          requestedPlan
        ];

      if (!plan) {
        return res.status(400).json({
          success: false,
          message:
            "Premium plan bai dace ba.",
        });
      }

      // =================================
      // CHECK PAYSTACK CONFIG
      // =================================

      if (
        !process.env
          .PAYSTACK_SECRET_KEY
      ) {
        console.error(
          "❌ PAYSTACK_SECRET_KEY babu."
        );

        return res.status(500).json({
          success: false,
          message:
            "Paystack bai gama saitawa ba.",
        });
      }

      // =================================
      // CHECK USER
      // =================================

      const user =
        await prisma.webUser.findUnique({
          where: {
            id: webUserId,
          },

          select: {
            id: true,
            fullName: true,
            phone: true,
          },
        });

      if (!user) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan user ba.",
        });
      }

      // =================================
      // CREATE PAYMENT REFERENCE
      // =================================

      const reference =
        `PREMIUM_${user.id}_${requestedPlan}_${Date.now()}_${crypto
          .randomBytes(4)
          .toString("hex")}`;

      // =================================
      // CREATE PREMIUM ORDER
      // =================================

      const order =
        await prisma.premiumOrder.create({
          data: {
            webUserId:
              user.id,

            plan:
              requestedPlan,

            amount:
              Number(
                plan.amount
              ),

            status:
              "pending",

            paymentReference:
              reference,
          },
        });

const returnTo =
  req.body?.returnTo === "app"
    ? "app"
    : "web";

      // =================================
      // INITIALIZE PAYSTACK
      // =================================

      const paystackResponse =
        await fetch(
          "https://api.paystack.co/transaction/initialize",
          {
            method: "POST",

            headers: {
              Authorization:
                `Bearer ${process.env.PAYSTACK_SECRET_KEY.trim()}`,

              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              email:
                `premium${user.id}@nigfilm.app`,

              amount:
                Number(
                  plan.amount
                ) * 100,

              reference,
           callback_url:
  `${PUBLIC_BASE_URL}/premium-payment-success?returnTo=${returnTo}`,
              metadata: {
                type:
                  "web_premium_subscription",

                webUserId:
                  user.id,

                premiumOrderId:
                  order.id,

                plan:
                  requestedPlan,
              },
            }),
          }
        );

      const paystackData =
        await paystackResponse.json();

      // =================================
      // PAYSTACK FAILED
      // =================================

      if (
        !paystackResponse.ok ||
        !paystackData?.status ||
        !paystackData?.data
          ?.authorization_url
      ) {
        console.error(
          "❌ PREMIUM PAYSTACK INITIALIZE ERROR:",
          paystackData
        );

        await prisma.premiumOrder.update({
          where: {
            id: order.id,
          },

          data: {
            status:
              "failed",
          },
        });

        return res.status(502).json({
          success: false,

          message:
            paystackData?.message ||
            "An kasa fara Premium payment.",
        });
      }

      console.log(
        "✅ PREMIUM PAYMENT INITIALIZED:",
        {
          webUserId:
            user.id,

          plan:
            requestedPlan,

          reference,
        }
      );

      // =================================
      // RESPONSE
      // =================================

      return res.status(200).json({
        success: true,

        authorizationUrl:
          paystackData.data
            .authorization_url,

        accessCode:
          paystackData.data
            .access_code,

        reference,

        order: {
          id:
            order.id,

          plan:
            order.plan,

          amount:
            order.amount,

          status:
            order.status,
        },
      });

    } catch (error) {
      console.error(
        "❌ PREMIUM PAYMENT INITIALIZE ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen fara Premium payment.",
      });
    }
  }
);
// ======================================================
// ADMIN - PREPARE BUNNY UPLOAD
// ======================================================

app.post(
  "/api/admin/bunny/prepare-upload",
  async (req, res) => {
    try {
      const filmId = Number(
        req.body?.filmId
      );

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      const libraryId =
        process.env.BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env.BUNNY_STREAM_API_KEY;

      if (!libraryId || !apiKey) {
        return res.status(500).json({
          success: false,
          message:
            "Bunny config bai cika ba.",
        });
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },
        });

      if (!film) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      let bunnyVideoId =
        film.bunnyVideoId;

      // =================================
      // CREATE VIDEO IF NEEDED
      // =================================

      if (!bunnyVideoId) {
        const bunnyResponse =
          await fetch(
            `https://video.bunnycdn.com/library/${libraryId}/videos`,
            {
              method: "POST",

              headers: {
                AccessKey: apiKey,
                "Content-Type":
                  "application/json",
              },

              body: JSON.stringify({
                title: film.title,
              }),
            }
          );

        const bunnyData =
          await bunnyResponse.json();

        if (
          !bunnyResponse.ok ||
          !bunnyData?.guid
        ) {
          console.error(
            "❌ BUNNY CREATE VIDEO ERROR:",
            bunnyData
          );

          return res.status(502).json({
            success: false,
            message:
              "An kasa ƙirƙirar Bunny video.",
          });
        }

        bunnyVideoId =
          bunnyData.guid;

        const webVideoUrl =
          `https://player.mediadelivery.net/embed/` +
          `${libraryId}/` +
          `${bunnyVideoId}`;

        await prisma.film.update({
          where: {
            id: filmId,
          },

          data: {
            bunnyVideoId,
            webVideoUrl,
          },
        });
      }

      // =================================
      // TUS SIGNATURE
      // =================================

      const expirationTime =
        Math.floor(Date.now() / 1000) +
        6 * 60 * 60;

      const signatureString =
        `${libraryId}` +
        `${apiKey}` +
        `${expirationTime}` +
        `${bunnyVideoId}`;

      const signature =
        crypto
          .createHash("sha256")
          .update(signatureString)
          .digest("hex");

      console.log(
        "✅ BUNNY UPLOAD PREPARED:",
        {
          filmId,
          bunnyVideoId,
        }
      );

      return res.status(200).json({
        success: true,

        film: {
          id: film.id,
          title: film.title,
        },

        upload: {
          endpoint:
            "https://video.bunnycdn.com/tusupload",

          libraryId:
            String(libraryId),

          videoId:
            bunnyVideoId,

          authorizationSignature:
            signature,

          authorizationExpire:
            String(expirationTime),
        },
      });
    } catch (error) {
      console.error(
        "❌ PREPARE BUNNY UPLOAD ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen shirya upload.",
      });
    }
  }
);
// ======================================================
// ADMIN - PREPARE BUNNY VIDEO REPLACE
// ======================================================

app.post(
  "/api/admin/bunny/prepare-replace",
  async (req, res) => {
    try {
      // =================================
      // 1. KARƁI FILM ID
      // =================================

      const filmId = Number(
        req.body?.filmId
      );

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      // =================================
      // 2. BUNNY CONFIG
      // =================================

      const libraryId =
        process.env.BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env.BUNNY_STREAM_API_KEY;

      if (!libraryId || !apiKey) {
        return res.status(500).json({
          success: false,
          message:
            "Bunny Stream config bai cika ba.",
        });
      }

      // =================================
      // 3. NEMO FILM A POSTGRESQL
      // =================================

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },

          select: {
            id: true,
            title: true,
            bunnyVideoId: true,
            webVideoUrl: true,
          },
        });

      if (!film) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      // =================================
      // 4. DOLE FILM YA RIGA YA HAƊU DA BUNNY
      // =================================

      if (!film.bunnyVideoId) {
        return res.status(409).json({
          success: false,
          message:
            "Wannan film bai da Bunny Video ID. Ka fara Upload to Bunny kafin Replace.",
        });
      }

      // =================================
      // 5. TABBATAR VIDEO YANA BUNNY
      // =================================

      const bunnyResponse =
        await fetch(
          `https://video.bunnycdn.com/library/${libraryId}/videos/${film.bunnyVideoId}`,
          {
            method: "GET",

            headers: {
              AccessKey: apiKey,
              Accept:
                "application/json",
            },
          }
        );

      if (!bunnyResponse.ok) {
        const errorText =
          await bunnyResponse.text();

        console.error(
          "❌ BUNNY REPLACE CHECK ERROR:",
          bunnyResponse.status,
          errorText
        );

        return res.status(502).json({
          success: false,
          message:
            "An kasa tabbatar da existing Bunny video.",
        });
      }

      const bunnyVideo =
        await bunnyResponse.json();

      // =================================
      // 6. ƘIRƘIRI TUS AUTH EXPIRY
      // =================================

      const expirationTime =
        Math.floor(Date.now() / 1000) +
        6 * 60 * 60;

      // =================================
      // 7. ƘIRƘIRI BUNNY TUS SIGNATURE
      // =================================

      const signatureString =
        `${libraryId}` +
        `${apiKey}` +
        `${expirationTime}` +
        `${film.bunnyVideoId}`;

      const signature =
        crypto
          .createHash("sha256")
          .update(signatureString)
          .digest("hex");

      // =================================
      // 8. LOG
      // =================================

      console.log(
        "♻️ BUNNY REPLACE PREPARED:",
        {
          filmId: film.id,
          title: film.title,
          bunnyVideoId:
            film.bunnyVideoId,
        }
      );

      // =================================
      // 9. TURA TEMP UPLOAD INFO ZUWA FRONTEND
      // =================================

      return res.status(200).json({
        success: true,

        message:
          "Replace upload an shirya.",

        film: {
          id: film.id,
          title: film.title,

          bunnyVideoId:
            film.bunnyVideoId,
        },

        bunny: {
          currentStatus:
            bunnyVideo.status,

          currentProgress:
            bunnyVideo.encodeProgress,
        },

        upload: {
          endpoint:
            "https://video.bunnycdn.com/tusupload",

          libraryId:
            String(libraryId),

          videoId:
            film.bunnyVideoId,

          authorizationSignature:
            signature,

          authorizationExpire:
            String(expirationTime),
        },
      });
    } catch (error) {
      console.error(
        "❌ PREPARE BUNNY REPLACE ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen shirya Replace Video.",
      });
    }
  }
);
// ======================================================
// ADMIN - GET BUNNY VIDEO STATUS
// ======================================================

app.get(
  "/api/admin/bunny/status/:filmId",
  async (req, res) => {
    try {
      const filmId = Number(
        req.params.filmId
      );

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Film ID bai dace ba.",
        });
      }

      // =================================
      // FIND FILM
      // =================================

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },

          select: {
            id: true,
            title: true,
            bunnyVideoId: true,
            webVideoUrl: true,
          },
        });

      if (!film) {
        return res.status(404).json({
          success: false,
          message:
            "Ba a samu wannan film ba.",
        });
      }

      // =================================
      // NOT CONNECTED
      // =================================

      if (!film.bunnyVideoId) {
        return res.status(200).json({
          success: true,

          film: {
            id: film.id,
            title: film.title,
          },

          bunny: {
            connected: false,
            statusCode: null,
            status: "not_connected",
            label: "Not Connected",
            progress: 0,
            playable: false,
            ready: false,
            failed: false,
            resolutions: [],
          },
        });
      }

      // =================================
      // CONFIG
      // =================================

      const libraryId =
        process.env.BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env.BUNNY_STREAM_API_KEY;

      if (!libraryId || !apiKey) {
        return res.status(500).json({
          success: false,
          message:
            "Bunny Stream config bai cika ba.",
        });
      }

      // =================================
      // GET VIDEO FROM BUNNY
      // =================================

      const bunnyResponse =
        await fetch(
          `https://video.bunnycdn.com/library/${libraryId}/videos/${film.bunnyVideoId}`,
          {
            method: "GET",

            headers: {
              AccessKey: apiKey,
              Accept:
                "application/json",
            },
          }
        );

      if (!bunnyResponse.ok) {
        const errorText =
          await bunnyResponse.text();

        console.error(
          "❌ BUNNY STATUS API ERROR:",
          bunnyResponse.status,
          errorText
        );

        return res.status(502).json({
          success: false,
          message:
            "An kasa samun Bunny video status.",
        });
      }

      const video =
        await bunnyResponse.json();

      // =================================
      // STATUS MAP
      // =================================

      const statusMap = {
        0: {
          status: "queued",
          label: "Queued",
        },

        1: {
          status: "processing",
          label: "Processing",
        },

        2: {
          status: "encoding",
          label: "Transcoding",
        },

        3: {
          status: "finished",
          label: "Ready",
        },

        4: {
          status:
            "resolution_finished",
          label: "Playable",
        },

        5: {
          status: "failed",
          label: "Failed",
        },

        6: {
          status:
            "upload_started",
          label: "Upload Started",
        },

        7: {
          status:
            "upload_finished",
          label: "Upload Finished",
        },

        8: {
          status:
            "upload_failed",
          label: "Upload Failed",
        },
      };

      const statusCode =
        Number(video.status);

      const statusInfo =
        statusMap[statusCode] || {
          status: "unknown",
          label: `Status ${statusCode}`,
        };

      // =================================
      // RESOLUTIONS
      // =================================

      const resolutions =
        String(
          video.availableResolutions ||
            ""
        )
          .split(",")
          .map((item) =>
            item.trim()
          )
          .filter(Boolean);

      // =================================
      // FLAGS
      // =================================

      const ready =
        statusCode === 3;

      const playable =
        statusCode === 3 ||
        statusCode === 4;

      const failed =
        statusCode === 5 ||
        statusCode === 8;

      const progress =
        Number.isFinite(
          Number(video.encodeProgress)
        )
          ? Math.max(
              0,
              Math.min(
                100,
                Number(
                  video.encodeProgress
                )
              )
            )
          : ready
            ? 100
            : 0;

      if (playable) {
        announceFilmById({ prisma, filmId: film.id, baseUrl: PUBLIC_BASE_URL });
      }

      console.log(
        "🎬❌ BUNNY STATUS:",
        {
          filmId,
          bunnyVideoId:
            film.bunnyVideoId,
          status:
            statusInfo.label,
          progress,
        }
      );

      return res.status(200).json({
        success: true,

        film: {
          id: film.id,
          title: film.title,
        },

        bunny: {
          connected: true,

          videoId:
            film.bunnyVideoId,

          statusCode,

          status:
            statusInfo.status,

          label:
            statusInfo.label,

          progress,

          playable,

          ready,

          failed,

          resolutions,

          hasMP4Fallback:
            Boolean(
              video.hasMP4Fallback
            ),

          hasOriginal:
            Boolean(
              video.hasOriginal
            ),

          length:
            Number(
              video.length || 0
            ),

          width:
            Number(
              video.width || 0
            ),

          height:
            Number(
              video.height || 0
            ),
        },
      });
    } catch (error) {
      console.error(
        "❌ ADMIN BUNNY STATUS ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen duba Bunny status.",
      });
    }
  }
);
// ======================================================
// ADMIN - PREPARE TRAILER UPLOAD
// ======================================================

app.post(
  "/api/admin/bunny/prepare-trailer-upload",
  requireAdmin,
  async (req, res) => {
    try {
      const filmId = Number(req.body?.filmId);

      if (!Number.isInteger(filmId) || filmId <= 0) {
        return res.status(400).json({
          success: false,
          message: "Film ID bai dace ba.",
        });
      }

      const libraryId =
        process.env.BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env.BUNNY_STREAM_API_KEY;

      if (!libraryId || !apiKey) {
        return res.status(500).json({
          success: false,
          message: "Bunny Stream config bai cika ba.",
        });
      }

      const film = await prisma.film.findUnique({
        where: {
          id: filmId,
        },

        select: {
          id: true,
          title: true,
          trailerBunnyVideoId: true,
          trailerUrl: true,
          trailerEnabled: true,
        },
      });

      if (!film) {
        return res.status(404).json({
          success: false,
          message: "Ba a samu wannan film ba.",
        });
      }

      if (film.trailerBunnyVideoId) {
        return res.status(409).json({
          success: false,
          alreadyExists: true,
          message:
            "Wannan film yana da trailer. Yi amfani da Replace Trailer.",
        });
      }

      // Create a fresh Bunny video for trailer
      const bunnyResponse = await fetch(
        `https://video.bunnycdn.com/library/${libraryId}/videos`,
        {
          method: "POST",

          headers: {
            AccessKey: apiKey,
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            title: `${film.title} - TRAILER`,
          }),
        }
      );

      const bunnyData =
        await bunnyResponse.json();

      if (
        !bunnyResponse.ok ||
        !bunnyData?.guid
      ) {
        console.error(
          "❌ BUNNY TRAILER CREATE ERROR:",
          bunnyData
        );

        return res.status(502).json({
          success: false,
          message:
            "An kasa ƙirƙirar trailer a Bunny Stream.",
        });
      }

      const trailerBunnyVideoId =
        bunnyData.guid;

      const trailerUrl =
        `https://player.mediadelivery.net/embed/` +
        `${libraryId}/` +
        `${trailerBunnyVideoId}`;

      // Store video ID, but do NOT publish until upload succeeds
      await prisma.film.update({
        where: {
          id: filmId,
        },

        data: {
          trailerBunnyVideoId,
          trailerUrl,
          trailerEnabled: false,
        },
      });

      // Create TUS signature
      const expirationTime =
        Math.floor(Date.now() / 1000) +
        6 * 60 * 60;

      const signatureString =
        `${libraryId}` +
        `${apiKey}` +
        `${expirationTime}` +
        `${trailerBunnyVideoId}`;

      const signature =
        crypto
          .createHash("sha256")
          .update(signatureString)
          .digest("hex");

      console.log(
        "✅ TRAILER UPLOAD PREPARED:",
        {
          filmId,
          trailerBunnyVideoId,
        }
      );

      return res.status(200).json({
        success: true,

        film: {
          id: film.id,
          title: film.title,
        },

        upload: {
          endpoint:
            "https://video.bunnycdn.com/tusupload",

          libraryId:
            String(libraryId),

          videoId:
            trailerBunnyVideoId,

          authorizationSignature:
            signature,

          authorizationExpire:
            String(expirationTime),
        },
      });
    } catch (error) {
      console.error(
        "❌ PREPARE TRAILER UPLOAD ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen shirya trailer upload.",
      });
    }
  }
);

// ======================================================
// ADMIN - TRAILER UPLOAD COMPLETE
// ======================================================

app.post(
  "/api/admin/bunny/trailer-upload-complete",
  requireAdmin,
  async (req, res) => {
    try {
      const filmId = Number(req.body?.filmId);

      if (!Number.isInteger(filmId) || filmId <= 0) {
        return res.status(400).json({
          success: false,
          message: "Film ID bai dace ba.",
        });
      }

      const film = await prisma.film.findUnique({
        where: {
          id: filmId,
        },

        select: {
          id: true,
          title: true,
          trailerBunnyVideoId: true,
          trailerUrl: true,
        },
      });

      if (!film) {
        return res.status(404).json({
          success: false,
          message: "Ba a samu wannan film ba.",
        });
      }

      if (!film.trailerBunnyVideoId) {
        return res.status(409).json({
          success: false,
          message:
            "Trailer Bunny Video ID bai samu ba.",
        });
      }

      const updatedFilm =
        await prisma.film.update({
          where: {
            id: filmId,
          },

          data: {
            trailerEnabled: true,
          },

          select: {
            id: true,
            title: true,
            trailerBunnyVideoId: true,
            trailerUrl: true,
            trailerEnabled: true,
          },
        });

      console.log(
        "✅ TRAILER ENABLED:",
        filmId
      );

      return res.status(200).json({
        success: true,
        message:
          "Trailer upload ya gama kuma an kunna shi.",
        film: updatedFilm,
      });
    } catch (error) {
      console.error(
        "❌ TRAILER COMPLETE ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen kammala trailer.",
      });
    }
  }
);

// ======================================================
// ADMIN - PREPARE TRAILER REPLACE
// ======================================================

app.post(
  "/api/admin/bunny/prepare-trailer-replace",
  requireAdmin,
  async (req, res) => {
    try {
      const filmId = Number(req.body?.filmId);

      if (!Number.isInteger(filmId) || filmId <= 0) {
        return res.status(400).json({
          success: false,
          message: "Film ID bai dace ba.",
        });
      }

      const libraryId =
        process.env.BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env.BUNNY_STREAM_API_KEY;

      if (!libraryId || !apiKey) {
        return res.status(500).json({
          success: false,
          message: "Bunny Stream config bai cika ba.",
        });
      }

      const film = await prisma.film.findUnique({
        where: {
          id: filmId,
        },

        select: {
          id: true,
          title: true,
          trailerBunnyVideoId: true,
          trailerUrl: true,
          trailerEnabled: true,
        },
      });

      if (!film) {
        return res.status(404).json({
          success: false,
          message: "Ba a samu wannan film ba.",
        });
      }

      if (!film.trailerBunnyVideoId) {
        return res.status(409).json({
          success: false,
          message:
            "Wannan film bai da trailer. Ka fara Upload Trailer.",
        });
      }

      // Confirm trailer exists in Bunny
      const bunnyResponse = await fetch(
        `https://video.bunnycdn.com/library/${libraryId}/videos/${film.trailerBunnyVideoId}`,
        {
          headers: {
            AccessKey: apiKey,
            Accept: "application/json",
          },
        }
      );

      if (!bunnyResponse.ok) {
        const errorText =
          await bunnyResponse.text();

        console.error(
          "❌ TRAILER REPLACE CHECK ERROR:",
          bunnyResponse.status,
          errorText
        );

        return res.status(502).json({
          success: false,
          message:
            "An kasa tabbatar da existing trailer a Bunny.",
        });
      }

      const expirationTime =
        Math.floor(Date.now() / 1000) +
        6 * 60 * 60;

      const signatureString =
        `${libraryId}` +
        `${apiKey}` +
        `${expirationTime}` +
        `${film.trailerBunnyVideoId}`;

      const signature =
        crypto
          .createHash("sha256")
          .update(signatureString)
          .digest("hex");

      return res.status(200).json({
        success: true,

        film: {
          id: film.id,
          title: film.title,
        },

        upload: {
          endpoint:
            "https://video.bunnycdn.com/tusupload",

          libraryId:
            String(libraryId),

          videoId:
            film.trailerBunnyVideoId,

          authorizationSignature:
            signature,

          authorizationExpire:
            String(expirationTime),
        },
      });
    } catch (error) {
      console.error(
        "❌ PREPARE TRAILER REPLACE ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen shirya Replace Trailer.",
      });
    }
  }
);

// ======================================================
// ADMIN - TRAILER STATUS
// ======================================================

app.get(
  "/api/admin/bunny/trailer-status/:filmId",
  requireAdmin,
  async (req, res) => {
    try {
      const filmId =
        Number(req.params.filmId);

      if (!Number.isInteger(filmId) || filmId <= 0) {
        return res.status(400).json({
          success: false,
          message: "Film ID bai dace ba.",
        });
      }

      const film = await prisma.film.findUnique({
        where: {
          id: filmId,
        },

        select: {
          id: true,
          title: true,
          trailerBunnyVideoId: true,
          trailerUrl: true,
          trailerEnabled: true,
        },
      });

      if (!film) {
        return res.status(404).json({
          success: false,
          message: "Ba a samu wannan film ba.",
        });
      }

      if (!film.trailerBunnyVideoId) {
        return res.status(200).json({
          success: true,

          trailer: {
            connected: false,
            enabled: false,
            videoId: null,
            statusCode: null,
            label: "No Trailer",
            progress: 0,
            ready: false,
            playable: false,
            failed: false,
            resolutions: [],
          },
        });
      }

      const libraryId =
        process.env.BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env.BUNNY_STREAM_API_KEY;

      if (!libraryId || !apiKey) {
        return res.status(500).json({
          success: false,
          message:
            "Bunny Stream config bai cika ba.",
        });
      }

      const bunnyResponse = await fetch(
        `https://video.bunnycdn.com/library/${libraryId}/videos/${film.trailerBunnyVideoId}`,
        {
          headers: {
            AccessKey: apiKey,
            Accept: "application/json",
          },
        }
      );

      if (!bunnyResponse.ok) {
        return res.status(502).json({
          success: false,
          message:
            "An kasa duba trailer a Bunny Stream.",
        });
      }

      const video =
        await bunnyResponse.json();

      const statusCode =
        Number(video.status);

      const labels = {
        0: "Created",
        1: "Uploaded",
        2: "Processing",
        3: "Ready",
        4: "Playable",
        5: "Failed",
        6: "Uploading",
        7: "Queued",
        8: "Failed",
      };

      const ready =
        statusCode === 3;

      const playable =
        statusCode === 3 ||
        statusCode === 4;

      const failed =
        statusCode === 5 ||
        statusCode === 8;

      const progress =
        Number.isFinite(
          Number(video.encodeProgress)
        )
          ? Math.max(
              0,
              Math.min(
                100,
                Number(
                  video.encodeProgress
                )
              )
            )
          : ready
            ? 100
            : 0;

      const resolutions =
        String(
          video.availableResolutions ||
            ""
        )
          .split(",")
          .map((item) =>
            item.trim()
          )
          .filter(Boolean);

      return res.status(200).json({
        success: true,

        trailer: {
          connected: true,

          enabled:
            Boolean(
              film.trailerEnabled
            ),

          videoId:
            film.trailerBunnyVideoId,

          trailerUrl:
            film.trailerUrl,

          statusCode,

          label:
            labels[statusCode] ||
            `Status ${statusCode}`,

          progress,
          ready,
          playable,
          failed,
          resolutions,
        },
      });
    } catch (error) {
      console.error(
        "❌ TRAILER STATUS ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen duba trailer status.",
      });
    }
  }
);

// ======================================================
// ADMIN - ENABLE / DISABLE TRAILER
// ======================================================

app.patch("/api/admin/films/:filmId/visibility", requireAdmin, async (req, res) => {
  const id = Number(req.params.filmId);
  const hiddenFromCatalog = req.body?.hiddenFromCatalog;
  if (!Number.isSafeInteger(id) || id <= 0 || typeof hiddenFromCatalog !== "boolean") {
    return res.status(400).json({ success: false, message: "Film ID ko zaɓin ɓoye fim bai dace ba." });
  }
  try {
    const film = await prisma.film.update({
      where: { id },
      data: { hiddenFromCatalog },
      select: { id: true, hiddenFromCatalog: true },
    });
    return res.json({ success: true, film });
  } catch (error) {
    if (error.code === "P2025") return res.status(404).json({ success: false, message: "Ba a samu wannan fim ba." });
    console.error("FILM VISIBILITY UPDATE ERROR:", error.code || error.name);
    return res.status(500).json({ success: false, message: "An kasa sauya bayyanar fim." });
  }
});

app.patch(
  "/api/admin/films/:filmId/trailer-enabled",
  requireAdmin,
  async (req, res) => {
    try {
      const filmId =
        Number(req.params.filmId);

      const enabled =
        req.body?.enabled === true;

      if (!Number.isInteger(filmId) || filmId <= 0) {
        return res.status(400).json({
          success: false,
          message: "Film ID bai dace ba.",
        });
      }

      const film = await prisma.film.findUnique({
        where: {
          id: filmId,
        },

        select: {
          id: true,
          trailerBunnyVideoId: true,
        },
      });

      if (!film) {
        return res.status(404).json({
          success: false,
          message: "Ba a samu wannan film ba.",
        });
      }

      if (
        enabled &&
        !film.trailerBunnyVideoId
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Ba za a kunna trailer ba saboda babu trailer da aka upload.",
        });
      }

      const updated =
        await prisma.film.update({
          where: {
            id: filmId,
          },

          data: {
            trailerEnabled:
              enabled,
          },

          select: {
            id: true,
            title: true,
            trailerEnabled: true,
            trailerBunnyVideoId: true,
            trailerUrl: true,
          },
        });

      return res.status(200).json({
        success: true,
        message: enabled
          ? "An kunna trailer."
          : "An kashe trailer.",
        film: updated,
      });
    } catch (error) {
      console.error(
        "❌ TRAILER ENABLE/DISABLE ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen canza trailer status.",
      });
    }
  }
);
// ======================================================
// ADMIN BUNNY UPLOAD PAGE
// ======================================================

app.get(
  "/admin/upload-film/:filmId",
  async (req, res) => {
    try {
      const filmId = Number(req.params.filmId);
      const token = String(req.query.token || "");

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0
      ) {
        return res
          .status(400)
          .send("Invalid Film ID");
      }

      if (
        !process.env.ADMIN_UPLOAD_SECRET ||
        token !== process.env.ADMIN_UPLOAD_SECRET
      ) {
        return res
          .status(403)
          .send("Unauthorized");
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },
        });

      if (!film) {
        return res
          .status(404)
          .send("Film not found");
      }

      if (!film.bunnyVideoId) {
        return res
          .status(400)
          .send(
            "Bunny Video ID bai samu ba tukuna."
          );
      }

      return res.status(200).send(`
<!DOCTYPE html>
<html lang="en">

<head>
  <meta charset="UTF-8" />

  <meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
  />

  <title>NIGFILM Upload</title>

  <script src="https://cdn.jsdelivr.net/npm/tus-js-client@4/dist/tus.min.js"></script>

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;

      display: flex;
      align-items: center;
      justify-content: center;

      padding: 20px;

      background: #070707;
      color: white;

      font-family: Arial, sans-serif;
    }

    .card {
      width: 100%;
      max-width: 600px;

      padding: 28px;

      background: #111111;

      border: 1px solid #2a2a2a;
      border-radius: 22px;
    }

    h1 {
      margin-top: 0;

      color: #d4af37;
    }

    .film {
      padding: 14px;

      margin-bottom: 20px;

      background: #181818;

      border-radius: 12px;
    }

    input {
      width: 100%;

      padding: 14px;

      color: white;
      background: #181818;

      border: 1px solid #333;
      border-radius: 11px;
    }

    button {
      width: 100%;

      margin-top: 15px;
      padding: 14px;

      border: none;
      border-radius: 11px;

      background: #d4af37;
      color: #080808;

      font-weight: 900;
      cursor: pointer;
    }

    button:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .progress-wrap {
      width: 100%;
      height: 18px;

      margin-top: 22px;

      overflow: hidden;

      background: #282828;

      border-radius: 30px;
    }

    .progress {
      width: 0%;
      height: 100%;

      background: #d4af37;

      transition: width 0.2s ease;
    }

    .status {
      margin-top: 12px;

      color: #aaa;

      line-height: 1.5;
    }

    .success {
      color: #4ade80;
    }

    .error {
      color: #f87171;
    }
  </style>
</head>

<body>

  <div class="card">

    <h1>
      🎬 NIGFILM Upload
    </h1>

    <div class="film">
      <strong>${escapeHtml(film.title)}</strong>
      <br />
      Film ID: ${film.id}
    </div>

    <input
      id="videoFile"
      type="file"
      accept="video/*"
    />

    <button
      id="uploadButton"
      type="button"
    >
      ⬆️ Upload Film
    </button>

    <div class="progress-wrap">
      <div
        id="progress"
        class="progress"
      ></div>
    </div>

    <div
      id="status"
      class="status"
    >
      Zaɓi video sannan ka danna Upload Film.
    </div>

  </div>

<script>

const filmId = ${film.id};
const token = ${JSON.stringify(token)};

const fileInput =
  document.getElementById("videoFile");

const button =
  document.getElementById("uploadButton");

const progress =
  document.getElementById("progress");

const status =
  document.getElementById("status");

button.addEventListener(
  "click",
  async () => {
    const file =
      fileInput.files[0];

    if (!file) {
      status.className =
        "status error";

      status.textContent =
        "❌ Ka zaɓi film tukuna.";

      return;
    }

    try {
      button.disabled = true;

      status.className =
        "status";

      status.textContent =
        "🔐 Ana karɓar upload credentials...";

      const credentialsResponse =
        await fetch(
          "/api/admin/bunny/upload-credentials",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              filmId,
              token,
            }),
          }
        );

      const credentials =
        await credentialsResponse.json();

      if (!credentialsResponse.ok) {
        throw new Error(
          credentials.message ||
          "An kasa samun upload credentials."
        );
      }

      const upload =
        new tus.Upload(
          file,
          {
            endpoint:
              "https://video.bunnycdn.com/tusupload",

            retryDelays: [
              0,
              3000,
              5000,
              10000,
              20000,
              60000,
            ],

            headers: {
              AuthorizationSignature:
                credentials.signature,

              AuthorizationExpire:
                String(
                  credentials.expirationTime
                ),

              VideoId:
                credentials.videoId,

              LibraryId:
                String(
                  credentials.libraryId
                ),
            },

            metadata: {
              filetype:
                file.type ||
                "video/mp4",

              title:
                file.name,
            },

            removeFingerprintOnSuccess:
              true,

            onError(error) {
              console.error(error);

              button.disabled = false;

              status.className =
                "status error";

              status.textContent =
                "❌ Upload ya samu matsala: " +
                error.message;
            },

            onProgress(
              bytesUploaded,
              bytesTotal
            ) {
              const percent =
                (
                  bytesUploaded /
                  bytesTotal *
                  100
                ).toFixed(2);

              progress.style.width =
                percent + "%";

              status.className =
                "status";

              status.textContent =
                "⬆️ Uploading: " +
                percent +
                "%";
            },

            async onSuccess() {
              progress.style.width =
                "100%";

              status.className =
                "status success";

              status.textContent =
                "✅ Upload ya gama. Bunny yana encoding film ɗin.";

              await fetch(
                "/api/admin/bunny/upload-complete",
                {
                  method: "POST",

                  headers: {
                    "Content-Type":
                      "application/json",
                  },

                  body: JSON.stringify({
                    filmId,
                    token,
                  }),
                }
              );
            },
          }
        );

      const previousUploads =
        await upload.findPreviousUploads();

      if (
        previousUploads.length
      ) {
        status.textContent =
          "♻️ An samu upload na baya. Ana ci gaba daga inda ya tsaya...";

        upload.resumeFromPreviousUpload(
          previousUploads[0]
        );
      }

      upload.start();

    } catch (error) {
      button.disabled = false;

      status.className =
        "status error";

      status.textContent =
        "❌ " + error.message;
    }
  }
);

</script>

</body>
</html>
      `);
    } catch (error) {
      console.error(
        "ADMIN UPLOAD PAGE ERROR:",
        error
      );

      return res
        .status(500)
        .send(
          "Upload page error"
        );
    }
  }
);
// ======================================================
// BUNNY TUS UPLOAD CREDENTIALS
// ======================================================

app.post(
  "/api/admin/bunny/upload-credentials",
  async (req, res) => {
    try {
      const filmId =
        Number(req.body?.filmId);

      const token =
        String(
          req.body?.token || ""
        );

      if (
        token !==
        process.env.ADMIN_UPLOAD_SECRET
      ) {
        return res.status(403).json({
          success: false,
          message:
            "Ba ka da izinin upload.",
        });
      }

      const film =
        await prisma.film.findUnique({
          where: {
            id: filmId,
          },
        });

      if (
        !film ||
        !film.bunnyVideoId
      ) {
        return res.status(404).json({
          success: false,
          message:
            "Film ko Bunny Video ID bai samu ba.",
        });
      }

      const libraryId =
        process.env
          .BUNNY_STREAM_LIBRARY_ID;

      const apiKey =
        process.env
          .BUNNY_STREAM_API_KEY;

      if (
        !libraryId ||
        !apiKey
      ) {
        return res.status(500).json({
          success: false,
          message:
            "Bunny config bai cika ba.",
        });
      }

      // 24 hours domin manyan films
      const expirationTime =
        Math.floor(
          Date.now() / 1000
        ) +
        24 * 60 * 60;

      const signature =
        crypto
          .createHash("sha256")
          .update(
            `${libraryId}${apiKey}${expirationTime}${film.bunnyVideoId}`
          )
          .digest("hex");

      return res.status(200).json({
        success: true,

        videoId:
          film.bunnyVideoId,

        libraryId,

        expirationTime,

        signature,
      });
    } catch (error) {
      console.error(
        "BUNNY UPLOAD CREDENTIALS ERROR:",
        error
      );

      return res.status(500).json({
        success: false,
        message:
          "An samu matsala wajen upload credentials.",
      });
    }
  }
);

// ======================================================
// TELEGRAM PURCHASE DOWNLOAD
// ======================================================

app.get("/api/telegram/movies/:filmId/download", async (req, res) => {
  const controller = new AbortController();

  const stopDownload = () => {
    if (!res.writableFinished) controller.abort();
  };

  res.once("close", stopDownload);

  try {
    const { Readable } = await import("node:stream");
    const { pipeline } = await import("node:stream/promises");

    const filmId = Number(req.params.filmId);
    const telegramId = String(req.query.telegramId || "").trim();

    if (!Number.isSafeInteger(filmId) || filmId <= 0 || !telegramId) {
      return res.status(400).send("Invalid request.");
    }

    const purchase = await prisma.purchase.findFirst({
      where: { telegramId, filmId },
      include: { film: true },
    });

    if (!purchase?.film) {
      return res.status(403).send("Ba ka mallaki wannan film ba.");
    }

    const film = purchase.film;

    if (!film.bunnyVideoId) {
      return res.status(404).send("Wannan film bai samu Bunny video ba.");
    }

    const hostname = String(
      process.env.BUNNY_STREAM_CDN_HOSTNAME || ""
    )
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "");

    const tokenKey = process.env.BUNNY_STREAM_TOKEN_KEY;

    if (!hostname || !tokenKey) {
      return res.status(500).send("Download config bai cika ba.");
    }

    const range = req.headers.range;

    if (range && !/^bytes=\d*-\d*$/.test(range)) {
      return res.status(416).send("Invalid range.");
    }

    let upstream = null;
    let selectedQuality = null;

    // Try available MP4 versions, preferring 720p.
    for (const quality of ["720p", "480p", "360p", "240p"]) {
      const filePath = `/${film.bunnyVideoId}/play_${quality}.mp4`;
      const expires = Math.floor(Date.now() / 1000) + 3600;

      const token = crypto
        .createHash("sha256")
        .update(tokenKey + filePath + expires)
        .digest("base64url");

      const url = new URL(`https://${hostname}${filePath}`);
      url.searchParams.set("token", token);
      url.searchParams.set("expires", String(expires));

      const headers = {
        "Accept-Encoding": "identity",
      };

      if (range) headers.Range = range;

      const timeout = setTimeout(() => controller.abort(), 30000);

      let response;

      try {
        // Use Node's native fetch: its body is a Web ReadableStream.
        response = await globalThis.fetch(url, {
          headers,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      if (response.status === 404) {
        await response.body?.cancel();
        continue;
      }

      if (![200, 206].includes(response.status)) {
        const status = response.status;
        const contentRange = response.headers.get("content-range");

        await response.body?.cancel();

        console.error("BUNNY DOWNLOAD HTTP ERROR:", status);

        if (status === 416) {
          if (contentRange) {
            res.setHeader("Content-Range", contentRange);
          }
          return res.status(416).end();
        }

        return res.status(502).send(
          "Bunny bai amince da download ba. A duba MP4 da CDN token."
        );
      }

      upstream = response;
      selectedQuality = quality;
      break;
    }

    if (!upstream?.body) {
      return res.status(404).send(
        "Ba a samu MP4 ba. A kunna MP4 Fallback a Bunny sannan a tabbatar an samar da shi ga wannan film."
      );
    }

    const contentType = (
      upstream.headers.get("content-type") || ""
    ).split(";")[0].trim().toLowerCase();

    if (!["video/mp4", "application/octet-stream"].includes(contentType)) {
      await upstream.body.cancel();

      return res.status(502).send(
        "Bunny bai dawo da MP4 ba. An hana sauke response marar bidiyo."
      );
    }

    const source = Readable.fromWeb(upstream.body);
    const iterator = source[Symbol.asyncIterator]();
    const prefixChunks = [];
    let prefixLength = 0;

    // Validate the MP4 header for a full response.
    if (upstream.status === 200) {
      while (prefixLength < 12) {
        const next = await iterator.next();
        if (next.done) break;

        const chunk = Buffer.from(next.value);
        prefixChunks.push(chunk);
        prefixLength += chunk.length;
      }

      const prefix = Buffer.concat(prefixChunks);

      if (
        prefix.length < 12 ||
        prefix.toString("ascii", 4, 8) !== "ftyp"
      ) {
        source.destroy();

        return res.status(502).send(
          "File ɗin da Bunny ya dawo da shi ba MP4 mai inganci ba ne."
        );
      }
    }

    const title = String(film.title || `NIGFILM-${film.id}`)
      .replace(/[<>:"/\\|?*\x00-\x1F\x7F]/g, "")
      .trim()
      .slice(0, 100) || `NIGFILM-${film.id}`;

    const filename = `${title}.mp4`;
    const encodedFilename = encodeURIComponent(filename).replace(
      /['()*]/g,
      (character) =>
        `%${character.charCodeAt(0).toString(16).toUpperCase()}`
    );

    res.status(upstream.status);
    res.setHeader("Content-Type", "video/mp4");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="NIGFILM-${film.id}.mp4"; filename*=UTF-8''${encodedFilename}`
    );
    res.setHeader(
      "Access-Control-Allow-Origin",
      "https://web.telegram.org"
    );
    res.setHeader(
      "Access-Control-Expose-Headers",
      "Content-Disposition, Content-Length, Content-Range"
    );
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");

    for (const header of [
      "content-length",
      "content-range",
      "accept-ranges",
    ]) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }

    console.log("BUNNY DOWNLOAD START:", {
      filmId,
      quality: selectedQuality,
      status: upstream.status,
      bytes: upstream.headers.get("content-length"),
    });

    if (req.method === "HEAD") {
      source.destroy();
      return res.end();
    }

    async function* movieChunks() {
      try {
        for (const chunk of prefixChunks) yield chunk;

        while (true) {
          const next = await iterator.next();
          if (next.done) break;
          yield next.value;
        }
      } finally {
        await iterator.return?.();
      }
    }

    await pipeline(Readable.from(movieChunks()), res);
  } catch (error) {
    controller.abort();

    console.error(
      "TELEGRAM DOWNLOAD ERROR:",
      error?.code || error?.name || "UNKNOWN"
    );

    if (res.destroyed) return;

    if (res.headersSent) {
      return res.destroy();
    }

    // Clear file headers before returning an error.
    res.removeHeader("Content-Disposition");
    res.removeHeader("Content-Length");
    res.removeHeader("Content-Range");

    return res.status(502).type("text/plain").send(
      "Download ya samu matsala. Sake gwadawa."
    );
  } finally {
    res.off("close", stopDownload);
  }
});
// ======================================================
// TELEGRAM WATCH PAGE
// ======================================================

app.get(
  "/telegram/watch/:filmId",
  async (req, res) => {
    try {
      const filmId = Number(
        req.params.filmId
      );

      const telegramId = String(
        req.query.telegramId || ""
      ).trim();

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0 ||
        !telegramId
      ) {
        return res
          .status(400)
          .send("Invalid request.");
      }

      const purchase =
        await prisma.purchase.findFirst({
          where: {
            telegramId,
            filmId,
          },

          include: {
            film: true,
          },
        });

      if (!purchase) {
        return res
          .status(403)
          .send(
            "Ba ka sayi wannan film ba."
          );
      }

      const film =
        purchase.film;

      if (!film?.webVideoUrl) {
        return res
          .status(404)
          .send(
            "Film player bai samu ba."
          );
      }

      return res.status(200).send(`
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />

  <meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
  />

  <title>${escapeHtml(film.title)}</title>

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;

      background: #000;
      color: white;

      font-family:
        Arial,
        sans-serif;
    }

    .page {
      min-height: 100vh;

      display: flex;
      flex-direction: column;
    }

    .header {
      padding: 16px;

      background: #0b0b0b;

      border-bottom:
        1px solid #222;
    }

    .brand {
      color: #d4af37;

      font-size: 20px;
      font-weight: 900;
    }

    .title {
      margin-top: 8px;

      font-size: 16px;
      color: #ddd;
    }

    .player {
      flex: 1;

      min-height: 70vh;
    }

    iframe {
      width: 100%;
      height: 100%;

      min-height: 70vh;

      border: 0;

      background: #000;
    }
  </style>
</head>

<body>

  <div class="page">

    <div class="header">
      <div class="brand">
        NIGFILM
      </div>

      <div class="title">
        🎬 ${escapeHtml(film.title)}
      </div>
    </div>

    <div class="player">
      <iframe
        src="${escapeHtml(film.webVideoUrl)}"
        allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
        allowfullscreen
      ></iframe>
    </div>

  </div>

</body>
</html>
      `);
    } catch (error) {
      console.error(
        "TELEGRAM WATCH PAGE ERROR:",
        error
      );

      return res
        .status(500)
        .send(
          "An samu matsala wajen buɗe film."
        );
    }
  }
);
// ======================================================
// TELEGRAM DOWNLOAD MINI APP
// ======================================================

app.get(
  "/telegram/download/:filmId",
  async (req, res) => {
    try {
      const filmId = Number(req.params.filmId);

      const telegramId = String(
        req.query.telegramId || ""
      ).trim();

      if (
        !Number.isInteger(filmId) ||
        filmId <= 0 ||
        !telegramId
      ) {
        return res
          .status(400)
          .send("Invalid request.");
      }

      const purchase =
        await prisma.purchase.findFirst({
          where: {
            telegramId,
            filmId,
          },

          include: {
            film: true,
          },
        });

      if (!purchase?.film) {
        return res
          .status(403)
          .send(
            "Ba ka mallaki wannan film ba."
          );
      }

      const film = purchase.film;

      if (!film.bunnyVideoId) {
        return res
          .status(404)
          .send(
            "Download bai samu ba."
          );
      }

      const baseUrl =
        process.env.PUBLIC_BASE_URL ||
        "https://nigfilm-bot.onrender.com";

      const downloadUrl =
        `${baseUrl}/api/telegram/movies/${film.id}/download?telegramId=${encodeURIComponent(
          telegramId
        )}`;

      const safeTitle = String(
        film.title || `NIGFILM-${film.id}`
      )
        .replace(/[<>:"/\\|?*]/g, "")
        .trim();

      return res.status(200).send(`
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">

  <meta
    name="viewport"
    content="width=device-width, initial-scale=1.0"
  >

  <title>Download Movie</title>

  <script src="https://telegram.org/js/telegram-web-app.js"></script>

  <style>
    * {
      box-sizing: border-box;
    }

    body {
      margin: 0;
      min-height: 100vh;

      display: flex;
      align-items: center;
      justify-content: center;

      padding: 20px;

      background: #080808;
      color: #fff;

      font-family:
        Arial,
        sans-serif;
    }

    .card {
      width: 100%;
      max-width: 480px;

      padding: 28px;

      text-align: center;

      background: #121212;

      border:
        1px solid #292929;

      border-radius: 22px;
    }

    h1 {
      color: #d4af37;
    }

    p {
      color: #bbb;

      line-height: 1.6;
    }

    button {
      width: 100%;

      padding: 15px;

      margin-top: 15px;

      border: 0;
      border-radius: 12px;

      background: #d4af37;
      color: #080808;

      font-size: 16px;
      font-weight: 800;

      cursor: pointer;
    }

    #status {
      margin-top: 15px;

      color: #aaa;
    }
  </style>
</head>

<body>

  <div class="card">

    <h1>
      🎬 NIGFILM
    </h1>

    <h2>
      ${escapeHtml(film.title)}
    </h2>

    <p>
      Danna maballin da ke ƙasa domin
      sauke film ɗin zuwa na'urarka.
    </p>

    <button
      id="downloadButton"
      type="button"
    >
      ⬇️ Download Movie
    </button>

    <div id="status"></div>

  </div>

<script>
  const tg =
    window.Telegram?.WebApp;

  if (tg) {
    tg.ready();
    tg.expand();
  }

  const button =
    document.getElementById(
      "downloadButton"
    );

  const status =
    document.getElementById(
      "status"
    );

  button.addEventListener(
    "click",
    () => {
      if (
        !tg ||
        typeof tg.downloadFile !==
          "function"
      ) {
        status.textContent =
          "Telegram ɗinka bai goyi bayan native download ba.";

        return;
      }

      status.textContent =
        "Ana shirya download...";

      tg.openLink(
        ${JSON.stringify(downloadUrl)}
      );

      status.textContent =
        "An buɗe download a browser. Duba Downloads.";
    }
  );

</script>

</body>
</html>
      `);
    } catch (error) {
      console.error(
        "TELEGRAM DOWNLOAD PAGE ERROR:",
        error
      );

      return res
        .status(500)
        .send(
          "An samu matsala wajen buɗe download."
        );
    }
  }
);
// ======================================================
// NEXT SECTION
// ======================================================
// ======================================================
// TELEGRAM WEBHOOK
// ======================================================

app.post(
  "/telegram-webhook",
  async (req, res) => {
    if (!isTelegramWebhookTrusted(req)) return res.sendStatus(403);
    try {
      await bot.handleUpdate(
        req.body
      );

      return res.sendStatus(200);
    } catch (error) {
      console.error(
        "❌ TELEGRAM WEBHOOK ERROR:",
        telegramErrorCode(error)
      );

      return res.sendStatus(500);
    }
  }
);

// ======================================================
// HEALTH CHECK
// ======================================================

app.get("/", (req, res) => {
  return res.status(200).json({
    success: true,
    service: "NIGFILM",

    message:
      "✅ NIGFILM BOT & WEB API suna aiki!",
  });
});

app.get(
  "/api/health",
  (req, res) => {
    return res.status(200).json({
      success: true,
      service:
        "NIGFILM API",

      database:
        "PostgreSQL",

      status:
        "online",
    });
  }
);

// ======================================================
// TELEGRAM PAYMENT SUCCESS PAGE
// ======================================================

app.get("/payment-success", async (req, res) => {
  res.set("Cache-Control", "no-store");
  const reference = req.query.reference;
  const returnUrl = "https://t.me/Nigfilm_bot";
  if (!isTelegramPaystackReference(reference)) {
    return res.status(400).send(buildWebPaymentPage({
      success: false, title: "Ba a samu reference na Telegram ba", message: "Ka koma NIGFILM Bot don duba odar.", returnUrl,
    }));
  }
  try {
    const result = await recheckFilmOrder({
      reference, model: prisma.order, verify: readPaystackPayment,
      fulfill: fulfillTelegramPaystackOrder, telegram: true,
    });
    const success = result.status === "paid";
    return res.status(result.code === 200 && !success ? 409 : result.code).send(buildWebPaymentPage({
      success, title: success ? "An tabbatar an biya" : "Ba a tabbatar da biyan kuɗi ba tukuna",
      message: success ? "Ka koma Telegram → My Movies." : result.message + " Kada ka sake biya idan an cire kuɗi.",
      returnUrl,
    }));
  } catch (error) {
    console.error("TELEGRAM PAYMENT CALLBACK ERROR:", error.code || error.name);
    return res.status(503).send(buildWebPaymentPage({
      success: false, title: "An kasa duba biyan kuɗi", message: "Idan an cire kuɗi, kada ka sake biya. Duba My Movies ko ka tuntuɓi admin.", returnUrl,
    }));
  }
});

// ======================================================
// PAYSTACK WEBHOOK
// ======================================================

app.post(
  "/paystack/webhook",
  async (req, res) => {
    try {
      if (!validPaystackWebhook(req.rawBody, req.headers, process.env)) {
        console.warn("Paystack webhook signature not accepted");
        return res.sendStatus(401);
      }

      const event =
        req.body;

      if (
        event?.event !==
        "charge.success"
      ) {
        return res.sendStatus(200);
      }

      const reference =
        String(
          event?.data?.reference ||
            ""
        );

      const metadata =
        event?.data?.metadata ||
        {};

      if (isFlutterwaveReference(reference)) return res.sendStatus(200);

      if (!reference) {
        console.log(
          "❌ Payment reference is missing"
        );

        return res.sendStatus(200);
      }

      console.log(
        "✅ Paystack payment received:",
        reference
      );
// ==================================================
// PREMIUM SUBSCRIPTION PAYMENT
// ==================================================

const premiumOrder =
  await prisma.premiumOrder.findUnique({
    where: {
      paymentReference: reference,
    },
  });

if (
  premiumOrder ||
  metadata.type ===
    "web_premium_subscription"
) {
  const result =
    await processPremiumPayment({
      reference,
      paidAmount: Number(
        event?.data?.amount
      ),
    });

  if (!result.success) {
    console.error(
      "❌ PREMIUM PAYMENT PROCESS FAILED:",
      result.message
    );

    return res.sendStatus(400);
  }

  console.log(
    "✅ PREMIUM PAYMENT PROCESSED:",
    reference
  );

  return res.sendStatus(200);
}
      // ==================================================
      // WEB APP PAYMENT
      // ==================================================

      const webOrder =
        await prisma.webOrder.findUnique({
          where: {
            paymentReference:
              reference,
          },
        });

      if (
        webOrder ||
        metadata.type ===
          "web_film_purchase"
      ) {
        const result =
          await processWebFilmPayment({
            reference,

            paidAmount:
              Number(
                event?.data?.amount
              ),
          });

        if (!result.success) {
          console.error(
            "❌ WEB PAYMENT PROCESS FAILED:",
            result.message
          );

          return res.sendStatus(400);
        }

        console.log(
          "✅ WEB PAYMENT PROCESSED:",
          reference
        );

        return res.sendStatus(200);
      }

      // ==================================================
      // TELEGRAM PAYMENT
      // ==================================================

      const order =
        await prisma.order.findUnique({
          where: {
            paymentReference:
              reference,
          },
        });

      if (!order) {
        console.log(
          "❌ Telegram/Web Order not found:",
          reference
        );

        return res.sendStatus(200);
      }

      if (!isTelegramPaystackReference(reference) || order.virtualAccountReference) return res.sendStatus(200);
      const paidAmount = Number(event.data.amount);
      if (event.data.currency !== "NGN" || !Number.isSafeInteger(paidAmount) ||
          paidAmount <= 0 || paidAmount !== order.amount * 100) {
        return res.sendStatus(400);
      }
      const result = await fulfillTelegramPaystackOrder({ order, reference, paidAmount });
      if (!result.success) return res.sendStatus(503);
      return res.sendStatus(200);
    } catch (error) {
      console.error(
        "❌ PAYSTACK WEBHOOK ERROR:",
        error
      );

      return res.sendStatus(500);
    }
  }
);

// ======================================================
// PROCESS WEB FILM PAYMENT
// ======================================================

async function processWebFilmPayment({
  reference,
  paidAmount,
}) {
  try {
    const order =
      await prisma.webOrder.findUnique({
        where: {
          paymentReference:
            reference,
        },
      });

    if (!order) {
      return {
        success: false,
        message:
          "Ba a samu WebOrder ɗin payment ba.",
      };
    }

    const expectedAmount =
      Number(order.amount) * 100;

    if (
      !Number.isFinite(
        paidAmount
      ) ||
      paidAmount !==
        expectedAmount
    ) {
      console.error(
        "❌ WEB PAYMENT AMOUNT MISMATCH:",
        {
          reference,
          paidAmount,
          expectedAmount,
        }
      );

      return {
        success: false,
        message:
          "Adadin kuɗin da aka biya bai dace da farashin film ba.",
      };
    }

    if (
      order.status ===
      "paid"
    ) {
      return {
        success: true,
        alreadyProcessed: true,
      };
    }

    const film =
      await prisma.film.findUnique({
        where: {
          id: order.filmId,
        },
      });

    if (!film) {
      return {
        success: false,
        message:
          "Ba a samu film ɗin order ba.",
      };
    }

    await prisma.$transaction(
      async (tx) => {
        // Serialize concurrent deliveries and other purchases for the same customer.
        await tx.$queryRaw`SELECT "id" FROM "WebUser" WHERE "id" = ${order.webUserId} FOR UPDATE`;
        const currentOrder =
          await tx.webOrder.findUnique({
            where: {
              id: order.id,
            },
          });

        if (
          !currentOrder ||
          currentOrder.status ===
            "paid"
        ) {
          return;
        }

        const existingPurchase =
          await tx.webPurchase.findUnique({
            where: {
              webUserId_filmId: {
                webUserId:
                  order.webUserId,

                filmId:
                  order.filmId,
              },
            },
          });

        if (!existingPurchase) {
          await tx.webPurchase.create({
            data: {
              webUserId:
                order.webUserId,

              filmId:
                order.filmId,

              orderId:
                order.id,
            },
          });
        }

        await tx.webOrder.update({
          where: {
            id: order.id,
          },

          data: {
            status: "paid",
          },
        });
      }
    );

    console.log(
      "✅ WEB PURCHASE CREATED:",
      {
        webUserId:
          order.webUserId,

        filmId:
          order.filmId,

        reference,
      }
    );

    return {
      success: true,
    };
  } catch (error) {
    console.error(
      "❌ PROCESS WEB PAYMENT ERROR:",
      error
    );

    return {
      success: false,
      message:
        "An samu matsala wajen adana WebPurchase.",
    };
  }
}
// ======================================================
// PROCESS PREMIUM PAYMENT
// ======================================================

async function processPremiumPayment({
  reference,
  paidAmount,
}) {
  try {
    const order =
      await prisma.premiumOrder.findUnique({
        where: {
          paymentReference:
            reference,
        },
      });

    if (!order) {
      return {
        success: false,
        message:
          "Ba a samu PremiumOrder na payment ba.",
      };
    }

    const expectedAmount =
      Number(order.amount) * 100;

    if (
      !Number.isFinite(
        paidAmount
      ) ||
      paidAmount !==
        expectedAmount
    ) {
      console.error(
        "❌ PREMIUM PAYMENT AMOUNT MISMATCH:",
        {
          reference,
          paidAmount,
          expectedAmount,
        }
      );

      return {
        success: false,
        message:
          "Adadin kudin Premium bai dace ba.",
      };
    }

    if (
      order.status ===
      "paid"
    ) {
      return {
        success: true,
        alreadyProcessed: true,
      };
    }

    const plan =
      PREMIUM_PLANS[
        order.plan
      ];

    if (!plan) {
      return {
        success: false,
        message:
          "Premium plan na order bai dace ba.",
      };
    }

    const now =
      new Date();

    // =================================
    // CHECK EXISTING ACTIVE PREMIUM
    // =================================

    const existingSubscription =
      await prisma.premiumSubscription.findFirst({
        where: {
          webUserId:
            order.webUserId,

          status:
            "ACTIVE",

          expiresAt: {
            gt: now,
          },
        },

        orderBy: {
          expiresAt:
            "desc",
        },
      });

    // Idan user yana da active premium,
    // sabon plan zai fara daga lokacin da tsohon zai kare.
    let startsAt =
      existingSubscription
        ? new Date(
            existingSubscription.expiresAt
          )
        : now;

    let expiresAt =
      getPremiumExpiryDate(
        order.plan,
        startsAt
      );

    if (!expiresAt) {
      return {
        success: false,
        message:
          "An kasa lissafa lokacin kare Premium.",
      };
    }

    await prisma.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "WebUser" WHERE "id" = ${order.webUserId} FOR UPDATE`;
        const currentOrder =
          await tx.premiumOrder.findUnique({
            where: {
              id: order.id,
            },
          });

        if (
          !currentOrder ||
          currentOrder.status ===
            "paid"
        ) {
          return;
        }

        const activeNow = await tx.premiumSubscription.findFirst({
          where: { webUserId: order.webUserId, status: "ACTIVE", expiresAt: { gt: new Date() } },
          orderBy: { expiresAt: "desc" },
        });
        startsAt = activeNow ? new Date(activeNow.expiresAt) : new Date();
        expiresAt = getPremiumExpiryDate(order.plan, startsAt);
        if (!expiresAt) throw new Error("Invalid Premium expiry");

        await tx.premiumSubscription.create({
          data: {
            webUserId:
              order.webUserId,

            plan:
              order.plan,

            status:
              "ACTIVE",

            amount:
              order.amount,

            paymentReference:
              order.paymentReference,

            startsAt,

            expiresAt,
          },
        });

        await tx.premiumOrder.update({
          where: {
            id: order.id,
          },

          data: {
            status:
              "paid",
          },
        });
      }
    );

    console.log(
      "✅ PREMIUM SUBSCRIPTION ACTIVATED:",
      {
        webUserId:
          order.webUserId,

        plan:
          order.plan,

        reference,

        startsAt,

        expiresAt,
      }
    );

    return {
      success: true,
      startsAt,
      expiresAt,
    };

  } catch (error) {
    console.error(
      "❌ PROCESS PREMIUM PAYMENT ERROR:",
      error
    );

    return {
      success: false,
      message:
        "An samu matsala wajen kunna Premium.",
    };
  }
}
// ======================================================
// VERIFY PAYSTACK TRANSACTION
// ======================================================

async function verifyPaystackTransaction(
  reference
) {
  try {
    if (
      !process.env
        .PAYSTACK_SECRET_KEY
    ) {
      return {
        success: false,
        message:
          "PAYSTACK_SECRET_KEY babu.",
      };
    }

    const response =
      await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(
          reference
        )}`,
        {
          method: "GET",
          signal: AbortSignal.timeout(15000),

          headers: {
            Authorization:
              `Bearer ${process.env.PAYSTACK_SECRET_KEY.trim()}`,
          },
        }
      );

    const data =
      await response.json();

    if (
      !response.ok ||
      !data?.status ||
      data?.data?.status !==
        "success"
    ) {
      console.error(
        "❌ PAYSTACK VERIFY FAILED:",
        response.status
      );

      return {
        success: false,
        data: response.ok && data?.status === true ? data.data : null,

        message:
          data?.message ||
          "Payment bai samu tabbaci ba.",
      };
    }

    if (
      String(
        data.data.reference
      ) !==
      String(reference)
    ) {
      return {
        success: false,
        message:
          "Payment reference bai dace ba.",
      };
    }

    return {
      success: true,

      amount:
        Number(
          data.data.amount
        ),

      data:
        data.data,
    };
  } catch (error) {
    console.error(
      " VERIFY PAYSTACK ERROR:",
      error
    );

    return {
      success: false,
      message:
        "An kasa tabbatar da payment daga Paystack.",
    };
  }
}

// ======================================================
// PROCESS SINGLE TELEGRAM FILM PAYMENT
// ======================================================

async function readPaystackPayment(reference) {
  const result = await verifyPaystackTransaction(reference);
  const payment = result.data;
  return payment ? {
    reference: payment.reference,
    paid: result.success,
    amountKobo: Number(payment.amount),
    currency: payment.currency,
  } : null;
}

async function fulfillTelegramPaystackOrder({ order, reference, paidAmount }) {
  if (!isTelegramPaystackReference(reference) || order.paymentReference !== reference ||
      order.virtualAccountReference || !Number.isSafeInteger(paidAmount) ||
      paidAmount <= 0 || paidAmount !== order.amount * 100) return { success: false };
  if (order.status === "paid") return { success: true };
  if (order.status !== "pending") return { success: false };

  if (reference.startsWith("CART_")) {
    await processCartPayment({ order });
  } else {
    await processSingleFilmPayment({ order });
  }
  return { success: true };
}

async function processSingleFilmPayment({
  order,
}) {
  const film =
    await prisma.film.findUnique({
      where: {
        id: order.filmId,
      },
    });

  if (!film) {
    throw new Error(
      `Film not found: ${order.filmId}`
    );
  }

  const delivered = await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "telegramId" FROM "User" WHERE "telegramId" = ${order.telegramId} FOR UPDATE`;
      const currentOrder =
        await tx.order.findUnique({
          where: {
            id: order.id,
          },
        });

      if (currentOrder?.status === "paid") return false;
      if (currentOrder?.status !== "pending") throw new Error("Telegram order is not pending");

      const existingPurchase =
        await tx.purchase.findFirst({
          where: {
            telegramId:
              order.telegramId,
            filmId:
              film.id,
          },
        });

      if (!existingPurchase) {
        await tx.purchase.create({
          data: {
            telegramId:
              order.telegramId,
            filmId:
              film.id,
            orderId:
              order.id,
          },
        });
      }

      await tx.order.update({
        where: {
          id: order.id,
        },
        data: {
          status: "paid",
        },
      });
      return true;
    }
  );
  if (!delivered) return;

  try {
    // =================================
    // NEW BUNNY STREAM FILM
    // =================================

    if (
      film.bunnyVideoId &&
      film.webVideoUrl
    ) {
      const baseUrl =
        PUBLIC_BASE_URL;

      const watchUrl =
        `${baseUrl}/telegram/watch/${film.id}` +
        `?telegramId=${encodeURIComponent(
          order.telegramId
        )}`;

      const downloadUrl =
        `${baseUrl}/api/telegram/movies/${film.id}/download` +
        `?telegramId=${encodeURIComponent(
          order.telegramId
        )}`;

      await bot.telegram.sendMessage(
        order.telegramId,

        `✅ PAYMENT CONFIRMED\n\n` +
          `🎬 ${film.title}\n\n` +
          `An tabbatar da biyan kuɗinka cikin nasara.\n\n` +
          `Za ka iya kallon film ɗin ko sauke shi zuwa na'urarka.`,

        {
          ...Markup.inlineKeyboard([
            [
              Markup.button.webApp(
                "▶️ Watch Movie",
                watchUrl
              ),
            ],
            [
              Markup.button.webApp(
  "⬇️ Download Movie",
  `${baseUrl}/telegram/download/${film.id}?telegramId=${encodeURIComponent(
    order.telegramId
  )}`
)
            ],
            [
              Markup.button.callback(
                "🎬 My Movies",
                "my_movies"
              ),
            ],
          ]),
        }
      );

      return;
    }

    // =================================
    // OLD TELEGRAM FILM
    // =================================

    if (film.videoFileId) {
      await bot.telegram.sendVideo(
        order.telegramId,
        film.videoFileId,
        {
          caption:
            `✅ PAYMENT CONFIRMED\n\n` +
            `🎬 ${film.title}\n\n` +
            `Na gode da siyan film.\n` +
            `Ga film ɗinka, ka ji daɗin kallo.`,
        }
      );

      return;
    }

    // =================================
    // NO VIDEO SOURCE
    // =================================

    await bot.telegram.sendMessage(
      order.telegramId,

      `✅ Payment ya tabbata.\n\n` +
        `⚠️ Amma "${film.title}" bai samu video source ba tukuna.\n\n` +
        `Ka tuntubi admin.`
    );
  } catch (deliveryError) {
    console.error(
      "SINGLE FILM DELIVERY ERROR:",
      deliveryError
    );

    await bot.telegram
      .sendMessage(
        order.telegramId,

        `⚠️ Payment ya tabbata amma an samu matsala wajen baka film ɗin.\n\n` +
          `Ka shiga My Movies ko ka tuntubi admin.`
      )
      .catch(() => {});
  }
}

// ======================================================
// PROCESS TELEGRAM CART PAYMENT
// ======================================================

async function processCartPayment({ order }) {
  let filmIds = [];

  // =================================
  // GET FILM IDS FROM ORDER
  // =================================

  if (order.cartFilmIds) {
    try {
      const parsedFilmIds =
        JSON.parse(
          order.cartFilmIds
        );

      if (
        Array.isArray(
          parsedFilmIds
        )
      ) {
        filmIds =
          parsedFilmIds
            .map(Number)
            .filter(
              Number.isInteger
            );
      }
    } catch (error) {
      console.error(
        "INVALID ORDER CART FILM IDS:",
        error
      );
    }
  }

  // =================================
  // REMOVE DUPLICATES
  // =================================

  filmIds = [
    ...new Set(filmIds),
  ];

  if (
    filmIds.length === 0
  ) {
    throw new Error(
      `Babu film IDs a cart order ${order.id}`
    );
  }

  // =================================
  // GET FILMS
  // =================================

  const films =
    await prisma.film.findMany({
      where: {
        id: {
          in: filmIds,
        },
      },
    });

  if (
    films.length !== filmIds.length
  ) {
    throw new Error(
      `Ba a samu films na cart order ${order.id} ba.`
    );
  }

  // =================================
  // SAVE PURCHASES
  // =================================

  const delivered = await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT "telegramId" FROM "User" WHERE "telegramId" = ${order.telegramId} FOR UPDATE`;
      const currentOrder =
        await tx.order.findUnique({
          where: {
            id: order.id,
          },
        });

      if (
        !currentOrder ||
        currentOrder.status ===
          "paid"
      ) {
        return;
      }

      for (
        const film of films
      ) {
        const existingPurchase =
          await tx.purchase.findFirst({
            where: {
              telegramId:
                order.telegramId,
              filmId:
                film.id,
            },
          });

        if (
          !existingPurchase
        ) {
          await tx.purchase.create({
            data: {
              telegramId:
                order.telegramId,
              filmId:
                film.id,
              orderId:
                order.id,
            },
          });
        }
      }

      // =================================
      // REMOVE PURCHASED FILMS FROM CART
      // =================================

      await tx.cart.deleteMany({
        where: {
          telegramId:
            order.telegramId,

          filmId: {
            in: filmIds,
          },
        },
      });

      // =================================
      // MARK ORDER AS PAID
      // =================================

      await tx.order.update({
        where: {
          id: order.id,
        },
        data: {
          status: "paid",
        },
      });
      return true;
    }
  );
  if (!delivered) return;

  // =================================
  // DELIVER FILMS
  // =================================

  for (
    const film of films
  ) {
    try {
      // =================================
      // NEW BUNNY STREAM FILM
      // =================================

      if (
        film.bunnyVideoId &&
        film.webVideoUrl
      ) {
        const baseUrl =
          PUBLIC_BASE_URL;

        const watchUrl =
          `${baseUrl}/telegram/watch/${film.id}` +
          `?telegramId=${encodeURIComponent(
            order.telegramId
          )}`;

        const downloadUrl =
          `${baseUrl}/api/telegram/movies/${film.id}/download` +
          `?telegramId=${encodeURIComponent(
            order.telegramId
          )}`;

        await bot.telegram.sendMessage(
          order.telegramId,

          `✅ PAYMENT CONFIRMED\n\n` +
            `🎬 ${film.title}\n\n` +
            `An tabbatar da biyan kuɗinka cikin nasara.\n\n` +
            `Za ka iya kallon film ɗin ko sauke shi zuwa na'urarka.`,

          {
            ...Markup.inlineKeyboard([
              [
                Markup.button.webApp(
                  "▶️ Watch Movie",
                  watchUrl
                ),
              ],
              [
                Markup.button.webApp(
  "⬇️ Download Movie",
  `${baseUrl}/telegram/download/${film.id}?telegramId=${encodeURIComponent(
    order.telegramId
  )}`
)
              ],
              [
                Markup.button.callback(
                  "🎬 My Movies",
                  "my_movies"
                ),
              ],
            ]),
          }
        );
      }

      // =================================
      // OLD TELEGRAM FILM
      // =================================

      else if (
        film.videoFileId
      ) {
        await bot.telegram.sendVideo(
          order.telegramId,
          film.videoFileId,
          {
            caption:
              `✅ PAYMENT CONFIRMED\n\n` +
              `🎬 ${film.title}\n\n` +
              `Na gode da siyan film.\n` +
              `Ga film ɗinka, ka ji daɗin kallo.`,
          }
        );
      }

      // =================================
      // NO VIDEO SOURCE
      // =================================

      else {
        await bot.telegram.sendMessage(
          order.telegramId,

          `✅ Payment na "${film.title}" ya tabbata.\n\n` +
            `⚠️ Amma wannan film bai samu video source ba tukuna.\n\n` +
            `Ka tuntubi admin.`
        );
      }

      await new Promise(
        (resolve) =>
          setTimeout(
            resolve,
            500
          )
      );
    } catch (
      deliveryError
    ) {
      console.error(
        `CART DELIVERY ERROR — FILM ${film.id}:`,
        deliveryError
      );

      await bot.telegram
        .sendMessage(
          order.telegramId,

          `⚠️ Payment na "${film.title}" ya tabbata, amma an samu matsala wajen baka film ɗin.\n\n` +
            `Ka shiga My Movies ko ka tuntubi admin.`
        )
        .catch(() => {});
    }
  }

  console.log(
    "✅ TELEGRAM CART PAYMENT DELIVERED:",
    {
      orderId:
        order.id,
      telegramId:
        order.telegramId,
      filmIds,
    }
  );
}

// ======================================================
// WEB SESSION HELPERS
// ======================================================

// ======================================================
// WEB PAYMENT HTML
// ======================================================
function buildWebPaymentPage({
  success,
  title,
  message,
  returnUrl = "https://nigfilm-web.vercel.app",
}) {
  const icon =
    success ? "✅" : "❌";

  const headingColor =
    success
      ? "#d4af37"
      : "#ef4444";

  return `
<!DOCTYPE html>

<html lang="en">

<head>

<meta charset="UTF-8" />

<meta
  name="viewport"
  content="width=device-width, initial-scale=1.0"
/>

<title>
${escapeHtml(title)}
</title>

<style>

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100vh;

  display: flex;
  align-items: center;
  justify-content: center;

  padding: 20px;

  background: #070707;
  color: white;

  font-family:
    Arial,
    sans-serif;
}

.card {
  width: 100%;
  max-width: 460px;

  padding: 35px 25px;

  text-align: center;

  background: #121212;

  border: 1px solid #292929;
  border-radius: 22px;

  box-shadow:
    0 20px 60px
    rgba(0, 0, 0, 0.45);
}

.icon {
  font-size: 60px;
}

h1 {
  margin: 15px 0 10px;

  color:
    ${headingColor};
}

p {
  color: #aaaaaa;

  line-height: 1.7;
}

a {
  display: inline-block;

  margin-top: 22px;

  padding: 14px 22px;

  background: #d4af37;
  color: #080808;

  border-radius: 11px;

  text-decoration: none;

  font-weight: 900;
}

</style>

</head>

<body>

<div class="card">

<div class="icon">
${icon}
</div>

<h1>
${escapeHtml(title)}
</h1>

<p>
${escapeHtml(message)}
</p>

<a href="${escapeHtml(returnUrl)}">
Komawa NIGFILM
</a>

</div>

</body>

</html>
  `;
}

function escapeHtml(
  value
) {
  return String(
    value || ""
  )
    .replace(
      /&/g,
      "&amp;"
    )
    .replace(
      /</g,
      "&lt;"
    )
    .replace(
      />/g,
      "&gt;"
    )
    .replace(
      /"/g,
      "&quot;"
    )
    .replace(
      /'/g,
      "&#039;"
    );
}
// ======================================================
// START SERVER
// ======================================================

const server = app.listen(
  PORT,
  "0.0.0.0",
  async () => {
    console.log(`NIGFILM API listening on port ${PORT}`);

    if (TELEGRAM_WEBHOOK_SECRET) {
      try {
        const url = new URL(TELEGRAM_WEBHOOK_URL);
        if (url.protocol !== "https:" || url.username || url.password ||
            url.pathname !== "/telegram-webhook" || url.search || url.hash ||
            !/^[A-Za-z0-9_-]{16,256}$/.test(TELEGRAM_WEBHOOK_SECRET)) {
          throw Object.assign(new Error("Invalid Telegram webhook configuration"), {code:"TELEGRAM_CONFIG_INVALID"});
        }
        bot.botInfo = await bot.telegram.getMe();
        await bot.telegram.setWebhook(url.href, {
          secret_token: TELEGRAM_WEBHOOK_SECRET,
          allowed_updates: ["message", "callback_query"],
          drop_pending_updates: false,
        });
        console.log("Telegram webhook enabled.");
      } catch (error) {
        console.error("START TELEGRAM WEBHOOK ERROR:", telegramErrorCode(error));
      }
      return;
    }

    if (process.env.ENABLE_TELEGRAM_BOT === "false") {
      console.log("Telegram polling disabled. Set TELEGRAM_WEBHOOK_SECRET to receive webhook updates.");
      return;
    }

    try {
      await bot.telegram.deleteWebhook({
        drop_pending_updates: false,
      });

      await bot.launch();
    } catch (error) {
      console.error("START TELEGRAM POLLING ERROR:", telegramErrorCode(error));
    }
  }
);

// ======================================================
// GRACEFUL SHUTDOWN
// ======================================================

let isShuttingDown =
  false;

async function gracefulShutdown(
  signal
) {
  if (
    isShuttingDown
  ) {
    return;
  }

  isShuttingDown =
    true;

  console.log(
    `🛑 Ana rufe server saboda ${signal}...`
  );

  server.close(
    async () => {
      try {
        try {
          bot.stop(signal);
        } catch {}

        await prisma.$disconnect();

        console.log(
          "✅ Prisma da server sun rufe lafiya."
        );

        process.exit(0);
      } catch (error) {
        console.error(
          "❌ SHUTDOWN ERROR:",
          error
        );

        process.exit(1);
      }
    }
  );

  setTimeout(() => {
    console.error(
      "❌ Graceful shutdown timeout."
    );

    process.exit(1);
  }, 10000).unref();
}

process.once(
  "SIGINT",
  () => {
    gracefulShutdown(
      "SIGINT"
    );
  }
);

process.once(
  "SIGTERM",
  () => {
    gracefulShutdown(
      "SIGTERM"
    );
  }
);
