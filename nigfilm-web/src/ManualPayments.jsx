import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft,Ban,ChevronLeft,ChevronRight,CircleAlert,CircleCheck,Clock,Copy,Check,Inbox,Landmark,RefreshCw,Search,ShieldCheck,UserCheck,X,Zap} from 'lucide-react';
import './ManualPayments.css';
import {Icon} from './Icons';

const newKey=()=>globalThis.crypto.randomUUID ? globalThis.crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const n=globalThis.crypto.getRandomValues(new Uint8Array(1))[0]&15;return(c==='x'?n:(n&3)|8).toString(16)});
const money=n=>`NGN ${Number(n||0).toLocaleString('en-NG')}`;
const statusLabel={PENDING_PAYMENT:'Ana jiran transfer',SUBMITTED:'Ana jiran admin',APPROVED:'An buɗe access',REJECTED:'An ƙi buƙatar'};
const EXPIRED_NOTE='Account ya kare, sake danna saya';
const isOpen=s=>s==='PENDING_PAYMENT'||s==='SUBMITTED';
const ic={size:18,strokeWidth:2,'aria-hidden':true};

async function call(apiUrl,token,path,body,method='POST'){
  const response=await fetch(`${apiUrl}${path}`,{method:body===undefined?'GET':method,
    headers:{Authorization:`Bearer ${token}`,...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),cache:'no-store'});
  const data=await response.json().catch(()=>null);
  if(!response.ok || !data?.success)throw Error(data?.message||`An kasa haɗuwa da server (${response.status}).`);
  return data;
}
// Settings are read once a minute per session so the button can say whether transfers open automatically.
const settingsCache=new Map();
function loadSettings(apiUrl,token){
  const key=`${apiUrl}|${token}`,hit=settingsCache.get(key);
  if(hit&&Date.now()-hit.at<60000)return hit.promise;
  const promise=call(apiUrl,token,'/api/manual-payment/settings').then(d=>d.settings).catch(e=>{settingsCache.delete(key);throw e});
  settingsCache.set(key,{at:Date.now(),promise});return promise;
}

function Notice({error,message}){return <>{error&&<p role="alert" className="mp-alert mp-alert-error"><CircleAlert {...ic}/>{error}</p>}{message&&<p role="status" className="mp-alert mp-alert-ok"><CircleCheck {...ic}/>{message}</p>}</>}
function StatusChip({status}){return <span className={`mp-chip mp-chip-${String(status||'').toLowerCase()}`}>{statusLabel[status]||status}</span>}

function Modal({title,onClose,children}){
  const closeRef=useRef(null),closeFn=useRef(onClose);closeFn.current=onClose;
  useEffect(()=>{const previous=document.activeElement;closeRef.current?.focus();const key=e=>{if(e.key==='Escape')closeFn.current()};
    document.addEventListener('keydown',key);const overflow=document.body.style.overflow;document.body.style.overflow='hidden';
    return()=>{document.removeEventListener('keydown',key);document.body.style.overflow=overflow;previous?.focus?.()}},[]);
  return createPortal(<div className="mp-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}>
    <section className="manual-ui mp-sheet" role="dialog" aria-modal="true" aria-label={title}>
      <header className="mp-sheet-head"><span className="mp-brand">NIGFILM</span>
        <span className="mp-secure"><ShieldCheck size={14} aria-hidden="true"/>Amintacce</span>
        <button ref={closeRef} type="button" className="mp-icon-btn" onClick={onClose} aria-label="Rufe"><X {...ic}/></button></header>
      {children}</section></div>,document.body);
}

function CopyButton({value}){
  const [copied,setCopied]=useState(false),timer=useRef(null);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  async function copy(){
    try{await navigator.clipboard.writeText(String(value))}
    catch{const t=document.createElement('textarea');t.value=String(value);t.setAttribute('readonly','');t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();try{document.execCommand('copy')}finally{t.remove()}}
    setCopied(true);clearTimeout(timer.current);timer.current=setTimeout(()=>setCopied(false),2500);
  }
  return <button type="button" className={`mp-copy${copied?' is-ok':''}`} onClick={copy} aria-live="polite">
    {copied?<Check {...ic}/>:<Copy {...ic}/>}<span>{copied?'An kwafa':'Kwafi account number'}</span></button>;
}

function Countdown({expiresAt}){
  const end=Date.parse(expiresAt||'');
  const [now,setNow]=useState(Date.now()),start=useRef(Date.now());
  useEffect(()=>{if(!end)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t)},[end]);
  if(!end)return null;
  const left=Math.max(0,end-now),total=Math.max(end-start.current,1);
  const m=Math.floor(left/60000),s=Math.floor(left%60000/1000);
  return <div className="mp-timer"><div className="mp-timer-row"><span><Clock size={15} aria-hidden="true"/>Account zai ƙare cikin</span>
    <b>{String(m).padStart(2,'0')}:{String(s).padStart(2,'0')}</b></div>
    <div className="mp-bar"><i style={{width:`${Math.min(100,left/total*100)}%`}}/></div></div>;
}

// The full transfer screen for one request: amount hero, bank card, live status and steps.
function PaymentView({request,apiUrl,token,onUpdate,onAccess,onRestart}){
  const [payerName,setPayerName]=useState(request.payerName||'');
  const [transferReference,setTransferReference]=useState(request.transferReference||'');
  const [userNote,setUserNote]=useState(request.userNote||'');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const inFlight=useRef(false),callbacks=useRef({onUpdate,onAccess});callbacks.current={onUpdate,onAccess};
  const auto=Boolean(request.auto),what=request.kind==='PREMIUM'?'Premium':'fim';
  useEffect(()=>{
    if(!isOpen(request.status))return;
    let cancelled=false,timer;const every=auto?5000:10000;
    async function refresh(){
      try{const d=await call(apiUrl,token,'/api/manual-payment/requests');const next=d.requests.find(r=>r.id===request.id);
        if(!cancelled&&next){callbacks.current.onUpdate?.(next);if(next.status==='APPROVED')callbacks.current.onAccess?.();
          if(!isOpen(next.status))return;}}
      catch{/* Keep the last confirmed state; a failed poll never grants access. */}
      if(!cancelled)timer=setTimeout(refresh,every);
    }
    timer=setTimeout(refresh,every);return()=>{cancelled=true;clearTimeout(timer)};
  },[apiUrl,token,request.id,request.status,auto]);
  async function submit(e){e.preventDefault();if(inFlight.current)return;inFlight.current=true;setBusy(true);setError('');
    try{const d=await call(apiUrl,token,`/api/manual-payment/requests/${request.id}/submit`,{payerName,transferReference,userNote});onUpdate?.(d.request)}
    catch(e){setError(e.message)}finally{setBusy(false);inFlight.current=false}}

  if(request.source==='ADMIN')return <div className="mp-state mp-state-ok"><CircleCheck size={52} aria-hidden="true"/><p>Admin ne ya ba ka wannan access kai tsaye.</p><small>{request.title}</small></div>;
  if(request.status==='APPROVED')return <div className="mp-state mp-state-ok"><CircleCheck size={52} aria-hidden="true"/>
    <p>An tabbatar da biyan kuɗi. An buɗe maka {what}.</p><small>{request.kind==='PREMIUM'?'Duba Premium a profile.':'Duba My Movies.'}</small></div>;
  if(request.status==='REJECTED'){
    const expired=request.reviewNote===EXPIRED_NOTE;
    return <div className="mp-state mp-state-bad"><CircleAlert size={52} aria-hidden="true"/>
      <p>{expired?'Wannan account ya ƙare.':'An ƙi wannan buƙata.'}</p>
      <small>{expired?'Idan ba ka tura kuɗi ba, sami sabon account. Idan ka riga ka tura, tuntuɓi customer care da reference ɗin da ke ƙasa.':request.reviewNote}</small>
      {onRestart&&<button type="button" className="mp-primary" onClick={onRestart}><RefreshCw {...ic}/>Sami sabon account</button>}
      <p className="mp-ref">Reference: {request.reference}</p></div>;
  }
  const pending=request.status==='PENDING_PAYMENT';
  return <div className="mp-pay">
    <div className="mp-hero"><small>Kuɗin da za ka tura</small><div className="mp-amount">{money(request.amount)}</div><span className="mp-hero-title">{request.title}</span></div>
    {pending?<>
      <div className="mp-card">
        <div className="mp-bank"><span className="mp-bank-ic"><Landmark size={22} aria-hidden="true"/></span><div><b>{request.bankName}</b><span>Bankin da za ka tura wa</span></div></div>
        <div className="mp-label">Account number</div>
        <div className="mp-number">{request.accountNumber}</div>
        <CopyButton value={request.accountNumber}/>
        <div className="mp-tiles"><div className="mp-tile"><div className="mp-label">Sunan account</div><b>{request.accountName}</b></div>
          <div className="mp-tile"><div className="mp-label">Adadi</div><b>{money(request.amount)}</b></div></div>
        {auto&&<Countdown expiresAt={request.expiresAt}/>}
      </div>
      <div className="mp-live"><span className="mp-dot"/><span>{auto?`Ana jiran transfer, ${what} zai buɗe kai tsaye idan kuɗi ya shigo.`:'Ana jiran transfer ɗinka. Bayan ka tura, cika fom ɗin da ke ƙasa.'}</span></div>
      <ol className="mp-steps">
        <li><i>1</i><span>Danna Kwafi don ɗaukar account number.</span></li>
        <li><i>2</i><span>Buɗe app ɗin bankinka ka tura daidai {money(request.amount)}.</span></li>
        <li><i>3</i><span>{auto?`Dawo nan, ${what} ɗinka zai buɗe da kansa. Ba sai ka cika fom ba.`:'Cika sunan mai tura kuɗi da reference, admin zai tabbatar.'}</span></li>
      </ol>
      {!auto&&request.instructions&&<p className="mp-note">{request.instructions}</p>}
      {!auto&&<form className="mp-form" onSubmit={submit}>
        <h3>Na riga na tura kuɗi</h3>
        <label>Sunan mai tura kuɗi<input required minLength={2} maxLength={150} value={payerName} onChange={e=>setPayerName(e.target.value)} autoComplete="name"/></label>
        <label>Transfer reference ko transaction ID<input required minLength={3} maxLength={150} value={transferReference} onChange={e=>setTransferReference(e.target.value)}/></label>
        <label>Ƙarin bayani (ba dole ba)<textarea maxLength={1000} value={userNote} onChange={e=>setUserNote(e.target.value)}/></label>
        <button className="mp-primary" disabled={busy} type="submit">{busy?'Ana turawa...':<><UserCheck {...ic}/>Tura wa admin ya tabbatar</>}</button>
      </form>}
      <p className="mp-note">{auto?'Wannan account na wannan saye ne kawai. Kada ka sake biya idan ka riga ka tura kuɗi.':'Ka biya wannan order sau ɗaya kawai.'}</p>
    </>:<>
      <div className="mp-live mp-live-wait"><span className="mp-dot"/><span>{auto?'Ana dubawa. Kuɗin da aka tura yana bukatar admin ya duba.':'Admin zai duba kuɗin da ka tura. Kada ka sake transfer.'}</span></div>
      {request.reviewNote&&<p className="mp-note mp-note-box">{request.reviewNote}</p>}
    </>}
    <Notice error={error}/>
    <p className="mp-ref">Reference: {request.reference}</p>
  </div>;
}

export function ManualPaymentButton({apiUrl,token,kind,filmId,plan,onAccess,variant}){
  const [open,setOpen]=useState(false),[request,setRequest]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [auto,setAuto]=useState(false);
  const requestKey=useRef(null),lock=useRef(false),granted=useRef(false);
  useEffect(()=>{requestKey.current=null;granted.current=false;setRequest(null);setOpen(false)},[kind,filmId,plan,token]);
  useEffect(()=>{let stop=false;if(token)loadSettings(apiUrl,token).then(s=>{if(!stop)setAuto(Boolean(s?.enabled&&s?.auto))}).catch(()=>{});return()=>{stop=true}},[apiUrl,token]);
  async function begin(fresh=false){if(lock.current)return;setOpen(true);if(request&&!fresh)return;lock.current=true;setBusy(true);setError('');
    if(fresh){requestKey.current=null;setRequest(null)}requestKey.current||=newKey();
    try{if(!token)throw Error('Ka shiga account domin biyan transfer.');const settings=await loadSettings(apiUrl,token);if(!settings.enabled)throw Error('Biyan transfer ba ya aiki yanzu.');
      const d=await call(apiUrl,token,'/api/manual-payment/requests',{kind,filmId,plan,requestKey:requestKey.current});setRequest(d.request);setAuto(Boolean(d.request.auto))}
    catch(e){setError(e.message)}finally{lock.current=false;setBusy(false)}}
  const access=()=>{if(granted.current)return;granted.current=true;onAccess?.()};
  const label=kind==='PREMIUM'?'Biya Premium ta bank transfer':'Saya ta bank transfer';
  const hint=auto?'Account naka na musamman, yana buɗewa kai tsaye':'Biya ta bank transfer, admin zai tabbatar';
  const trigger=variant==='card'
    ? <button type="button" className="watch-option-card transfer-option" onClick={()=>begin()}>
        <span className="watch-option-icon"><Icon name="bank"/></span>
        <span className="watch-option-copy"><strong>{label}</strong><small>{hint}</small></span>
        <span className="watch-option-arrow"><Icon name="chevronRight"/></span>
      </button>
    : <button type="button" className="mp-trigger" onClick={()=>begin()}>
        <span className="mp-trigger-ic">{auto?<Zap size={20} aria-hidden="true"/>:<Landmark size={20} aria-hidden="true"/>}</span>
        <span className="mp-trigger-copy"><strong>{label}</strong><small>{hint}</small></span>
        <ChevronRight size={20} aria-hidden="true" className="mp-trigger-arrow"/>
      </button>;
  return <>{trigger}
    {open&&<Modal title="Biyan transfer" onClose={()=>setOpen(false)}>
      {busy&&<div className="mp-loading"><span className="mp-spinner"/><p>Ana shirya account ɗinka...</p></div>}
      <Notice error={error}/>
      {!request&&!busy&&<button type="button" className="mp-primary" onClick={()=>begin()}><RefreshCw {...ic}/>Sake gwadawa</button>}
      {request&&!busy&&<PaymentView request={request} apiUrl={apiUrl} token={token} onUpdate={setRequest} onAccess={access}
        onRestart={request.status==='REJECTED'?()=>begin(true):undefined}/>}
    </Modal>}</>;
}

export function ManualPaymentHistory({apiUrl,token,onBack,onAccess}){
  const [rows,setRows]=useState([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[openId,setOpenId]=useState(null);
  async function load(){setBusy(true);setError('');try{const d=await call(apiUrl,token,'/api/manual-payment/requests');setRows(d.requests)}catch(e){setError(e.message)}finally{setBusy(false)}}
  useEffect(()=>{load()},[apiUrl,token]);
  const current=rows.find(r=>r.id===openId);
  return <main className="manual-ui mp-page">
    <div className="mp-topbar"><button type="button" className="mp-back" onClick={onBack}><ArrowLeft {...ic}/>Komawa profile</button>
      <button type="button" className="mp-icon-btn" disabled={busy} onClick={load} aria-label="Sake dubawa"><RefreshCw {...ic} className={busy?'mp-spin':''}/></button></div>
    <h1 className="mp-title">Buƙatun transfer da access</h1>
    <Notice error={error}/>
    {!busy&&!rows.length&&<div className="mp-empty"><Inbox size={40} aria-hidden="true"/><p>Babu buƙatar da aka samu.</p></div>}
    <div className="mp-list">{rows.map(r=><article key={r.id} className="mp-item">
      <div className="mp-item-head"><h3>{r.title}</h3><StatusChip status={r.status}/></div>
      <div className="mp-item-meta"><b>{money(r.amount)}</b><span>{new Date(r.createdAt).toLocaleString()}</span>{r.autoApproved&&<span className="mp-chip mp-chip-auto"><Zap size={12} aria-hidden="true"/>Kai tsaye</span>}</div>
      {r.reviewNote&&r.status!=='APPROVED'&&<p className="mp-item-note">{r.reviewNote}</p>}
      {isOpen(r.status)&&r.source==='USER'&&<button type="button" className="mp-secondary" onClick={()=>setOpenId(r.id)}>{r.status==='PENDING_PAYMENT'?'Ci gaba da biya':'Duba bayani'}<ChevronRight {...ic}/></button>}
    </article>)}</div>
    {current&&<Modal title="Biyan transfer" onClose={()=>setOpenId(null)}>
      <PaymentView request={current} apiUrl={apiUrl} token={token} onAccess={onAccess} onUpdate={next=>setRows(list=>list.map(item=>item.id===next.id?next:item))}/></Modal>}
  </main>;
}

const TABS=[['SUBMITTED','Jiran amincewa'],['PENDING_PAYMENT','Jiran transfer'],['APPROVED','An amince'],['REJECTED','An ƙi']];
export function ManualPaymentAdmin({apiUrl,token,films,onBack}){
  const empty={enabled:false,bankName:'',accountName:'',accountNumber:'',instructions:''};
  const [settings,setSettings]=useState(empty),[rows,setRows]=useState([]),[status,setStatus]=useState('SUBMITTED'),[page,setPage]=useState(1),[total,setTotal]=useState(0);
  const [error,setError]=useState(''),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const [query,setQuery]=useState(''),[users,setUsers]=useState([]),[target,setTarget]=useState(null);
  const [kind,setKind]=useState('FILM'),[filmId,setFilmId]=useState(''),[plan,setPlan]=useState('MONTHLY'),[note,setNote]=useState(''),[reviewNotes,setReviewNotes]=useState({});
  const [verifiedRefs,setVerifiedRefs]=useState({});
  const [filmQuery,setFilmQuery]=useState('');
  const actionLock=useRef(false),grantKey=useRef(null);
  useEffect(()=>{grantKey.current=null},[target?.id,kind,filmId,plan]);
  async function requests(p=page,s=status){const d=await call(apiUrl,token,`/api/admin/manual-payment/requests?page=${p}&status=${encodeURIComponent(s)}`);setRows(d.requests);setTotal(d.total)}
  useEffect(()=>{let stop=false;call(apiUrl,token,'/api/admin/manual-payment/settings').then(d=>{if(!stop)setSettings(d.settings||empty)}).catch(e=>{if(!stop)setError(e.message)});return()=>{stop=true}},[apiUrl,token]);
  useEffect(()=>{requests(page,status).catch(e=>setError(e.message))},[apiUrl,token,page,status]);
  async function action(fn){if(actionLock.current)return;actionLock.current=true;setBusy(true);setError('');setMessage('');try{await fn()}catch(e){setError(e.message)}finally{setBusy(false);actionLock.current=false}}
  async function save(e){e.preventDefault();action(async()=>{await call(apiUrl,token,'/api/admin/manual-payment/settings',settings,'PUT');setMessage('An adana account settings.')})}
  async function review(r,decision){
    if(decision==='approve'&&!window.confirm(`Ka tabbatar kuɗin ${money(r.amount)} sun shiga BANK STATEMENT?\n${r.user?.fullName||''} (${r.user?.phone||''})\n${r.title}\n${r.reference}\nReceipt ko "Na biya" kaɗai ba tabbacin kuɗi ba ne.`))return;
    action(async()=>{await call(apiUrl,token,`/api/admin/manual-payment/requests/${r.id}/${decision}`,{note:reviewNotes[r.id]||'',confirmed:decision==='approve',verifiedTransferReference:verifiedRefs[r.id]||''});await requests();setMessage(decision==='approve'?'An buɗe access.':'An ƙi buƙatar.')})
  }
  async function recheck(r){action(async()=>{const d=await call(apiUrl,token,`/api/admin/manual-payment/requests/${r.id}/recheck`,{});await requests();
    setMessage(d.request.status==='APPROVED'?'SilPay ya tabbatar, an buɗe access.':'SilPay bai tabbatar da cikakken kuɗi ba tukuna.')})}
  async function search(e){e.preventDefault();action(async()=>{const d=await call(apiUrl,token,`/api/admin/manual-payment/users?q=${encodeURIComponent(query)}`);setUsers(d.users);setTarget(null)})}
  async function grant(e){e.preventDefault();if(!target)return;const selected=kind==='FILM'?films.find(f=>Number(f.id)===Number(filmId)):null;
    if(!window.confirm(`Buɗe ${kind==='FILM'?selected?.title:plan+' Premium'} ga ${target.fullName}, ${target.phone} (ID ${target.id})?\nWannan grant ne kai tsaye; ba zai nuna kuɗin shiga ba.`))return;
    grantKey.current||=newKey();action(async()=>{await call(apiUrl,token,'/api/admin/manual-payment/grants',{webUserId:target.id,kind,filmId:Number(filmId),plan,note,confirmed:true,requestKey:grantKey.current});setMessage('An ba user access kai tsaye. An adana tarihin grant.');await requests()})}
  const filtered=films.filter(f=>String(f.title).toLowerCase().includes(filmQuery.toLowerCase()));
  const pages=Math.max(1,Math.ceil(total/30));
  return <main className="manual-ui mp-page mp-admin">
    <div className="mp-topbar"><button type="button" className="mp-back" onClick={onBack}><ArrowLeft {...ic}/>Komawa profile</button></div>
    <h1 className="mp-title">Transfer da access</h1>
    <Notice error={error} message={message}/>

    <section className="mp-section">
      <div className="mp-section-head"><h2>Buƙatun biyan kuɗi</h2>
        <button type="button" className="mp-icon-btn" disabled={busy} onClick={()=>action(()=>requests())} aria-label="Sake dubawa"><RefreshCw {...ic} className={busy?'mp-spin':''}/></button></div>
      <div className="mp-tabs" role="tablist" aria-label="Status">{TABS.map(([v,l])=><button key={v} type="button" role="tab" aria-selected={status===v}
        className={status===v?'is-active':''} onClick={()=>{setStatus(v);setPage(1)}}>{l}</button>)}</div>
      {!rows.length&&<div className="mp-empty"><Inbox size={36} aria-hidden="true"/><p>Babu buƙatu a wannan jerin.</p></div>}
      <div className="mp-list">{rows.map(r=><article className="mp-item mp-admin-item" key={r.id}>
        <div className="mp-item-head"><div><h3>{r.user?.fullName||`User ${r.webUserId}`}</h3><span className="mp-sub">{r.user?.phone||'Babu waya'}</span></div>
          <div className="mp-chips">{r.autoApproved&&<span className="mp-chip mp-chip-auto"><Zap size={12} aria-hidden="true"/>SilPay auto</span>}
            {r.auto&&!r.autoApproved&&<span className="mp-chip mp-chip-silpay">SilPay</span>}<StatusChip status={r.status}/></div></div>
        <div className="mp-admin-amount"><b>{money(r.amount)}</b><span>{r.title}</span></div>
        <dl className="mp-facts">
          <div><dt>Account da aka nuna</dt><dd>{r.bankName} {r.accountNumber}<br/>{r.accountName}</dd></div>
          <div><dt>Kwanan wata</dt><dd>{new Date(r.createdAt).toLocaleString()}</dd></div>
          {(r.payerName||r.transferReference)&&<div><dt>Bayanin user</dt><dd>{r.payerName||'-'}<br/>{r.transferReference||'-'}</dd></div>}
          {r.userNote&&<div><dt>Saƙon user</dt><dd>{r.userNote}</dd></div>}
          {r.verifiedTransferReference&&<div><dt>Bank ref</dt><dd>{r.verifiedTransferReference}</dd></div>}
          {r.reviewNote&&<div><dt>Bayani</dt><dd>{r.reviewNote}{r.reviewedBy?` (Admin ID ${r.reviewedBy})`:''}</dd></div>}
        </dl>
        <p className="mp-ref">{r.reference}</p>
        {r.auto&&isOpen(r.status)&&<button type="button" className="mp-secondary" disabled={busy} onClick={()=>recheck(r)}><RefreshCw {...ic}/>Duba SilPay yanzu</button>}
        {r.status==='SUBMITTED'&&<div className="mp-review">
          <label>Bank transaction reference da ka tabbatar<input maxLength={150} value={verifiedRefs[r.id]||''} onChange={e=>setVerifiedRefs({...verifiedRefs,[r.id]:e.target.value})}/></label>
          <label>Bayanin admin ko dalilin ƙin amincewa<textarea maxLength={1000} value={reviewNotes[r.id]||''} onChange={e=>setReviewNotes({...reviewNotes,[r.id]:e.target.value})}/></label>
          <div className="mp-actions"><button type="button" className="mp-approve" disabled={busy} onClick={()=>review(r,'approve')}><CircleCheck {...ic}/>Amince, buɗe access</button>
            <button type="button" className="mp-reject" disabled={busy} onClick={()=>review(r,'reject')}><Ban {...ic}/>Ƙi</button></div>
        </div>}
      </article>)}</div>
      <div className="mp-pager"><button type="button" className="mp-icon-btn" disabled={busy||page<=1} onClick={()=>setPage(p=>p-1)} aria-label="Shafin baya"><ChevronLeft {...ic}/></button>
        <span>Shafi {page} na {pages} ({total})</span>
        <button type="button" className="mp-icon-btn" disabled={busy||page*30>=total} onClick={()=>setPage(p=>p+1)} aria-label="Shafi na gaba"><ChevronRight {...ic}/></button></div>
    </section>

    <section className="mp-section">
      <h2>Account na karɓar transfer</h2>
      <p className="mp-sub">Idan SilPay yana aiki, kowane saye yana samun account nasa kuma yana buɗewa kai tsaye. Ana amfani da wannan account ne kawai idan SilPay ya gaza.</p>
      <form className="mp-form" onSubmit={save}>
        <label className="mp-switch"><input type="checkbox" checked={settings.enabled} onChange={e=>setSettings({...settings,enabled:e.target.checked})}/><span>Kunna biyan transfer</span></label>
        {[['bankName','Sunan banki'],['accountName','Sunan account'],['accountNumber','Account number']].map(([key,label])=><label key={key}>{label}<input required value={settings[key]} maxLength={key==='accountNumber'?10:key==='bankName'?100:150} inputMode={key==='accountNumber'?'numeric':undefined} pattern={key==='accountNumber'?'[0-9]{10}':undefined} onChange={e=>setSettings({...settings,[key]:e.target.value})}/></label>)}
        <label>Umarnin biyan kuɗi<textarea maxLength={1000} value={settings.instructions} onChange={e=>setSettings({...settings,instructions:e.target.value})}/></label>
        <button className="mp-primary" disabled={busy}>Adana account</button></form>
      <p className="mp-sub">Canjin account zai shafi sabbin buƙatu. Tsofaffin buƙatu za su riƙe account ɗin da aka nuna musu.</p>
    </section>

    <section className="mp-section">
      <h2>Ba user access kai tsaye</h2>
      <form className="mp-form mp-search" onSubmit={search}><label>Nemo user da suna, waya ko ID<input required minLength={1} value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <button className="mp-secondary" disabled={busy}><Search {...ic}/>Nemo</button></form>
      <div className="mp-users">{users.map(u=><button key={u.id} type="button" className={`mp-user${target?.id===u.id?' is-active':''}`} disabled={busy} onClick={()=>setTarget(u)}>
        <b>{u.fullName}</b><span>{u.phone} | ID {u.id}</span></button>)}</div>
      {target&&<form className="mp-form" onSubmit={grant}><p className="mp-picked"><UserCheck {...ic}/>{target.fullName}, {target.phone}</p>
        <label>Nau'in access<select value={kind} onChange={e=>setKind(e.target.value)}><option value="FILM">Film ɗaya</option><option value="PREMIUM">Premium</option></select></label>
        {kind==='FILM'?<><label>Nemo film<input value={filmQuery} onChange={e=>{setFilmQuery(e.target.value);setFilmId('')}}/></label><label>Zaɓi film<select required value={filmId} onChange={e=>setFilmId(e.target.value)}><option value="">Zaɓi film</option>{filtered.map(f=><option key={f.id} value={f.id}>{f.title}</option>)}</select></label></>:<label>Premium plan<select value={plan} onChange={e=>setPlan(e.target.value)}><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option><option value="YEARLY">Yearly</option></select></label>}
        <label>Dalilin grant<input required minLength={5} maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/></label>
        <button className="mp-primary" disabled={busy}>Buɗe access ga wannan user</button>
        <p className="mp-sub">Grant kai tsaye yana NGN 0 a tarihin order. Don payment na user, yi amfani da amincewa a jerin buƙatu.</p></form>}
    </section>
  </main>;
}
