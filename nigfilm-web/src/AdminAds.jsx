import { useCallback, useEffect, useState } from "react";
import "./AdminTransactions.css";
import "./AdminCategories.css";
import { Icon } from "./Icons";

// Admin -> "Talla / Ads": AdMob switch, minutes per ad, ad source mode,
// and the owner's own house ads ("My Ads") with impressions / clicks.

async function call(apiUrl, token, path, method = "GET", body) {
  const response = await fetch(`${apiUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.success) {
    throw new Error(
      data?.message ||
        (response.status === 404
          ? "Server bai da saitin talla tukuna (sai an tura sabon backend)."
          : `An kasa haɗuwa da server (${response.status}).`)
    );
  }
  return data;
}

const MODES = [
  { value: "admob", label: "AdMob kawai (My Ads idan AdMob ya kasa)" },
  { value: "house", label: "My Ads kawai" },
  { value: "mixed", label: "Gauraye (AdMob da My Ads a jere)" },
];

const EMPTY_AD = {
  type: "VIDEO",
  title: "",
  body: "",
  videoUrl: "",
  imageUrl: "",
  buttonLabel: "Subscribe",
  targetUrl: "",
  minSeconds: 15,
  weight: 1,
  enabled: true,
};

function AdSettings({ apiUrl, token }) {
  const [data, setData] = useState(null);
  const [admob, setAdmob] = useState("env");
  const [minutes, setMinutes] = useState("");
  const [mode, setMode] = useState("admob");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const apply = (result) => {
    setData(result);
    const s = result.settings;
    setAdmob(s.source.admobEnabled === "admin" ? (s.admobEnabled ? "on" : "off") : "env");
    setMinutes(s.source.intervalMinutes === "admin" ? String(s.intervalMinutes) : "");
    setMode(s.sourceMode);
  };

  useEffect(() => {
    call(apiUrl, token, "/api/admin/ad-settings").then(apply).catch((e) => setError(e.message));
  }, [apiUrl, token]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await call(apiUrl, token, "/api/admin/ad-settings", "PUT", {
        admobEnabled: admob === "env" ? null : admob === "on",
        intervalMinutes: minutes.trim() === "" ? null : Number(minutes),
        sourceMode: mode,
      });
      apply(result);
      setNotice("An adana. App zai ɗauki sabon saiti cikin mintuna kaɗan.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const s = data?.settings;
  const env = data?.environment;

  return (
    <section className="admin-category-row">
      <h2 style={{ margin: 0, color: "var(--gold, #d4af37)" }}>Saitin talla (Android app)</h2>
      {!data && !error && <p role="status">Ana loda saiti…</p>}
      {s && (
        <p className="admin-category-help" style={{ margin: 0 }}>
          Yanzu: AdMob <strong>{s.admobEnabled ? "ON" : "OFF"}</strong> · kowane talla yana buɗe{" "}
          <strong>minti {s.intervalMinutes}</strong> · tushe: <strong>{s.sourceMode}</strong>
        </p>
      )}
      {s && (
        <form className="transactions-filters" onSubmit={save}>
          <label>AdMob
            <select value={admob} disabled={busy} onChange={(e) => setAdmob(e.target.value)}>
              <option value="on">ON</option>
              <option value="off">OFF</option>
              <option value="env">Saitin server ({env?.admobEnabled ? "ON" : "OFF"})</option>
            </select>
          </label>
          <label>Minti nawa kowane talla yake buɗewa (2-60)
            <input
              type="number"
              min={2}
              max={60}
              value={minutes}
              placeholder={`Saitin server: ${env?.intervalMinutes ?? 5}`}
              disabled={busy}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
          <label>Tushen talla
            <select value={mode} disabled={busy} onChange={(e) => setMode(e.target.value)}>
              {MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
          <button type="submit" disabled={busy}><Icon name="check" /> {busy ? "Ana adanawa…" : "Adana saiti"}</button>
        </form>
      )}
      <p className="admin-category-help" style={{ margin: 0 }}>
        Idan AdMob yana OFF, My Ads ne kaɗai ake nunawa. Idan AdMob OFF kuma babu My Ads mai aiki,
        masu kallo kyauta ba za su ga talla ba. Idan talla bai samu ba a lokacin kallo, film yana tsayawa
        har sai an kalli talla ko an siya film.
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status" className="admin-category-notice">{notice}</p>}
    </section>
  );
}

function AdForm({ initial, busy, submitLabel, onSubmit, onCancel }) {
  const [ad, setAd] = useState({ ...EMPTY_AD, ...initial });
  const set = (key) => (e) =>
    setAd((current) => ({
      ...current,
      [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value,
    }));
  const isVideo = ad.type === "VIDEO";

  function changeType(e) {
    const type = e.target.value;
    setAd((current) => ({
      ...current,
      type,
      minSeconds:
        Number(current.minSeconds) === (type === "VIDEO" ? 5 : 15)
          ? type === "VIDEO" ? 15 : 5
          : current.minSeconds,
    }));
  }

  function submit(e) {
    e.preventDefault();
    onSubmit({
      ...ad,
      minSeconds: Number(ad.minSeconds),
      weight: Number(ad.weight) || 1,
    });
  }

  return (
    <form className="transactions-filters" onSubmit={submit}>
      <label>Nau'i
        <select value={ad.type} disabled={busy} onChange={changeType}>
          <option value="VIDEO">VIDEO (Bunny / YouTube / mp4)</option>
          <option value="ACTION">ACTION (Subscribe / Follow / link)</option>
        </select>
      </label>
      <label>Title{isVideo ? " (optional)" : ""}
        <input value={ad.title} maxLength={80} disabled={busy} onChange={set("title")}
          placeholder={isVideo ? "misali: Sabon film" : "misali: Subscribe a YouTube channel ɗinmu"} />
      </label>
      {isVideo ? (
        <label>Link na video
          <input value={ad.videoUrl} disabled={busy} onChange={set("videoUrl")}
            placeholder="https://iframe.mediadelivery.net/embed/... ko https://youtu.be/... ko .mp4" />
        </label>
      ) : (
        <>
          <label>Gajeren rubutu
            <input value={ad.body} maxLength={300} disabled={busy} onChange={set("body")}
              placeholder="misali: Ka danna Subscribe domin samun sababbin films" />
          </label>
          <label>Link na hoto (optional)
            <input value={ad.imageUrl} disabled={busy} onChange={set("imageUrl")} placeholder="https://..." />
          </label>
          <label>Rubutun maɓalli
            <input value={ad.buttonLabel} maxLength={30} disabled={busy} onChange={set("buttonLabel")}
              placeholder="Subscribe / Follow / Join" />
          </label>
          <label>Link da maɓallin zai buɗe
            <input value={ad.targetUrl} disabled={busy} onChange={set("targetUrl")}
              placeholder="https://youtube.com/@... / facebook / instagram / tiktok / wa.me / website" />
          </label>
        </>
      )}
      <label>{isVideo ? "Sakan kafin \"Ci gaba\" (3-120)" : "Sakan bayan danna maɓalli (2-120)"}
        <input type="number" min={isVideo ? 3 : 2} max={120} value={ad.minSeconds} disabled={busy} onChange={set("minSeconds")} />
      </label>
      <label>Nauyi / priority (1-100, babba = ana nuna shi sosai)
        <input type="number" min={1} max={100} value={ad.weight} disabled={busy} onChange={set("weight")} />
      </label>
      <label className="admin-category-check">
        <input type="checkbox" checked={ad.enabled} disabled={busy} onChange={set("enabled")} /> Mai aiki (enabled)
      </label>
      <div className="admin-category-actions">
        <button type="submit" disabled={busy}><Icon name="check" /> {submitLabel}</button>
        {onCancel && <button type="button" disabled={busy} onClick={onCancel}>Fasa</button>}
      </div>
    </form>
  );
}

function AdRow({ ad, busy, onSave, onDelete, onToggle }) {
  const [editing, setEditing] = useState(false);
  return (
    <article className="admin-category-row">
      <div className="admin-category-head">
        <span className="admin-category-icon"><Icon name={ad.type === "VIDEO" ? "video" : "sparkles"} /></span>
        <strong>{ad.title || (ad.type === "VIDEO" ? "Video ad" : "Action ad")}</strong>
        <small>{ad.type} · {ad.enabled ? "ON" : "OFF"}</small>
      </div>
      <small style={{ color: "#bbb", wordBreak: "break-all" }}>
        {ad.type === "VIDEO" ? ad.videoUrl : `${ad.buttonLabel} → ${ad.targetUrl}`}
      </small>
      <small style={{ color: "#9be7b5" }}>
        An nuna: {ad.impressions} · Danna: {ad.clicks} · Sakan: {ad.minSeconds} · Nauyi: {ad.weight}
      </small>
      {editing ? (
        <AdForm
          initial={ad}
          busy={busy}
          submitLabel="Adana"
          onCancel={() => setEditing(false)}
          onSubmit={async (body) => {
            if (await onSave(ad, body)) setEditing(false);
          }}
        />
      ) : (
        <div className="admin-category-actions">
          <button type="button" disabled={busy} onClick={() => onToggle(ad)}>
            <Icon name={ad.enabled ? "eyeOff" : "eye"} /> {ad.enabled ? "Kashe" : "Kunna"}
          </button>
          <button type="button" disabled={busy} onClick={() => setEditing(true)}><Icon name="pencil" /> Gyara</button>
          <button type="button" className="danger" disabled={busy} onClick={() => onDelete(ad)}><Icon name="trash" /> Goge</button>
        </div>
      )}
    </article>
  );
}

export default function AdminAds({ apiUrl, token, onBack }) {
  const [ads, setAds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await call(apiUrl, token, "/api/admin/house-ads");
      setAds(data.ads);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(action, message) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      await load();
      setNotice(message);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const create = async (body) => {
    if (await run(() => call(apiUrl, token, "/api/admin/house-ads", "POST", body), "An ƙara talla.")) setAdding(false);
  };
  const save = (ad, body) => run(() => call(apiUrl, token, `/api/admin/house-ads/${ad.id}`, "PUT", body), "An adana talla.");
  const toggle = (ad) =>
    run(() => call(apiUrl, token, `/api/admin/house-ads/${ad.id}`, "PUT", { enabled: !ad.enabled }),
      ad.enabled ? "An kashe talla." : "An kunna talla.");
  const remove = (ad) => {
    if (!window.confirm(`Ka tabbata za a goge "${ad.title || ad.type}"?`)) return;
    run(() => call(apiUrl, token, `/api/admin/house-ads/${ad.id}`, "DELETE"), "An goge talla.");
  };

  return (
    <main className="transactions-page admin-categories">
      <button type="button" onClick={onBack}><Icon name="arrowLeft" /> Komawa profile</button>
      <h1><Icon name="monitorPlay" /> Talla / Ads</h1>

      <AdSettings apiUrl={apiUrl} token={token} />

      <h2 style={{ marginTop: 24, color: "var(--gold, #d4af37)" }}>My Ads (tallanku na kanku)</h2>
      <p className="admin-category-help">
        VIDEO: link na Bunny Stream, YouTube ko .mp4 — mai kallo zai jira sakan kafin "Ci gaba da kallo".
        ACTION: maɓalli (Subscribe / Follow) da ke buɗe link a waje; "Ci gaba" yana bayyana bayan ya danna.
        Ana zaɓar ɗaya daga cikin masu aiki ba tare da tsari ba (nauyi babba = ana nuna shi sosai).
      </p>

      {adding ? (
        <div className="admin-category-row admin-category-add">
          <AdForm busy={busy} submitLabel="Ƙara talla" onSubmit={create} onCancel={() => setAdding(false)} />
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => setAdding(true)}><Icon name="plus" /> Sabon talla</button>
      )}

      {error && <p role="alert">{error}</p>}
      {notice && <p role="status" className="admin-category-notice">{notice}</p>}
      {loading && !ads.length && <p role="status">Ana loda tallace-tallace…</p>}
      {!loading && !ads.length && !error && <p className="admin-category-help">Babu talla tukuna.</p>}

      <div className="admin-category-list">
        {ads.map((ad) => (
          <AdRow
            key={`${ad.id}-${ad.updatedAt}`}
            ad={ad}
            busy={busy}
            onSave={save}
            onDelete={remove}
            onToggle={toggle}
          />
        ))}
      </div>
    </main>
  );
}
