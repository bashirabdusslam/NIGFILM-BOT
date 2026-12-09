// ======================================================
// NIGFILM AD SETTINGS + HOUSE ADS ("My Ads")
// ======================================================
// Admin controls for the Android app's free-with-ads playback:
//  - AdMob on/off, minutes of film each ad unlocks, ad source mode
//    ("admob" | "house" | "mixed"). Stored in the "AdSettings" row id=1;
//    a value left empty falls back to the server env
//    (ADMOB_INTERSTITIAL_ENABLED / ADMOB_INTERSTITIAL_INTERVAL_MINUTES).
//  - House ads: the owner's own VIDEO ads (Bunny / YouTube / mp4) and
//    ACTION ads (Subscribe / Follow button that opens a link).
// Tables are created here as well as in the Prisma migration, so the
// feature works even if the host does not run `prisma migrate deploy`.
// Everything uses raw SQL so it also works before `prisma generate` runs.

const SETTINGS_ID = 1;
const MODES = ["admob", "house", "mixed"];
const TYPES = ["VIDEO", "ACTION"];
const MIN_INTERVAL = 2;
const MAX_INTERVAL = 60;

const clampInt = (value, min, max, fallback) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const text = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// Only plain web links (https/http) are stored and opened.
function cleanUrl(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString().slice(0, 1000);
  } catch {
    return null;
  }
}

function envAdmobEnabled(env) {
  return String(env.ADMOB_INTERSTITIAL_ENABLED || "").trim().toLowerCase() !== "false";
}

function envInterval(env) {
  const n = Number(env.ADMOB_INTERSTITIAL_INTERVAL_MINUTES) || 5;
  return clampInt(n, MIN_INTERVAL, MAX_INTERVAL, 5);
}

function publicAd(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    body: row.body,
    videoUrl: row.videoUrl,
    imageUrl: row.imageUrl,
    buttonLabel: row.buttonLabel,
    targetUrl: row.targetUrl,
    minSeconds: row.minSeconds,
    weight: row.weight,
  };
}

function adminAd(row) {
  return {
    ...publicAd(row),
    enabled: row.enabled,
    impressions: row.impressions,
    clicks: row.clicks,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// Validates an admin create/update body. Returns { data } or { error }.
function readAdBody(body, current) {
  const merged = { ...(current || {}), ...(body || {}) };
  const type = String(merged.type || "").toUpperCase();
  if (!TYPES.includes(type)) return { error: "Zaɓi nau'in talla: VIDEO ko ACTION." };

  const data = {
    type,
    title: text(merged.title, 80),
    body: text(merged.body, 300),
    buttonLabel: text(merged.buttonLabel, 30),
    weight: clampInt(merged.weight, 1, 100, 1),
    enabled: merged.enabled === undefined ? true : merged.enabled === true || merged.enabled === "true",
  };

  const videoUrl = cleanUrl(merged.videoUrl);
  const imageUrl = cleanUrl(merged.imageUrl);
  const targetUrl = cleanUrl(merged.targetUrl);
  if (videoUrl === null) return { error: "Link na video bai dace ba (sai https://...)." };
  if (imageUrl === null) return { error: "Link na hoto bai dace ba (sai https://...)." };
  if (targetUrl === null) return { error: "Link na maɓalli bai dace ba (sai https://...)." };

  if (type === "VIDEO") {
    if (!videoUrl) return { error: "Saka link na video (Bunny, YouTube ko .mp4)." };
    data.minSeconds = clampInt(merged.minSeconds, 3, 120, 15);
  } else {
    if (!data.title) return { error: "Saka title na tallan." };
    if (!targetUrl) return { error: "Saka link da maɓallin zai buɗe." };
    if (!data.buttonLabel) data.buttonLabel = "Open";
    data.minSeconds = clampInt(merged.minSeconds, 2, 120, 5);
  }

  data.videoUrl = videoUrl || "";
  data.imageUrl = imageUrl || "";
  data.targetUrl = targetUrl || "";
  return { data };
}

export function registerHouseAds({ app, prisma, requireAdmin, env = process.env }) {
  let ready = null;

  const ensureTables = () => {
    ready ||= (async () => {
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "AdSettings" (
        "id" INTEGER NOT NULL,
        "admobEnabled" BOOLEAN,
        "intervalMinutes" INTEGER,
        "sourceMode" TEXT,
        "updatedBy" INTEGER,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "AdSettings_pkey" PRIMARY KEY ("id")
      )`);
      await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS "HouseAd" (
        "id" SERIAL NOT NULL,
        "type" TEXT NOT NULL,
        "title" TEXT NOT NULL DEFAULT '',
        "body" TEXT NOT NULL DEFAULT '',
        "videoUrl" TEXT NOT NULL DEFAULT '',
        "imageUrl" TEXT NOT NULL DEFAULT '',
        "buttonLabel" TEXT NOT NULL DEFAULT '',
        "targetUrl" TEXT NOT NULL DEFAULT '',
        "minSeconds" INTEGER NOT NULL DEFAULT 15,
        "weight" INTEGER NOT NULL DEFAULT 1,
        "enabled" BOOLEAN NOT NULL DEFAULT true,
        "impressions" INTEGER NOT NULL DEFAULT 0,
        "clicks" INTEGER NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "HouseAd_pkey" PRIMARY KEY ("id")
      )`);
      await prisma.$executeRawUnsafe(
        `CREATE INDEX IF NOT EXISTS "HouseAd_enabled_idx" ON "HouseAd"("enabled")`
      );
    })().catch((error) => {
      ready = null;
      throw error;
    });
    return ready;
  };

  async function savedSettings() {
    await ensureTables();
    const rows = await prisma.$queryRaw`
      SELECT "admobEnabled", "intervalMinutes", "sourceMode", "updatedAt"
      FROM "AdSettings" WHERE "id" = ${SETTINGS_ID}`;
    return rows?.[0] || null;
  }

  async function enabledAds() {
    await ensureTables();
    return prisma.$queryRaw`
      SELECT * FROM "HouseAd" WHERE "enabled" = true ORDER BY "id" ASC`;
  }

  // Effective settings: DB value, else env, else default.
  async function getAdSettings() {
    let saved = null;
    try {
      saved = await savedSettings();
    } catch (error) {
      console.error("AD SETTINGS READ ERROR:", error?.code || error?.name);
    }
    const admobEnabled = typeof saved?.admobEnabled === "boolean" ? saved.admobEnabled : envAdmobEnabled(env);
    const intervalMinutes = Number.isInteger(saved?.intervalMinutes)
      ? clampInt(saved.intervalMinutes, MIN_INTERVAL, MAX_INTERVAL, envInterval(env))
      : envInterval(env);
    const sourceMode = MODES.includes(saved?.sourceMode) ? saved.sourceMode : "admob";
    return {
      admobEnabled,
      intervalMinutes,
      sourceMode,
      source: {
        admobEnabled: typeof saved?.admobEnabled === "boolean" ? "admin" : "environment",
        intervalMinutes: Number.isInteger(saved?.intervalMinutes) ? "admin" : "environment",
        sourceMode: MODES.includes(saved?.sourceMode) ? "admin" : "default",
      },
      updatedAt: saved?.updatedAt || null,
    };
  }

  // Block used by /api/app-version -> ads. `interstitialEnabled` keeps its
  // old meaning (AdMob on/off) for app builds that predate house ads.
  async function getAppAdsConfig() {
    const settings = await getAdSettings();
    let houseAdsCount = 0;
    try {
      houseAdsCount = (await enabledAds()).length;
    } catch (error) {
      console.error("HOUSE ADS READ ERROR:", error?.code || error?.name);
    }
    return {
      interstitialEnabled: settings.admobEnabled,
      interstitialIntervalMinutes: settings.intervalMinutes,
      admobEnabled: settings.admobEnabled,
      sourceMode: settings.sourceMode,
      houseAdsCount,
    };
  }

  const route = (label, handler) => async (req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      return await handler(req, res);
    } catch (error) {
      console.error(`${label} ERROR:`, error?.code || error?.name);
      return res.status(500).json({ success: false, message: "An samu matsala wajen saitin talla." });
    }
  };

  const adId = (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id <= 0) {
      res.status(400).json({ success: false, message: "ID na talla bai dace ba." });
      return null;
    }
    return id;
  };

  // ---------------- PUBLIC (app) ----------------

  app.get("/api/house-ads", route("HOUSE ADS", async (req, res) => {
    const rows = await enabledAds();
    return res.json({ success: true, ads: rows.map(publicAd) });
  }));

  // Simple counters. One count per device IP + ad + kind per minute.
  const recent = new Map();
  const clientIp = (req) => String(req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.ip;
  const countOnce = (key) => {
    const now = Date.now();
    if (recent.size > 5000) {
      for (const [k, at] of recent) if (now - at > 60_000) recent.delete(k);
      if (recent.size > 5000) recent.clear();
    }
    const last = recent.get(key);
    if (last && now - last < 60_000) return false;
    recent.set(key, now);
    return true;
  };

  app.post("/api/house-ads/:id/impression", route("HOUSE AD IMPRESSION", async (req, res) => {
    const id = adId(req, res);
    if (!id) return undefined;
    await ensureTables();
    if (countOnce(`i:${id}:${clientIp(req)}`)) {
      await prisma.$executeRaw`UPDATE "HouseAd" SET "impressions" = "impressions" + 1 WHERE "id" = ${id}`;
    }
    return res.json({ success: true });
  }));

  app.post("/api/house-ads/:id/click", route("HOUSE AD CLICK", async (req, res) => {
    const id = adId(req, res);
    if (!id) return undefined;
    await ensureTables();
    if (countOnce(`c:${id}:${clientIp(req)}`)) {
      await prisma.$executeRaw`UPDATE "HouseAd" SET "clicks" = "clicks" + 1 WHERE "id" = ${id}`;
    }
    return res.json({ success: true });
  }));

  // ---------------- ADMIN ----------------

  const settingsView = async (res) => {
    const settings = await getAdSettings();
    return res.json({
      success: true,
      settings,
      environment: { admobEnabled: envAdmobEnabled(env), intervalMinutes: envInterval(env) },
    });
  };

  app.get("/api/admin/ad-settings", requireAdmin, route("AD SETTINGS", (req, res) => settingsView(res)));

  // Body: { admobEnabled?: boolean|null, intervalMinutes?: number|null, sourceMode?: string|null }
  // null clears the saved value (falls back to the server env / default).
  app.put("/api/admin/ad-settings", requireAdmin, route("AD SETTINGS SAVE", async (req, res) => {
    await ensureTables();
    const body = req.body || {};
    const current = (await savedSettings()) || {};
    const next = {
      admobEnabled: current.admobEnabled ?? null,
      intervalMinutes: current.intervalMinutes ?? null,
      sourceMode: current.sourceMode ?? null,
    };

    if (body.admobEnabled !== undefined) {
      if (body.admobEnabled !== null && typeof body.admobEnabled !== "boolean") {
        return res.status(400).json({ success: false, message: "AdMob: zaɓi ON ko OFF." });
      }
      next.admobEnabled = body.admobEnabled;
    }
    if (body.intervalMinutes !== undefined) {
      if (body.intervalMinutes === null || body.intervalMinutes === "") {
        next.intervalMinutes = null;
      } else {
        const n = Number(body.intervalMinutes);
        if (!Number.isInteger(n) || n < MIN_INTERVAL || n > MAX_INTERVAL) {
          return res.status(400).json({
            success: false,
            message: `Minti ya kasance tsakanin ${MIN_INTERVAL} da ${MAX_INTERVAL}.`,
          });
        }
        next.intervalMinutes = n;
      }
    }
    if (body.sourceMode !== undefined) {
      if (body.sourceMode !== null && !MODES.includes(body.sourceMode)) {
        return res.status(400).json({ success: false, message: "Zaɓi admob, house ko mixed." });
      }
      next.sourceMode = body.sourceMode;
    }

    const by = req.webUser?.id ?? null;
    await prisma.$executeRaw`
      INSERT INTO "AdSettings" ("id", "admobEnabled", "intervalMinutes", "sourceMode", "updatedBy", "updatedAt")
      VALUES (${SETTINGS_ID}, ${next.admobEnabled}, ${next.intervalMinutes}, ${next.sourceMode}, ${by}, CURRENT_TIMESTAMP)
      ON CONFLICT ("id") DO UPDATE SET
        "admobEnabled" = EXCLUDED."admobEnabled",
        "intervalMinutes" = EXCLUDED."intervalMinutes",
        "sourceMode" = EXCLUDED."sourceMode",
        "updatedBy" = EXCLUDED."updatedBy",
        "updatedAt" = CURRENT_TIMESTAMP`;
    return settingsView(res);
  }));

  app.get("/api/admin/house-ads", requireAdmin, route("ADMIN HOUSE ADS", async (req, res) => {
    await ensureTables();
    const rows = await prisma.$queryRaw`SELECT * FROM "HouseAd" ORDER BY "id" DESC`;
    return res.json({ success: true, ads: rows.map(adminAd) });
  }));

  app.post("/api/admin/house-ads", requireAdmin, route("ADMIN HOUSE AD CREATE", async (req, res) => {
    await ensureTables();
    const { data, error } = readAdBody(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    const rows = await prisma.$queryRaw`
      INSERT INTO "HouseAd" ("type", "title", "body", "videoUrl", "imageUrl", "buttonLabel", "targetUrl",
        "minSeconds", "weight", "enabled", "updatedAt")
      VALUES (${data.type}, ${data.title}, ${data.body}, ${data.videoUrl}, ${data.imageUrl}, ${data.buttonLabel},
        ${data.targetUrl}, ${data.minSeconds}, ${data.weight}, ${data.enabled}, CURRENT_TIMESTAMP)
      RETURNING *`;
    return res.status(201).json({ success: true, ad: adminAd(rows[0]) });
  }));

  app.put("/api/admin/house-ads/:id", requireAdmin, route("ADMIN HOUSE AD UPDATE", async (req, res) => {
    const id = adId(req, res);
    if (!id) return undefined;
    await ensureTables();
    const currentRows = await prisma.$queryRaw`SELECT * FROM "HouseAd" WHERE "id" = ${id}`;
    if (!currentRows.length) return res.status(404).json({ success: false, message: "Ba a samu tallan ba." });
    const { data, error } = readAdBody(req.body, currentRows[0]);
    if (error) return res.status(400).json({ success: false, message: error });
    const rows = await prisma.$queryRaw`
      UPDATE "HouseAd" SET
        "type" = ${data.type}, "title" = ${data.title}, "body" = ${data.body}, "videoUrl" = ${data.videoUrl},
        "imageUrl" = ${data.imageUrl}, "buttonLabel" = ${data.buttonLabel}, "targetUrl" = ${data.targetUrl},
        "minSeconds" = ${data.minSeconds}, "weight" = ${data.weight}, "enabled" = ${data.enabled},
        "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${id}
      RETURNING *`;
    return res.json({ success: true, ad: adminAd(rows[0]) });
  }));

  app.delete("/api/admin/house-ads/:id", requireAdmin, route("ADMIN HOUSE AD DELETE", async (req, res) => {
    const id = adId(req, res);
    if (!id) return undefined;
    await ensureTables();
    await prisma.$executeRaw`DELETE FROM "HouseAd" WHERE "id" = ${id}`;
    return res.json({ success: true });
  }));

  ensureTables().catch((error) => {
    console.error("AD TABLES SETUP ERROR:", error?.code || error?.name);
  });

  return { getAdSettings, getAppAdsConfig };
}
