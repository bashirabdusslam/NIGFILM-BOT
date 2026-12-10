import {useCallback,useEffect,useRef,useState} from "react";
import "./FilmComments.css";

const MAX = 500;
const colors = ["#7b5cd6","#2f9e6b","#d4af37","#d0566c","#3b8fd6","#c9783a"];

const T = {
  HAUSA:{
    button:"Comments",count:n=>`${n} ra'ayoyi`,title:"Comments",
    write:"Rubuta ra'ayinka game da wannan film...",writeReply:"Rubuta amsarka...",
    replyingTo:"Kana amsa wa",reply:"Reply",del:"Goge",confirmDel:"A goge wannan comment?",
    login:"Shiga (login) domin rubutawa ko amsawa",empty:"Babu comment tukuna. Kai ne na farko!",
    more:"Duba ƙari",loading:"Ana lodawa…",showReplies:n=>`Duba amsoshi ${n}`,hideReplies:"Ɓoye amsoshi",
    you:"Kai",close:"Rufe",send:"Tura",
    now:"yanzu",min:m=>`minti ${m}`,hour:h=>`awa ${h}`,yesterday:"jiya",days:d=>`kwana ${d}`,
  },
  ENGLISH:{
    button:"Comments",count:n=>`${n} ${n === 1 ? "comment" : "comments"}`,title:"Comments",
    write:"Share what you think about this movie...",writeReply:"Write your reply...",
    replyingTo:"Replying to",reply:"Reply",del:"Delete",confirmDel:"Delete this comment?",
    login:"Log in to comment or reply",empty:"No comments yet. Be the first!",
    more:"Show more",loading:"Loading…",showReplies:n=>`View ${n} ${n === 1 ? "reply" : "replies"}`,hideReplies:"Hide replies",
    you:"You",close:"Close",send:"Post",
    now:"just now",min:m=>`${m} min`,hour:h=>`${h} h`,yesterday:"yesterday",days:d=>`${d} days`,
  },
};

function timeAgo(value,t) {
  const seconds = Math.max(0,(Date.now() - new Date(value).getTime()) / 1000);
  const m = Math.floor(seconds / 60), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (m < 1) return t.now;
  if (h < 1) return t.min(m);
  if (d < 1) return t.hour(h);
  if (d === 1) return t.yesterday;
  if (d < 30) return t.days(d);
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
  if (!response.ok || !data.success) throw new Error(data.message || "Network error.");
  return data;
}

function ChatIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 12a8 8 0 0 1-8 8H7l-4 3v-6.5A8 8 0 1 1 21 12Z" />
  </svg>;
}

function Comment({c,t,small,onReply,onDelete}) {
  const name = c.mine ? `${t.you} (${c.authorName})` : c.authorName;
  const letter = (c.authorName || "?").trim().charAt(0).toUpperCase() || "?";
  return <article className={`nf-comment${small ? " nf-comment-reply" : ""}`}>
    <div className="nf-comment-avatar" style={{background:colors[c.id % colors.length]}}>{letter}</div>
    <div className="nf-comment-main">
      <div className="nf-comment-top"><strong>{name}</strong><small>{timeAgo(c.createdAt,t)}</small></div>
      <p>{c.replyToName && <b className="nf-comment-tag">@{c.replyToName} </b>}{c.body}</p>
      <div className="nf-comment-actions">
        <button type="button" onClick={() => onReply(c)}>{t.reply}</button>
        {c.canDelete && <button type="button" className="nf-comment-del" onClick={() => onDelete(c)}>{t.del}</button>}
      </div>
    </div>
  </article>;
}

export default function FilmComments({apiUrl,filmId,token,loggedIn,language,onLogin}) {
  const t = T[language === "HAUSA" ? "HAUSA" : "ENGLISH"];
  const base = `${String(apiUrl).replace(/\/$/,"")}/api/films/${filmId}/comments`;
  const [open,setOpen] = useState(false);
  const [items,setItems] = useState([]);
  const [total,setTotal] = useState(0);
  const [hasMore,setHasMore] = useState(false);
  const [loading,setLoading] = useState(false);
  const [text,setText] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [replyTo,setReplyTo] = useState(null);
  const [expanded,setExpanded] = useState({});
  const current = useRef(filmId);
  const input = useRef(null);

  const load = useCallback(before => call(before ? `${base}?before=${before}` : base,{token:loggedIn ? token : ""}),[base,token,loggedIn]);

  useEffect(() => {
    let active = true;
    current.current = filmId;
    setItems([]);setTotal(0);setHasMore(false);setError("");setReplyTo(null);setExpanded({});setOpen(false);
    setLoading(true);
    load().then(data => {
      if (!active) return;
      setItems(data.comments);setTotal(data.total);setHasMore(data.hasMore);
    }).catch(e => {if (active) setError(e.message);})
      .finally(() => {if (active) setLoading(false);});
    return () => {active = false;};
  },[filmId,load]);

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = e => {if (e.key === "Escape") setOpen(false);};
    window.addEventListener("keydown",onKey);
    const close = () => setOpen(false);
    window.__nfCloseSheet = close;
    return () => {
      document.body.style.overflow = previous;window.removeEventListener("keydown",onKey);
      if (window.__nfCloseSheet === close) window.__nfCloseSheet = null;
    };
  },[open]);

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

  function startReply(c) {
    if (!loggedIn) {onLogin?.();return;}
    setReplyTo(c);
    setTimeout(() => input.current?.focus(),50);
  }

  async function send(event) {
    event.preventDefault();
    const body = text.trim();
    if (busy || body.length < 2) return;
    setBusy(true);setError("");
    try {
      const data = await call(base,{token,method:"POST",body:{body,...(replyTo ? {replyTo:replyTo.id} : {})}});
      const c = data.comment;
      if (c.parentId) {
        setItems(prev => prev.map(p => p.id === c.parentId ? {...p,replies:[...(p.replies || []),c]} : p));
        setExpanded(prev => ({...prev,[c.parentId]:true}));
      } else {
        setItems(prev => [c,...prev]);
      }
      setTotal(n => n + 1);
      setText("");setReplyTo(null);
    } catch (e) {setError(e.message);}
    finally {setBusy(false);}
  }

  async function remove(c) {
    if (!confirm(t.confirmDel)) return;
    try {
      await call(`${base}/${c.id}`,{token,method:"DELETE"});
      let removed = 1;
      setItems(prev => {
        const top = prev.find(p => p.id === c.id);
        if (top) {removed += (top.replies || []).length;return prev.filter(p => p.id !== c.id);}
        return prev.map(p => ({...p,replies:(p.replies || []).filter(r => r.id !== c.id)}));
      });
      setTotal(n => Math.max(0,n - removed));
      if (replyTo?.id === c.id) setReplyTo(null);
    } catch (e) {setError(e.message);}
  }

  return <>
    <button type="button" className="nf-comments-button" onClick={() => setOpen(true)}>
      <ChatIcon />
      <strong>{t.button}</strong>
      <span>· {t.count(total)}</span>
      <i aria-hidden="true">›</i>
    </button>

    {open && <div className="nf-comments-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <section className="nf-comments-sheet" role="dialog" aria-modal="true" aria-label={t.title} onClick={e => e.stopPropagation()}>
        <div className="nf-comments-grip" />
        <header className="nf-comments-head">
          <h3>{t.title}</h3><span>{total}</span>
          <button type="button" aria-label={t.close} onClick={() => setOpen(false)}>✕</button>
        </header>

        <div className="nf-comments-body">
          {error && <p className="nf-comment-error" role="alert">{error}</p>}
          {!loading && !items.length && !error && <p className="nf-comment-empty">{t.empty}</p>}
          {items.map(c => {
            const replies = c.replies || [];
            const show = expanded[c.id] || replies.length <= 2;
            const visible = show ? replies : replies.slice(0,1);
            return <div key={c.id} className="nf-comment-thread">
              <Comment c={c} t={t} onReply={startReply} onDelete={remove} />
              {!!replies.length && <div className="nf-comment-replies">
                {visible.map(r => <Comment key={r.id} c={r} t={t} small onReply={startReply} onDelete={remove} />)}
                {replies.length > 2 && <button type="button" className="nf-comment-toggle"
                  onClick={() => setExpanded(prev => ({...prev,[c.id]:!prev[c.id]}))}>
                  — {expanded[c.id] ? t.hideReplies : t.showReplies(replies.length - 1)}
                </button>}
              </div>}
            </div>;
          })}
          {hasMore && <button type="button" className="nf-comment-more" disabled={loading} onClick={more}>
            {loading ? t.loading : t.more}
          </button>}
          {loading && !items.length && <p className="nf-comment-empty">{t.loading}</p>}
        </div>

        <footer className="nf-comments-foot">
          {loggedIn
            ? <form onSubmit={send}>
                {replyTo && <div className="nf-comment-replying">
                  <span>{t.replyingTo} <b>{replyTo.authorName}</b></span>
                  <button type="button" aria-label={t.close} onClick={() => setReplyTo(null)}>✕</button>
                </div>}
                <div className="nf-comment-input">
                  <textarea ref={input} value={text} maxLength={MAX} rows={1} disabled={busy}
                    placeholder={replyTo ? t.writeReply : t.write}
                    onChange={e => setText(e.target.value)} />
                  <button type="submit" aria-label={t.send} disabled={busy || text.trim().length < 2}>➤</button>
                </div>
              </form>
            : <button type="button" className="nf-comment-login" onClick={() => {setOpen(false);onLogin?.();}}>{t.login}</button>}
        </footer>
      </section>
    </div>}
  </>;
}
