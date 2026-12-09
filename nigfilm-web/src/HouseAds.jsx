// =====================================================
// NIGFILM - house ads ("My Ads") for the Android app
// =====================================================
// The owner's own ads, managed in Admin -> "Talla / Ads":
//  - VIDEO: Bunny Stream, YouTube or a direct .mp4 link.
//  - ACTION: title + text + button (Subscribe / Follow ...) that opens a
//    link outside the app. "Continue" appears a few seconds after the tap.
// A finished house ad counts exactly like a watched AdMob ad.

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { houseVideoSource, openExternal, trackHouseAd } from "./houseAdUtils";

const goldButton = {
  padding: "12px 22px",
  borderRadius: "999px",
  border: "none",
  background: "#d4af37",
  color: "#111",
  fontWeight: 900,
  fontSize: "15px",
};

export function HouseAdOverlay({ ad, language, apiUrl, onDone }) {
  const hausa = language === "HAUSA";
  const isAction = ad?.type === "ACTION";
  const minSeconds = Math.max(1, Number(ad?.minSeconds) || (isAction ? 5 : 15));

  // VIDEO: countdown starts right away. ACTION: after the button tap.
  const [deadline, setDeadline] = useState(() =>
    isAction ? null : Date.now() + minSeconds * 1000
  );
  const [left, setLeft] = useState(isAction ? null : minSeconds);
  const doneRef = useRef(false);

  useEffect(() => {
    if (ad?.id) trackHouseAd(apiUrl, ad.id, "impression");
  }, [apiUrl, ad?.id]);

  useEffect(() => {
    if (deadline === null) return undefined;
    // Time based, so it keeps counting while the viewer is in another app.
    const tick = () => setLeft(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 500);
    return () => clearInterval(timer);
  }, [deadline]);

  if (!ad) return null;

  const video = isAction ? null : houseVideoSource(ad.videoUrl);
  const canContinue = left === 0;

  function tapAction() {
    trackHouseAd(apiUrl, ad.id, "click");
    if (ad.targetUrl) openExternal(ad.targetUrl);
    setDeadline((current) => current ?? Date.now() + minSeconds * 1000);
  }

  function finish() {
    if (!canContinue || doneRef.current) return;
    doneRef.current = true;
    onDone?.();
  }

  const overlay = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={hausa ? "Talla" : "Ad"}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 2147483000,
        display: "flex",
        flexDirection: "column",
        background: "#000",
        color: "#fff",
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "10px 14px",
          fontSize: "12px",
          fontWeight: 900,
          letterSpacing: ".04em",
          color: "#d4af37",
        }}
      >
        <span>{hausa ? "TALLA" : "AD"}</span>
        {left !== null && left > 0 && (
          <span style={{ color: "#fff" }}>
            {hausa ? `Ci gaba cikin ${left}s` : `Continue in ${left}s`}
          </span>
        )}
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: isAction ? "18px" : 0,
        }}
      >
        {video?.kind === "iframe" && (
          <iframe
            src={video.src}
            title={ad.title || "Ad"}
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            style={{ width: "100%", height: "100%", border: 0, background: "#000" }}
          />
        )}
        {video?.kind === "video" && (
          <video
            src={video.src}
            autoPlay
            playsInline
            controls
            style={{ width: "100%", height: "100%", objectFit: "contain", background: "#000" }}
          />
        )}
        {!isAction && !video && (
          <div style={{ fontWeight: 800 }}>{ad.title || (hausa ? "Talla" : "Ad")}</div>
        )}

        {isAction && (
          <div
            style={{
              width: "100%",
              maxWidth: "420px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "14px",
              textAlign: "center",
              padding: "22px 18px",
              borderRadius: "18px",
              background: "#151515",
              border: "1px solid #2c2c2c",
            }}
          >
            {ad.imageUrl && (
              <img
                src={ad.imageUrl}
                alt=""
                style={{ width: "96px", height: "96px", objectFit: "cover", borderRadius: "20px" }}
              />
            )}
            <div style={{ fontSize: "20px", fontWeight: 900 }}>{ad.title}</div>
            {ad.body && (
              <div style={{ fontSize: "14px", lineHeight: 1.5, color: "#d8d8d8" }}>{ad.body}</div>
            )}
            <button type="button" onClick={tapAction} style={{ ...goldButton, background: "#e53935", color: "#fff" }}>
              {ad.buttonLabel || (hausa ? "Buɗe" : "Open")}
            </button>
            {deadline === null && (
              <div style={{ fontSize: "12px", color: "#aaa" }}>
                {hausa
                  ? `Danna "${ad.buttonLabel || "Buɗe"}" domin ci gaba da kallo.`
                  : `Tap "${ad.buttonLabel || "Open"}" to continue watching.`}
              </div>
            )}
          </div>
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "center", padding: "12px 14px 16px" }}>
        <button
          type="button"
          onClick={finish}
          disabled={!canContinue}
          style={{ ...goldButton, opacity: canContinue ? 1 : 0.45, minWidth: "200px" }}
        >
          {canContinue
            ? hausa ? "Ci gaba da kallo" : "Continue watching"
            : left === null
              ? hausa ? "Ci gaba da kallo" : "Continue watching"
              : hausa ? `Ci gaba cikin ${left}s` : `Continue in ${left}s`}
        </button>
      </div>
    </div>
  );

  if (typeof document === "undefined") return overlay;
  return createPortal(overlay, document.body);
}
