import { useEffect, useState } from "react";
import { App as CapacitorApp } from "@capacitor/app";

// Shows an in-app notice when a newer Android build is on the Play Store.
export function AppUpdatePrompt({ apiUrl, language }) {
  const [update, setUpdate] = useState(null);
  const ha = language === "HAUSA";

  useEffect(() => {
    if (!window.Capacitor?.isNativePlatform?.()) return;
    let cancelled = false;
    (async () => {
      try {
        const info = await CapacitorApp.getInfo();
        const current = Number(info?.build) || 0;
        const res = await fetch(`${apiUrl}/api/app-version`, { cache: "no-store" });
        const data = await res.json();
        const a = data?.android || {};
        if (cancelled || !current || !a.latestVersionCode || a.latestVersionCode <= current) return;
        const skipped = Number(localStorage.getItem("nf-update-skipped") || 0);
        const forced = a.minVersionCode > current;
        if (!forced && skipped >= a.latestVersionCode) return;
        setUpdate({ forced, latest: a.latestVersionCode, url: a.storeUrl });
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [apiUrl]);

  if (!update) return null;

  const openStore = () => {
    const market = "market://details?id=com.nigfilm.app";
    try { window.location.href = market; } catch {}
    setTimeout(() => window.open(update.url, "_system"), 600);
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
