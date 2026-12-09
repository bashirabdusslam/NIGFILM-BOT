// Helpers for house ads ("My Ads") in the Android app. See HouseAds.jsx.

// Random enabled ad, weighted by `weight` (default 1).
export function pickHouseAd(ads, lastId) {
  const list = Array.isArray(ads) ? ads.filter(Boolean) : [];
  if (!list.length) return null;
  // Avoid the same ad twice in a row when there is a choice.
  const pool = list.length > 1 ? list.filter((ad) => ad.id !== lastId) : list;
  const total = pool.reduce((sum, ad) => sum + Math.max(1, Number(ad.weight) || 1), 0);
  let roll = Math.random() * total;
  for (const ad of pool) {
    roll -= Math.max(1, Number(ad.weight) || 1);
    if (roll < 0) return ad;
  }
  return pool[pool.length - 1];
}

export function trackHouseAd(apiUrl, id, kind) {
  if (!apiUrl || !id) return;
  try {
    fetch(`${apiUrl}/api/house-ads/${encodeURIComponent(id)}/${kind}`, {
      method: "POST",
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});
  } catch {
    // counters are best effort
  }
}

export function openExternal(url) {
  try {
    // Capacitor opens "_system" links in the phone's browser / app.
    window.open(url, "_system");
  } catch {
    try {
      window.location.href = url;
    } catch {
      // ignore
    }
  }
}

function youtubeId(url) {
  const host = url.hostname.replace(/^www\.|^m\./, "");
  if (host === "youtu.be") return url.pathname.slice(1).split("/")[0];
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.searchParams.get("v")) return url.searchParams.get("v");
    const match = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
    if (match) return match[1];
  }
  return "";
}

// -> { kind: "iframe" | "video", src }
export function houseVideoSource(raw) {
  let url;
  try {
    url = new URL(String(raw || "").trim());
  } catch {
    return null;
  }

  const yt = youtubeId(url);
  if (yt) {
    return {
      kind: "iframe",
      src: `https://www.youtube.com/embed/${encodeURIComponent(yt)}?autoplay=1&playsinline=1&rel=0&modestbranding=1&controls=1`,
    };
  }

  if (/(^|\.)mediadelivery\.net$/.test(url.hostname)) {
    url.pathname = url.pathname.replace(/^\/play\//, "/embed/");
    url.searchParams.set("autoplay", "true");
    url.searchParams.set("preload", "true");
    url.searchParams.set("responsive", "true");
    return { kind: "iframe", src: url.toString() };
  }

  if (/\.(mp4|webm|m4v|mov|m3u8)$/i.test(url.pathname)) {
    return { kind: "video", src: url.toString() };
  }

  // Any other embeddable player page.
  return { kind: "iframe", src: url.toString() };
}

