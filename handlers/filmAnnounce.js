// ======================================================
// AUTO "SABON FILM" PUSH when a new film's video becomes playable
// ======================================================
// Reuses queuePublishedFilmPush (campaign id "film-public:<filmId>"): the campaign id is
// unique, so each film is announced at most once whether the trigger is the background
// check, the admin status poll, or the Telegram publish flow. Hidden films are skipped.

import { queuePublishedFilmPush, readPublishedFilmPush } from "./pushNotifications.js";

const HOUR = 3600_000;
export const ANNOUNCE_WINDOW_MS = 48 * HOUR; // only films created in the last 48 h
export const POSTER_GRACE_MS = 6 * HOUR;     // wait this long for a poster before sending without one

const FILM_FIELDS = {
  id: true, title: true, hiddenFromCatalog: true, bunnyVideoId: true, webVideoUrl: true,
  posterFileId: true, posterUrl: true, createdAt: true,
};

export async function announceFilmIfReady({ prisma, film, baseUrl, now = Date.now(), queue = queuePublishedFilmPush, isReady }) {
  if (!film) return { status: "missing" };
  if (film.hiddenFromCatalog) return { status: "hidden" };
  const age = now - new Date(film.createdAt).getTime();
  if (!(age >= 0 && age <= ANNOUNCE_WINDOW_MS)) return { status: "tooOld" };
  if (!film.bunnyVideoId && !film.webVideoUrl) return { status: "notReady" };
  if (!film.posterFileId && !film.posterUrl && age < POSTER_GRACE_MS) return { status: "waitingPoster" };
  return queue({ prisma, film, baseUrl, ...(isReady ? { isReady } : {}) });
}

// Fire-and-forget hook for places that already know the film became playable.
export function announceFilmById({ prisma, filmId, baseUrl }) {
  return prisma.film.findUnique({ where: { id: Number(filmId) }, select: FILM_FIELDS })
    .then(film => announceFilmIfReady({ prisma, film, baseUrl }))
    .then(result => { if (result?.status === "queued") console.log("📣 NEW FILM PUSH QUEUED:", { filmId, devices: result.estimatedDevices }); return result; })
    .catch(error => { console.error("NEW FILM PUSH ERROR:", error?.code || error?.message); return { status: "error" }; });
}

export async function checkRecentFilmsOnce({ prisma, baseUrl, now = Date.now(), announce = announceFilmIfReady, readCampaign = readPublishedFilmPush }) {
  const films = await prisma.film.findMany({
    where: {
      hiddenFromCatalog: false,
      createdAt: { gte: new Date(now - ANNOUNCE_WINDOW_MS) },
      OR: [{ bunnyVideoId: { not: null } }, { webVideoUrl: { not: null } }],
    },
    select: FILM_FIELDS,
    orderBy: { id: "desc" },
    take: 20,
  });
  const results = [];
  for (const film of films) {
    if (await readCampaign(prisma, film.id)) continue; // already announced (or queued)
    const result = await announce({ prisma, film, baseUrl, now });
    if (result?.status === "queued") console.log("📣 NEW FILM PUSH QUEUED:", { filmId: film.id, devices: result.estimatedDevices });
    results.push({ filmId: film.id, status: result?.status });
  }
  return results;
}

export function startFilmAnnounceWatcher({ prisma, baseUrl, intervalMs = 2 * 60_000 }) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await checkRecentFilmsOnce({ prisma, baseUrl }); }
    catch (error) { console.error("NEW FILM PUSH CHECK FAILED:", error?.code || error?.message); }
    finally { running = false; }
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
