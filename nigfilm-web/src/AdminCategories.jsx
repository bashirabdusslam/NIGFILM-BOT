import { useCallback, useEffect, useState } from "react";
import "./AdminTransactions.css";
import "./AdminCategories.css";
import { Icon } from "./Icons";
import { categoryIconName } from "./categories";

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
          ? "Server bai da categories tukuna (sai an tura sabon backend)."
          : `An kasa haɗuwa da server (${response.status}).`)
    );
  }
  return data;
}

function CategoryRow({ category, index, total, busy, onSave, onDelete, onMove }) {
  const [name, setName] = useState(category.name);
  const [keywords, setKeywords] = useState(category.keywords || "");
  const [renameFilms, setRenameFilms] = useState(true);
  const changed = name.trim() !== category.name || keywords !== (category.keywords || "");
  const renamed = name.trim() !== category.name;

  return (
    <article className="admin-category-row">
      <div className="admin-category-head">
        <span className="admin-category-icon"><Icon name={categoryIconName(category.name)} /></span>
        <strong>{category.name}</strong>
        <small>{category.filmCount ?? 0} films</small>
        <div className="admin-category-move">
          <button type="button" aria-label="Move up" disabled={busy || index === 0} onClick={() => onMove(index, -1)}>
            <Icon name="arrowUp" />
          </button>
          <button type="button" aria-label="Move down" disabled={busy || index === total - 1} onClick={() => onMove(index, 1)}>
            <Icon name="arrowDown" />
          </button>
        </div>
      </div>
      <div className="transactions-filters">
        <label>Suna
          <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>Kalmomin nema (keywords, raba da comma)
          <input value={keywords} maxLength={200} placeholder="misali: india,indian" onChange={(e) => setKeywords(e.target.value)} />
        </label>
      </div>
      {renamed && (
        <label className="admin-category-check">
          <input type="checkbox" checked={renameFilms} onChange={(e) => setRenameFilms(e.target.checked)} />
          Canza category na films masu sunan "{category.name}" zuwa sabon suna
        </label>
      )}
      <div className="admin-category-actions">
        <button type="button" disabled={busy || !changed || !name.trim()}
          onClick={() => onSave(category, { name: name.trim(), keywords, renameFilms: renamed && renameFilms })}>
          <Icon name="check" /> Adana
        </button>
        <button type="button" className="danger" disabled={busy} onClick={() => onDelete(category)}>
          <Icon name="trash" /> Goge
        </button>
      </div>
    </article>
  );
}

export default function AdminCategories({ apiUrl, token, onBack, onChange }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [newName, setNewName] = useState("");
  const [newKeywords, setNewKeywords] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await call(apiUrl, token, "/api/admin/categories");
      setRows(data.categories);
      onChange?.(data.categories);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token, onChange]);

  useEffect(() => {
    load();
  }, [load]);

  async function run(action, message) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await action();
      await load();
      setNotice(typeof message === "function" ? message(result) : message);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function add(event) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) return;
    run(async () => {
      await call(apiUrl, token, "/api/admin/categories", "POST", { name, keywords: newKeywords });
      setNewName("");
      setNewKeywords("");
    }, `An ƙara category "${name}".`);
  }

  function save(category, body) {
    run(
      () => call(apiUrl, token, `/api/admin/categories/${category.id}`, "PUT", body),
      (result) => `An adana "${body.name}".${result?.movedFilms ? ` An canza films ${result.movedFilms}.` : ""}`
    );
  }

  function remove(category) {
    const ok = window.confirm(
      `Ka tabbata za a goge category "${category.name}"? Films ba za su goge ba — za su ci gaba da bayyana a "All" da search.`
    );
    if (!ok) return;
    run(() => call(apiUrl, token, `/api/admin/categories/${category.id}`, "DELETE"), `An goge "${category.name}".`);
  }

  function move(index, step) {
    const next = [...rows];
    const target = index + step;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    run(() => call(apiUrl, token, "/api/admin/categories/order", "PUT", { ids: next.map((row) => row.id) }), "An canza tsari.");
  }

  return (
    <main className="transactions-page admin-categories">
      <button type="button" onClick={onBack}><Icon name="arrowLeft" /> Komawa profile</button>
      <h1><Icon name="tag" /> Categories</h1>
      <p className="admin-category-help">
        Waɗannan su ne categories da kowa ke gani a shafin farko. Film yana shiga category idan category ɗin
        film ɗin ya yi daidai da sunan, ko ya ƙunshi ɗaya daga cikin keywords.
      </p>

      <form className="admin-category-add transactions-filters" onSubmit={add}>
        <label>Sabon category
          <input value={newName} maxLength={40} placeholder="misali: Kannywood" onChange={(e) => setNewName(e.target.value)} />
        </label>
        <label>Keywords (optional)
          <input value={newKeywords} maxLength={200} placeholder="misali: kannywood" onChange={(e) => setNewKeywords(e.target.value)} />
        </label>
        <button type="submit" disabled={busy || !newName.trim()}><Icon name="plus" /> Ƙara</button>
      </form>

      {error && <p role="alert">{error}</p>}
      {notice && <p role="status" className="admin-category-notice">{notice}</p>}
      {loading && !rows.length && <p role="status">Ana loda categories…</p>}

      <div className="admin-category-list">
        {rows.map((category, index) => (
          <CategoryRow
            key={`${category.id}-${category.name}-${category.keywords}`}
            category={category}
            index={index}
            total={rows.length}
            busy={busy}
            onSave={save}
            onDelete={remove}
            onMove={move}
          />
        ))}
      </div>
    </main>
  );
}
