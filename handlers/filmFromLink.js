// ======================================================
// FILM VIDEO "DAGA LINK" (Bunny Stream fetch from URL)
// ======================================================
// Admin pastes a direct video URL; Bunny Stream downloads it itself
// (POST /library/{libraryId}/videos/fetch). Uses the same env vars as the
// existing Bunny upload code: BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_API_KEY.

import express from "express";

const BUNNY_API = "https://video.bunnycdn.com";

export function getBunnyStreamConfig(env = process.env) {
  const libraryId = String(env.BUNNY_STREAM_LIBRARY_ID || "").trim();
  const apiKey = String(env.BUNNY_STREAM_API_KEY || "").trim();
  return libraryId && apiKey ? { libraryId, apiKey } : null;
}

export function buildWebVideoUrl(libraryId, bunnyVideoId) {
  return `https://player.mediadelivery.net/embed/${libraryId}/${bunnyVideoId}`;
}

export function cleanVideoUrl(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > 4096) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function bunnyError(message, status, detail) {
  return Object.assign(new Error(message), { statusCode: status, bunnyDetail: detail });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function guidFrom(data) {
  const value = data?.guid || data?.id || data?.videoId || data?.videoGuid || data?.video?.guid;
  return typeof value === "string" && /^[0-9a-f-]{20,}$/i.test(value.trim()) ? value.trim() : null;
}

// Ask Bunny to fetch the video from `url`. Returns the new Bunny video guid.
// Bunny's fetch response does not document the guid, so a unique tag is put in the
// title and, if the response lacks the guid, the library is searched for that tag.
export async function bunnyFetchFromUrl({ libraryId, apiKey, url, title, fetcher = fetch, wait = sleep }) {
  const tag = `nf${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const fullTitle = `${String(title || "NIGFILM").slice(0, 180)} [${tag}]`;

  const response = await fetcher(`${BUNNY_API}/library/${libraryId}/videos/fetch`, {
    method: "POST",
    headers: { AccessKey: apiKey, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ url, title: fullTitle }),
  });
  const data = await response.json().catch(() => null);

  if (!response.ok || data?.success === false) {
    throw bunnyError(
      "Bunny ya ƙi karɓar wannan link. Tabbatar link ɗin video ne kai tsaye (.mp4) kuma bai ƙare ba.",
      response.ok ? 502 : response.status,
      data?.message || null
    );
  }

  const direct = guidFrom(data);
  if (direct) return direct;

  for (let attempt = 0; attempt < 8; attempt++) {
    if (attempt) await wait(1500);
    const list = await fetcher(
      `${BUNNY_API}/library/${libraryId}/videos?page=1&itemsPerPage=10&orderBy=date&search=${encodeURIComponent(tag)}`,
      { headers: { AccessKey: apiKey, Accept: "application/json" } }
    );
    const listData = await list.json().catch(() => null);
    const match = (listData?.items || []).find((item) => String(item?.title || "").includes(tag));
    if (match?.guid) return String(match.guid);
  }

  throw bunnyError("Bunny ya karɓi link amma ba a samu ID ɗin video ba. Duba Bunny dashboard.", 502, null);
}

async function deleteBunnyVideo({ libraryId, apiKey, guid, fetcher = fetch }) {
  await fetcher(`${BUNNY_API}/library/${libraryId}/videos/${guid}`, {
    method: "DELETE",
    headers: { AccessKey: apiKey },
  }).catch(() => {});
}

const FILM_SELECT = {
  id: true, title: true, description: true, category: true, studioId: true,
  studio: { select: { id: true, name: true, slug: true, logoUrl: true } },
  price: true, posterFileId: true, posterUrl: true, bunnyVideoId: true, webVideoUrl: true,
  featured: true, hiddenFromCatalog: true, createdAt: true, updatedAt: true,
};

function publicFilm(film) {
  return { ...film, posterUrl: film.posterUrl || `/api/films/${film.id}/poster` };
}

function posterMime(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return "image/png";
  if (bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}

const POSTER_EXT = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function telegramErrorText(error) {
  const desc = error?.response?.description || error?.description;
  const code = error?.response?.error_code || error?.error_code;
  const raw = desc ? `${code ? code + " " : ""}${desc}` : String(error?.message || error?.code || error || "unknown");
  // Never leak the bot token that appears in Bot API request URLs.
  return raw.replace(/bot\d+:[A-Za-z0-9_-]+/g, "bot[REDACTED]").slice(0, 300);
}

// Sends the poster to the admin chat and returns the largest photo file_id.
// Try 1: Telegraf (filename with a real extension). Try 2, only on a network error
// such as "socket hang up" (stale keep-alive socket): direct Bot API call with native
// fetch + FormData on a fresh connection, with a timeout.
export async function uploadPosterToTelegram({ telegram, chatId, bytes, mime, caption, fetcher = fetch, timeoutMs = 45000 }) {
  const filename = `poster.${POSTER_EXT[mime] || "jpg"}`;
  const pick = (message) => {
    const photos = Array.isArray(message?.photo) ? message.photo : [];
    return photos[photos.length - 1]?.file_id || null;
  };
  let firstError;
  try {
    const message = await telegram.sendPhoto(chatId, { source: bytes, filename }, { caption, disable_notification: true });
    const id = pick(message);
    if (id) return id;
    firstError = new Error("Telegram bai dawo da photo ba.");
  } catch (error) {
    if (error?.response?.error_code) throw error; // real Bot API error: retrying won't help
    firstError = error;
  }
  const token = telegram?.token;
  if (!token) throw firstError;
  const apiRoot = String(telegram?.options?.apiRoot || "https://api.telegram.org").replace(/\/$/, "");
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append("caption", caption || "");
  form.append("disable_notification", "true");
  form.append("photo", new Blob([bytes], { type: mime || "image/jpeg" }), filename);
  let response;
  try {
    response = await fetcher(`${apiRoot}/bot${token}/sendPhoto`, { method: "POST", body: form, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    throw new Error(`${telegramErrorText(firstError)}; retry: ${telegramErrorText(error)}`);
  }
  const data = await response.json().catch(() => null);
  if (!data?.ok) {
    const err = new Error(data?.description || `HTTP ${response.status}`);
    err.response = { error_code: data?.error_code || response.status, description: data?.description || `HTTP ${response.status}` };
    throw err;
  }
  const id = pick(data.result);
  if (!id) throw new Error("Telegram bai dawo da photo ba.");
  return id;
}

// Validates fields for a new film. Same rules as POST /api/admin/films,
// plus "genre" as an alias of category and studio lookup by name/slug.
export async function parseNewFilm(body, prisma) {
  const title = String(body?.title || "").trim();
  const description = String(body?.description || "").trim();
  const category = String(body?.category || body?.genre || "").trim();
  const price = Number(body?.price);

  if (!title) return { error: "Ka saka sunan film." };
  if (!description) return { error: "Ka saka description." };
  if (!category) return { error: "Ka saka category/genre." };
  if (!Number.isInteger(price) || price < 0) return { error: "Ka saka price mai kyau." };

  let studioId = null;
  const rawStudioId = body?.studioId;
  const studioName = String(body?.studio || "").trim();
  let studio = null;
  if (rawStudioId !== undefined && rawStudioId !== null && rawStudioId !== "") {
    studioId = Number(rawStudioId);
    if (!Number.isInteger(studioId) || studioId <= 0) return { error: "Studio ID bai dace ba." };
    studio = await prisma.studio.findUnique({ where: { id: studioId } });
  } else if (studioName) {
    studio = await prisma.studio.findFirst({
      where: {
        OR: [
          { name: { equals: studioName, mode: "insensitive" } },
          { slug: { equals: studioName, mode: "insensitive" } },
        ],
      },
    });
    if (!studio) return { error: `Ba a samu studio/company mai suna "${studioName}" ba.`, status: 404 };
  }
  if ((rawStudioId || studioName) && !studio) return { error: "Ba a samu wannan studio/company ba.", status: 404 };
  if (studio && !studio.active) return { error: "Wannan studio/company ba ya aiki a yanzu." };
  if (studio) studioId = studio.id;

  let posterUrl = null;
  if (body?.posterUrl) {
    try {
      const url = new URL(String(body.posterUrl).trim());
      if (url.protocol !== "https:") throw new Error();
      posterUrl = url.toString();
    } catch {
      return { error: "posterUrl dole ya zama https link." };
    }
  }

  return {
    data: {
      title, description, category, studioId, price,
      featured: body?.featured === true,
      hiddenFromCatalog: body?.hiddenFromCatalog === true,
      posterUrl,
    },
  };
}

export function registerFilmFromLink({ app, prisma, requireAdmin, bot, adminChatId, fetcher = fetch, env = process.env }) {
  // --------------------------------------------------
  // Existing film: pull its video from a link.
  // Body: { filmId, url, replace? }
  // --------------------------------------------------
  app.post("/api/admin/bunny/fetch-from-url", requireAdmin, async (req, res) => {
    try {
      const filmId = Number(req.body?.filmId);
      if (!Number.isInteger(filmId) || filmId <= 0) {
        return res.status(400).json({ success: false, message: "Film ID bai dace ba." });
      }
      const url = cleanVideoUrl(req.body?.url || req.body?.videoUrl);
      if (!url) return res.status(400).json({ success: false, message: "Ka saka link na video mai kyau (https://...)." });

      const config = getBunnyStreamConfig(env);
      if (!config) return res.status(500).json({ success: false, message: "Bunny Stream config bai cika ba." });

      const film = await prisma.film.findUnique({ where: { id: filmId }, select: { id: true, title: true, bunnyVideoId: true } });
      if (!film) return res.status(404).json({ success: false, message: "Ba a samu wannan film ba." });

      if (film.bunnyVideoId && req.body?.replace !== true) {
        return res.status(409).json({
          success: false,
          needsReplace: true,
          message: "Wannan film yana da video tuni. Tabbatar kana son maye gurbinsa.",
        });
      }

      const bunnyVideoId = await bunnyFetchFromUrl({ ...config, url, title: film.title, fetcher });
      const webVideoUrl = buildWebVideoUrl(config.libraryId, bunnyVideoId);

      try {
        const updated = await prisma.film.update({
          where: { id: film.id },
          data: { bunnyVideoId, webVideoUrl },
          select: FILM_SELECT,
        });
        console.log("✅ BUNNY FETCH FROM URL:", { filmId: film.id, bunnyVideoId, replaced: Boolean(film.bunnyVideoId) });
        return res.status(202).json({
          success: true,
          message: "Bunny ya karɓi link. Ana jawo video sannan a yi encoding.",
          film: publicFilm(updated),
          bunnyVideoId,
          previousBunnyVideoId: film.bunnyVideoId || null,
        });
      } catch (databaseError) {
        console.error("❌ DATABASE UPDATE FAILED AFTER BUNNY FETCH:", databaseError?.code || databaseError);
        await deleteBunnyVideo({ ...config, guid: bunnyVideoId, fetcher });
        return res.status(500).json({ success: false, message: "An kasa sabunta film a database." });
      }
    } catch (error) {
      console.error("❌ BUNNY FETCH FROM URL ERROR:", error?.message, error?.bunnyDetail || "");
      return res.status(error?.statusCode >= 400 && error.statusCode < 600 ? 502 : 500).json({
        success: false,
        message: error?.message || "An samu matsala wajen jawo video daga link.",
        bunnyMessage: error?.bunnyDetail || undefined,
      });
    }
  });

  // --------------------------------------------------
  // New film + video from link in one call (for automated admin clients).
  // Body (JSON): { title, description, category|genre, price, studioId|studio,
  //   featured?, hiddenFromCatalog?, posterUrl?, duration?, videoUrl }
  // Poster file: send it afterwards to POST /api/admin/films/:filmId/poster.
  // --------------------------------------------------
  app.post("/api/admin/films/from-link", requireAdmin, async (req, res) => {
    try {
      const parsed = await parseNewFilm(req.body, prisma);
      if (parsed.error) return res.status(parsed.status || 400).json({ success: false, message: parsed.error });

      const url = cleanVideoUrl(req.body?.videoUrl || req.body?.url);
      if (!url) return res.status(400).json({ success: false, message: "Ka saka videoUrl mai kyau (https://...)." });

      const config = getBunnyStreamConfig(env);
      if (!config) return res.status(500).json({ success: false, message: "Bunny Stream config bai cika ba." });

      const bunnyVideoId = await bunnyFetchFromUrl({ ...config, url, title: parsed.data.title, fetcher });
      const webVideoUrl = buildWebVideoUrl(config.libraryId, bunnyVideoId);

      let film;
      try {
        film = await prisma.film.create({
          data: {
            ...parsed.data,
            posterFileId: null,
            bunnyVideoId,
            webVideoUrl,
            trailerEnabled: false,
            trailerUrl: null,
            trailerBunnyVideoId: null,
          },
          select: FILM_SELECT,
        });
      } catch (databaseError) {
        console.error("❌ CREATE FILM FROM LINK DB ERROR:", databaseError?.code || databaseError);
        await deleteBunnyVideo({ ...config, guid: bunnyVideoId, fetcher });
        return res.status(500).json({ success: false, message: "An kasa ƙirƙirar film a database." });
      }

      console.log("✅ ADMIN FILM CREATED FROM LINK:", film.id, film.title, bunnyVideoId);
      const ignored = req.body?.duration !== undefined ? ["duration"] : [];
      return res.status(201).json({
        success: true,
        message: "An ƙirƙiri film. Bunny yana jawo video daga link.",
        film: publicFilm(film),
        bunnyVideoId,
        statusUrl: `/api/admin/bunny/status/${film.id}`,
        posterUploadUrl: `/api/admin/films/${film.id}/poster`,
        ...(ignored.length ? { ignoredFields: ignored, note: "Film ba shi da filin duration; Bunny yana auna tsawon video da kansa." } : {}),
      });
    } catch (error) {
      console.error("❌ CREATE FILM FROM LINK ERROR:", error?.message, error?.bunnyDetail || "");
      return res.status(error?.statusCode >= 400 && error.statusCode < 600 ? 502 : 500).json({
        success: false,
        message: error?.message || "An samu matsala wajen ƙirƙirar film daga link.",
        bunnyMessage: error?.bunnyDetail || undefined,
      });
    }
  });

  // --------------------------------------------------
  // Poster upload: raw image body (Content-Type image/jpeg | image/png | image/webp, max 5 MB).
  // Stored the same way as existing posters: a Telegram photo file_id (posterFileId),
  // served by GET /api/films/:id/poster.
  // --------------------------------------------------
  app.post(
    "/api/admin/films/:filmId/poster",
    requireAdmin,
    express.raw({ type: ["image/jpeg", "image/png", "image/webp", "application/octet-stream"], limit: "5mb" }),
    async (req, res) => {
      try {
        const filmId = Number(req.params.filmId);
        if (!Number.isInteger(filmId) || filmId <= 0) {
          return res.status(400).json({ success: false, message: "Film ID bai dace ba." });
        }
        const bytes = req.body;
        const mime = posterMime(bytes);
        if (!mime) {
          return res.status(400).json({ success: false, message: "Zaɓi hoton JPG, PNG ko WEBP da bai wuce 5 MB ba." });
        }
        if (!bot || !adminChatId) {
          return res.status(500).json({ success: false, message: "Ba a saita Telegram bot/admin chat ba don ajiye poster." });
        }
        const film = await prisma.film.findUnique({ where: { id: filmId }, select: { id: true, title: true } });
        if (!film) return res.status(404).json({ success: false, message: "Ba a samu wannan film ba." });

        let fileId;
        try {
          fileId = await uploadPosterToTelegram({
            telegram: bot.telegram,
            chatId: adminChatId,
            bytes,
            mime,
            caption: `🖼️ Poster: ${film.title} (#${film.id})`,
          });
        } catch (error) {
          const detail = telegramErrorText(error);
          console.error("❌ ADMIN POSTER UPLOAD ERROR (telegram):", detail);
          return res.status(502).json({ success: false, message: `Telegram ya ƙi poster: ${detail}. Sake gwadawa daga Manage Films.` });
        }

        const updated = await prisma.film.update({
          where: { id: film.id },
          data: { posterFileId: fileId, posterUrl: null },
          select: FILM_SELECT,
        });
        return res.status(200).json({ success: true, message: "An saka poster.", film: publicFilm(updated) });
      } catch (error) {
        const detail = telegramErrorText(error);
        console.error("❌ ADMIN POSTER UPLOAD ERROR:", detail);
        return res.status(500).json({ success: false, message: `An kasa saka poster: ${detail}` });
      }
    }
  );

  // express.raw rejects bodies over the limit with 413 before the handler runs.
  app.use("/api/admin/films/:filmId/poster", (error, _req, res, next) => {
    if (error?.type === "entity.too.large") {
      return res.status(413).json({ success: false, message: "Hoton ya yi girma (max 5 MB)." });
    }
    return next(error);
  });
}
