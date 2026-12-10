import {useCallback,useEffect,useRef,useState} from "react";
import "./FilmComments.css";

const MAX = 500;
const colors = ["#7b5cd6","#2f9e6b","#d4a84b","#d0566c","#3b8fd6","#c9783a"];

function timeAgo(value,ha) {
  const seconds = Math.max(0,(Date.now() - new Date(value).getTime()) / 1000);
  const m = Math.floor(seconds / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (m < 1) return ha ? "yanzu" : "just now";
  if (h < 1) return ha ? `minti ${m} da suka wuce` : `${m} min ago`;
  if (d < 1) return ha ? `awa ${h} da suka wuce` : `${h} h ago`;
  if (d === 1) return ha ? "jiya" : "yesterday";
  if (d < 30) return ha ? `kwana ${d} da suka wuce` : `${d} days ago`;
  return new Date(value).toLocaleDateString();
}

async function call(url,{token,method="GET",body}={}) {
  const response = await fetch(url,{
    method,cache:"no-store",
    headers:{...(token ? {Authorization:`Bearer ${token}`} : {}),...(body ? {"Content-Type":"application/json"} : {})},
    ...(body ? {body:JSON.stringify(body)} : {}),
    signal:AbortSignal.timeout(15000),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.success) throw new Error(data.message || "An kasa haɗuwa da server.");
  return data;
}

export default function FilmComments({apiUrl,filmId,token,loggedIn,language,onLogin}) {
  const ha = language === "HAUSA";
  const base = `${String(apiUrl).replace(/\/$/,"")}/api/films/${filmId}/comments`;
  const [items,setItems] = useState([]);
  const [total,setTotal] = useState(0);
  const [hasMore,setHasMore] = useState(false);
  const [loading,setLoading] = useState(true);
  const [text,setText] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const current = useRef(filmId);

  const load = useCallback(async (before) => {
    const data = await call(before ? `${base}?before=${before}` : base,{token:loggedIn ? token : ""});
    return data;
  },[base,token,loggedIn]);

  useEffect(() => {
    let active = true;
    current.current = filmId;
    setItems([]);setTotal(0);setHasMore(false);setLoading(true);setError("");
    load().then(data => {
      if (!active) return;
      setItems(data.comments);setTotal(data.total);setHasMore(data.hasMore);
    }).catch(e => {if (active) setError(e.message);})
      .finally(() => {if (active) setLoading(false);});
    return () => {active = false;};
  },[filmId,load]);

  async function more() {
    const last = items[items.length - 1];
    if (!last || loading) return;
    setLoading(true);
    try {
      const data = await load(last.id);
      if (current.current !== filmId) return;
      setItems(prev => [...prev,...data.comments.filter(c => !prev.some(p => p.id === c.id))]);
      setHasMore(data.hasMore);setTotal(data.total);
    } catch (e) {setError(e.message);}
    finally {setLoading(false);}
  }

  async function send(event) {
    event.preventDefault();
    const body = text.trim();
    if (busy || body.length < 2) return;
    setBusy(true);setError("");
    try {
      const data = await call(base,{token,method:"POST",body:{body}});
      setItems(prev => [data.comment,...prev]);
      setTotal(n => n + 1);
      setText("");
    } catch (e) {setError(e.message);}
    finally {setBusy(false);}
  }

  async function remove(id) {
    if (!confirm(ha ? "A goge wannan comment?" : "Delete this comment?")) return;
    try {
      await call(`${base}/${id}`,{token,method:"DELETE"});
      setItems(prev => prev.filter(c => c.id !== id));
      setTotal(n => Math.max(0,n - 1));
    } catch (e) {setError(e.message);}
  }

  return <section className="nf-comments">
    <div className="nf-comments-head">
      <h3>{ha ? "Ra'ayoyin masu kallo" : "Viewers' comments"}</h3>
      <span>{total}</span>
    </div>

    {loggedIn
      ? <form className="nf-comment-form" onSubmit={send}>
          <textarea value={text} maxLength={MAX} rows={3} disabled={busy}
            placeholder={ha ? "Rubuta ra'ayinka game da wannan film..." : "Share what you think about this movie..."}
            onChange={e => setText(e.target.value)} />
          <div className="nf-comment-form-row">
            <small>{text.length}/{MAX}</small>
            <button type="submit" disabled={busy || text.trim().length < 2}>
              {busy ? (ha ? "Ana turawa…" : "Posting…") : (ha ? "Tura" : "Post")}
            </button>
          </div>
        </form>
      : <button type="button" className="nf-comment-login" onClick={onLogin}>
          {ha ? "Shiga (login) domin rubuta ra'ayinka" : "Log in to write a comment"}
        </button>}

    {error && <p className="nf-comment-error" role="alert">{error}</p>}

    {!loading && !items.length && !error && <p className="nf-comment-empty">
      {ha ? "Babu comment tukuna. Kai ne na farko!" : "No comments yet. Be the first!"}
    </p>}

    <div className="nf-comment-list">
      {items.map(c => {
        const name = c.mine ? (ha ? `Kai (${c.authorName})` : `You (${c.authorName})`) : c.authorName;
        const letter = (c.authorName || "?").trim().charAt(0).toUpperCase() || "?";
        return <article key={c.id} className="nf-comment">
          <div className="nf-comment-avatar" style={{background:colors[c.id % colors.length]}}>{letter}</div>
          <div className="nf-comment-main">
            <div className="nf-comment-top">
              <div><strong>{name}</strong><small>{timeAgo(c.createdAt,ha)}</small></div>
              {c.canDelete && <button type="button" onClick={() => remove(c.id)}>{ha ? "Goge" : "Delete"}</button>}
            </div>
            <p>{c.body}</p>
          </div>
        </article>;
      })}
    </div>

    {hasMore && <button type="button" className="nf-comment-more" disabled={loading} onClick={more}>
      {loading ? (ha ? "Ana lodawa…" : "Loading…") : (ha ? "Duba ƙari" : "Show more")}
    </button>}
  </section>;
}
