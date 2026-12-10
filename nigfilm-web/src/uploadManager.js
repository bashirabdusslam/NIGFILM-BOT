// Admin video upload manager.
// Keeps Bunny uploads running outside any one page: the admin can move around the
// app while a file uploads ("Upload zai ci gaba ko ka fita daga shafin").
// File uploads use tus (resumable, chunked, auto-retry, resumes after network loss).
// Link uploads ask the backend to let Bunny fetch the video, then watch encoding.
import * as tus from "tus-js-client";

const PENDING_KEY = "nigfilm_admin_pending_uploads";
const CHUNK_SIZE = 32 * 1024 * 1024;
const RETRY_DELAYS = [0, 2000, 5000, 10000, 20000, 30000, 60000, 60000, 120000, 120000];

let jobs = [];
const listeners = new Set();
const live = new Map(); // job id -> { upload, file, poll }
let wakeLock = null;
let config = { apiUrl: "", getToken: () => "" };

// App sets where the backend is and how to read the admin session token.
export function setUploadConfig(next) {
  config = { ...config, ...next };
}

export function getUploadConfig() {
  return config;
}

function emit() {
  const snapshot = jobs.slice();
  listeners.forEach((listener) => listener(snapshot));
  savePending();
  syncWakeLock();
}

export function subscribeUploads(listener) {
  listeners.add(listener);
  listener(jobs.slice());
  return () => listeners.delete(listener);
}

export function getJob(id) {
  return jobs.find((job) => job.id === id) || null;
}

function patch(id, changes) {
  jobs = jobs.map((job) => (job.id === id ? { ...job, ...changes, updatedAt: Date.now() } : job));
  emit();
}

function addJob(job) {
  jobs = [...jobs.filter((item) => !(item.filmId === job.filmId && isDone(item))), job];
  emit();
}

export function isActive(job) {
  return ["preparing", "uploading", "retrying", "fetching"].includes(job?.status);
}

function isDone(job) {
  return ["ready", "error", "cancelled"].includes(job?.status);
}

export function hasActiveUploads() {
  return jobs.some((job) => job.kind === "file" && isActive(job));
}

function savePending() {
  try {
    const pending = jobs
      .filter((job) => job.kind === "file" && ["preparing", "uploading", "retrying", "paused", "interrupted"].includes(job.status))
      .map(({ id, filmId, title, fileName, fileSize, progress }) => ({ id, filmId, title, fileName, fileSize, progress }));
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  } catch {
    // storage full or blocked: resume still works through tus fingerprints
  }
}

function loadPending() {
  try {
    const saved = JSON.parse(localStorage.getItem(PENDING_KEY) || "[]");
    if (!Array.isArray(saved)) return;
    jobs = saved.map((job) => ({
      ...job,
      kind: "file",
      status: "interrupted",
      message: "Upload bai ƙare ba. Zaɓi file ɗin kuma, zai ci gaba daga inda ya tsaya.",
      updatedAt: Date.now(),
    }));
  } catch {
    jobs = [];
  }
}

async function syncWakeLock() {
  const needed = jobs.some(isActive) && typeof document !== "undefined" && document.visibilityState === "visible";
  try {
    if (needed && !wakeLock && navigator.wakeLock?.request) {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener?.("release", () => { wakeLock = null; });
    } else if (!needed && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch {
    wakeLock = null;
  }
}

async function api(apiUrl, token, path, body) {
  const response = await fetch(`${apiUrl}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.message || `Server ya dawo da kuskure (${response.status}).`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

// Watch Bunny encoding after upload/fetch until ready or failed.
function watchEncoding(id, apiUrl, getToken) {
  const entry = live.get(id) || {};
  clearTimeout(entry.poll);
  let misses = 0;
  const tick = async () => {
    const job = getJob(id);
    if (!job || job.status === "cancelled") return;
    try {
      const data = await api(apiUrl, getToken(), `/api/admin/bunny/status/${job.filmId}`);
      const bunny = data?.bunny || {};
      misses = 0;
      if (bunny.ready || bunny.playable) {
        patch(id, { status: "ready", progress: 100, message: "✅ Video ya shirya. Masu kallo za su iya kallo yanzu." });
        return;
      }
      if (bunny.failed) {
        patch(id, {
          status: "error",
          message: job.kind === "link"
            ? "❌ Bunny ya kasa jawo/encoding video. Duba ko link ɗin bai ƙare ba, sannan a sake."
            : "❌ Bunny ya kasa encoding video. A sake upload.",
        });
        return;
      }
      const encode = Number(bunny.progress || 0);
      patch(id, {
        status: job.kind === "link" ? "fetching" : "encoding",
        encodeProgress: encode,
        message: job.kind === "link" && Number(bunny.statusCode) === 0 && !encode
          ? "Ana jawo video daga link…"
          : `Bunny yana encoding… ${encode.toFixed(0)}%`,
      });
    } catch {
      misses += 1;
      if (misses > 20) {
        patch(id, { status: "encoding", message: "Ba a iya duba status yanzu. Danna Refresh Status daga baya." });
        return;
      }
    }
    live.set(id, { ...(live.get(id) || {}), poll: setTimeout(tick, 15000) });
  };
  live.set(id, { ...entry, poll: setTimeout(tick, 5000) });
}

// Upload a file to the film's Bunny video (creates it if missing).
// Returns the job id.
export async function startFileUpload({ apiUrl, getToken, filmId, title, file }) {
  const existing = jobs.find((job) => job.filmId === filmId && job.kind === "file" && isActive(job));
  if (existing) return existing.id;

  const id = `file-${filmId}-${Date.now()}`;
  addJob({
    id, kind: "file", filmId, title: title || file.name, fileName: file.name, fileSize: file.size,
    status: "preparing", progress: 0, message: "Ana shirya upload…", updatedAt: Date.now(),
  });
  // drop older interrupted copies of this film
  jobs = jobs.filter((job) => !(job.filmId === filmId && job.status === "interrupted" && job.id !== id));
  emit();

  try {
    const data = await api(apiUrl, getToken(), "/api/admin/bunny/prepare-upload", { filmId });
    const info = data?.upload;
    if (!info?.endpoint || !info?.libraryId || !info?.videoId || !info?.authorizationSignature || !info?.authorizationExpire) {
      throw new Error("Backend bai dawo da cikakken Bunny upload credentials ba.");
    }

    const upload = new tus.Upload(file, {
      endpoint: info.endpoint,
      chunkSize: CHUNK_SIZE,
      retryDelays: RETRY_DELAYS,
      removeFingerprintOnSuccess: true,
      headers: {
        AuthorizationSignature: info.authorizationSignature,
        AuthorizationExpire: info.authorizationExpire,
        VideoId: info.videoId,
        LibraryId: info.libraryId,
      },
      metadata: { filetype: file.type || "video/mp4", title: data?.film?.title || title || file.name },
      onShouldRetry(error, retryAttempt) {
        const status = error?.originalResponse?.getStatus?.();
        patch(id, {
          status: "retrying",
          message: `Network ya katse. Ana sake gwadawa (${retryAttempt + 1})…`,
        });
        return !status || status === 409 || status === 423 || status >= 500 || status === 429;
      },
      onError(error) {
        const offline = typeof navigator !== "undefined" && navigator.onLine === false;
        patch(id, {
          status: offline ? "paused" : "error",
          message: offline
            ? "Babu internet. Upload zai ci gaba da kansa idan internet ya dawo."
            : `❌ ${error?.message ? "Upload ya tsaya" : "Upload bai yi nasara ba"}. Danna "Ci gaba" don sake gwadawa.`,
        });
      },
      onProgress(sent, total) {
        const progress = total > 0 ? Math.min(100, (sent / total) * 100) : 0;
        patch(id, {
          status: "uploading",
          progress,
          message: `Ana upload… ${progress.toFixed(1)}% — zai ci gaba ko ka bar wannan shafi.`,
        });
      },
      onSuccess() {
        patch(id, {
          status: "encoding",
          progress: 100,
          message: "✅ Upload ya gama. Bunny yana encoding…",
        });
        watchEncoding(id, apiUrl, getToken);
      },
    });

    live.set(id, { upload, file });
    const previous = await upload.findPreviousUploads();
    if (previous.length > 0) upload.resumeFromPreviousUpload(previous[0]);
    upload.start();
  } catch (error) {
    patch(id, { status: "error", message: `❌ ${error?.message || "An kasa fara upload."}` });
  }
  return id;
}

// Resume a stopped upload (same file object), e.g. after an error.
export function resumeUpload(id) {
  const entry = live.get(id);
  const job = getJob(id);
  if (!entry?.upload || !job) return false;
  patch(id, { status: "uploading", message: "Ana ci gaba da upload…" });
  entry.upload.start();
  return true;
}

export function cancelUpload(id) {
  const entry = live.get(id);
  if (entry?.upload) entry.upload.abort(false).catch(() => {});
  if (entry?.poll) clearTimeout(entry.poll);
  live.delete(id);
  jobs = jobs.filter((job) => job.id !== id);
  emit();
}

export function dismissJob(id) {
  const entry = live.get(id);
  if (entry?.poll) clearTimeout(entry.poll);
  live.delete(id);
  jobs = jobs.filter((job) => job.id !== id);
  emit();
}

// Let Bunny pull the video from a direct link. Resolves with the server response;
// rejects with error.status 409 + error.data.needsReplace when the film already has a video.
export async function startLinkUpload({ apiUrl, getToken, filmId, title, url, replace = false }) {
  const id = `link-${filmId}-${Date.now()}`;
  addJob({
    id, kind: "link", filmId, title, status: "fetching", progress: 0,
    message: "Ana jawo video daga link…", updatedAt: Date.now(),
  });
  try {
    const data = await api(apiUrl, getToken(), "/api/admin/bunny/fetch-from-url", { filmId, url, replace });
    patch(id, { status: "fetching", message: "Ana jawo video daga link… Bunny zai yi encoding bayan haka." });
    watchEncoding(id, apiUrl, getToken);
    return { id, data };
  } catch (error) {
    if (error?.status === 409 && error?.data?.needsReplace) {
      dismissJob(id);
    } else {
      patch(id, { status: "error", message: `❌ ${error?.message || "An kasa jawo video daga link."}` });
    }
    throw error;
  }
}

// Auto-resume uploads paused by lost internet.
if (typeof window !== "undefined") {
  loadPending();
  window.addEventListener("online", () => {
    jobs.filter((job) => job.status === "paused" || job.status === "error").forEach((job) => {
      if (live.get(job.id)?.upload) resumeUpload(job.id);
    });
  });
  window.addEventListener("beforeunload", (event) => {
    if (!hasActiveUploads()) return;
    event.preventDefault();
    event.returnValue = "Upload yana gudana. Idan ka rufe, zai tsaya.";
    return event.returnValue;
  });
  document.addEventListener("visibilitychange", () => { syncWakeLock(); });
}
