import { useEffect, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";
import { AppUpdate, AppUpdateAvailability } from "@capawesome/capacitor-app-update";

// Shows an in-app notice when a newer Android build is on the Play Store.
export function AppUpdatePrompt({ apiUrl, language }) {
  const [update, setUpdate] = useState(null);
  const ha = language === "HAUSA";

  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return;
    let cancelled = false;
    (async () => {
      let current = 0, latest = 0, forced = false, url = "", playAllowed = false;
      // 1) Ask Google Play directly: works automatically for every Play release.
      try {
        const info = await AppUpdate.getAppUpdateInfo();
        current = Number(info?.currentVersionCode) || 0;
        if (info?.updateAvailability === AppUpdateAvailability.UPDATE_AVAILABLE) {
          latest = Number(info.availableVersionCode) || current + 1;
          playAllowed = !!info.immediateUpdateAllowed;
        }
      } catch {}
      // 2) Optional server override (ANDROID_MIN_VERSION_CODE forces an update).
      try {
        if (!current) current = Number((await CapacitorApp.getInfo())?.build) || 0;
        const res = await fetch(`${apiUrl}/api/app-version`, { cache: "no-store" });
        const a = (await res.json())?.android || {};
        url = a.storeUrl || "";
        if (a.latestVersionCode > Math.max(current, latest)) latest = a.latestVersionCode;
        forced = !!current && a.minVersionCode > current;
      } catch {}
      if (cancelled || !current || latest <= current) return;
      const skipped = Number(localStorage.getItem("nf-update-skipped") || 0);
      if (!forced && skipped >= latest) return;
      setUpdate({ forced, latest, url: url || "https://play.google.com/store/apps/details?id=com.nigfilm.app", playAllowed });
    })();
    return () => { cancelled = true; };
  }, [apiUrl]);

  if (!update) return null;

  const openStore = async () => {
    if (update.playAllowed) {
      try { await AppUpdate.performImmediateUpdate(); return; } catch {}
    }
    try { await AppUpdate.openAppStore(); return; } catch {}
    window.open(update.url, "_system");
  };
  const later = () => {
    localStorage.setItem("nf-update-skipped", String(update.latest));
    setUpdate(null);
  };

  return <div role="dialog" aria-modal="true" aria-labelledby="nf-update-title" style={{position:"fixed",inset:0,background:"rgba(0,0,0,.75)",zIndex:100002,display:"flex",alignItems:"center",justifyContent:"center",padding:"20px"}}>
    <div style={{background:"#151515",color:"#fff",borderRadius:"18px",padding:"22px",maxWidth:"380px",width:"100%",border:"1px solid #e1bb3e",textAlign:"center"}}>
      <h2 id="nf-update-title" style={{color:"#e1bb3e",margin:"0 0 8px"}}>{ha ? "Sabon update yana nan" : "Update available"}</h2>
      <p style={{margin:"0 0 18px",color:"#ddd"}}>{ha ? "Akwai sabon NIGFILM a Play Store. Ka yi update domin samun sabbin abubuwa da gyare-gyare." : "A new version of NIGFILM is on the Play Store. Update to get the latest features and fixes."}</p>
      <button type="button" onClick={openStore} style={{width:"100%",minHeight:"48px",border:0,borderRadius:"12px",background:"#e1bb3e",color:"#111",fontWeight:900,fontSize:"16px"}}>{ha ? "Yi update" : "Update now"}</button>
      {!update.forced && <button type="button" onClick={later} style={{width:"100%",minHeight:"44px",marginTop:"10px",border:"1px solid #555",borderRadius:"12px",background:"transparent",color:"#ddd",fontSize:"15px"}}>{ha ? "Daga baya" : "Later"}</button>}
    </div>
  </div>;
}
