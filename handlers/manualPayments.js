import crypto from 'node:crypto';
import { createDynamicAccount, paidSilpayTransactions, silpayAccountClosed, silpaySettings } from './silpay.js';

export const AUTO_NOTE = 'An tabbatar ta SilPay kai tsaye';
export const EXPIRED_NOTE = 'Account ya kare, sake danna saya';
const naira = kobo => (Number(kobo) / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 });
const toKobo = amount => Math.round(Number(amount) * 100);
export const autoInstructions = (amount, kind) =>
  `Wannan account naka ne kawai na wannan saye. Tura daidai NGN ${Number(amount).toLocaleString('en-NG')}, ${kind === 'PREMIUM' ? 'Premium' : 'fim'} zai buɗe kai tsaye idan kuɗi ya shigo. Ba sai ka cika fom ba.`;

export class ManualError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const fail = (message, status) => { throw new ManualError(message, status); };
const positiveId = value => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) fail('ID bai dace ba.');
  return id;
};
const text = (value, max) => String(value ?? '').trim().slice(0, max);
const keyOf = value => {
  if (typeof value !== 'string' || !/^[0-9a-f-]{36}$/i.test(value)) fail('Request key bai dace ba.');
  return value.toLowerCase();
};
export function validateBank(body) {
  if (typeof body.enabled !== 'boolean') fail('Enabled must be true or false.');
  const data = {enabled:body.enabled,bankName:text(body.bankName,100),accountName:text(body.accountName,150),
    accountNumber:text(body.accountNumber,10),instructions:text(body.instructions,1000)};
  // Validate exact original length, so longer account numbers are never silently truncated.
  if (!/^\d{10}$/.test(String(body.accountNumber ?? '').trim()) || !data.bankName || !data.accountName) fail('Saka banki, sunan account da account number mai lambobi 10.');
  return data;
}
// extra: {auto, expiresAt, silpayStatus} for requests that got a SilPay account (older apps ignore them).
export function publicRequest(r, extra = {}) {
  if (!r) return null;
  const fields=['id','reference','webUserId','kind','filmId','plan','title','amount','durationDays','status','source',
    'bankName','accountName','accountNumber','instructions','payerName','verifiedTransferReference','transferReference','userNote','reviewNote',
    'createdBy','reviewedBy','createdAt','submittedAt','reviewedAt'];
  const autoApproved = r.status==='APPROVED' && r.reviewedBy==null && String(r.verifiedTransferReference||'').startsWith('silpay:');
  return {...Object.fromEntries(fields.map(k=>[k,r[k]])), auto:Boolean(extra.auto), autoApproved,
    expiresAt:extra.expiresAt ?? null, ...(extra.silpayStatus?{silpayStatus:extra.silpayStatus}:{})};
}
function sameTarget(r, userId, product) {
  return r.webUserId===userId && r.kind===product.kind && r.filmId===product.filmId && r.plan===product.plan;
}
async function productFor(prisma, plans, body, allowHidden = false) {
  const kind = body.kind;
  if (kind === 'FILM') {
    const filmId=positiveId(body.filmId);
    const film=await prisma.film.findUnique({where:{id:filmId}});
    if (!film || (film.hiddenFromCatalog && !allowHidden)) fail('Ba a samu film ba.',404);
    if (!Number.isSafeInteger(film.price) || film.price<0 || film.price>21474836) fail('Farashin film bai dace ba.');
    return {kind,filmId,plan:null,title:film.title,amount:film.price,durationDays:null};
  }
  if (kind !== 'PREMIUM') fail('ZaÉ“i FILM ko PREMIUM.');
  const plan=text(body.plan,20).toUpperCase();
  if (!Object.hasOwn(plans,plan)) fail('Premium plan bai dace ba.');
  const p=plans[plan];
  if (!Number.isSafeInteger(p.amount) || p.amount<=0 || p.amount>21474836 || !Number.isInteger(p.durationDays) || p.durationDays<=0) fail('Premium config bai dace ba.');
  return {kind,filmId:null,plan,title:`${p.name || plan} Premium`,amount:p.amount,durationDays:p.durationDays};
}
// Every manual grant for a user uses this lock, including approval and direct grants.
async function lockUser(tx, userId) {
  await tx.$queryRaw`SELECT "id" FROM "WebUser" WHERE "id" = ${userId} FOR UPDATE`;
  if (!await tx.webUser.findUnique({where:{id:userId}})) fail('Ba a samu user ba.',404);
}

export async function applyManualAccess(tx, r) {
  if (r.kind==='FILM') {
    if (!await tx.film.findUnique({where:{id:r.filmId}})) fail('Film bai samu ba.',404);
    const owned=await tx.webPurchase.findUnique({where:{webUserId_filmId:{webUserId:r.webUserId,filmId:r.filmId}}});
    if (owned) fail('User ya riga ya mallaki film. Duba payment kafin mayar da kuÉ—i.',409);
    const order=await tx.webOrder.create({data:{webUserId:r.webUserId,filmId:r.filmId,amount:r.amount,status:'paid',paymentReference:r.reference}});
    await tx.webPurchase.create({data:{webUserId:r.webUserId,filmId:r.filmId,orderId:order.id}});
  } else if (r.kind==='PREMIUM') {
    const now=new Date();
    const active=await tx.premiumSubscription.findFirst({where:{webUserId:r.webUserId,status:'ACTIVE',expiresAt:{gt:now}},orderBy:{expiresAt:'desc'}});
    const startsAt=active ? new Date(active.expiresAt) : now;
    const expiresAt=new Date(startsAt);
    if (!r.durationDays || !Number.isInteger(r.durationDays)) fail('Premium duration bai dace ba.');
    expiresAt.setDate(expiresAt.getDate()+r.durationDays);
    await tx.premiumOrder.create({data:{webUserId:r.webUserId,plan:r.plan,amount:r.amount,status:'paid',paymentReference:r.reference}});
    await tx.premiumSubscription.create({data:{webUserId:r.webUserId,plan:r.plan,status:'ACTIVE',amount:r.amount,paymentReference:r.reference,startsAt,expiresAt}});
  } else fail('Unknown access kind.');
}

export async function reviewManualRequest(prisma,id,adminId,action,note,confirmed,verifiedReference) {
  const request=await prisma.manualAccessRequest.findUnique({where:{id}});
  if (!request) fail('Request bai samu ba.',404);
  if (!['approve','reject'].includes(action)) fail('Action bai dace ba.');
  if (action==='approve' && confirmed!==true) fail('Sai ka tabbatar kuÉ—i sun shiga account.');
  const verifiedBankRef=text(verifiedReference,150);
  if (action==='approve' && verifiedBankRef.length<3) fail('Saka ainihin bank transaction reference da ka tabbatar.');
  if (action==='reject' && text(note,1000).length<3) fail('Rubuta dalilin Æ™in amincewa.');
  return prisma.$transaction(async tx=>{
    await lockUser(tx,request.webUserId);
    await tx.$queryRaw`SELECT "id" FROM "ManualAccessRequest" WHERE "id" = ${id} FOR UPDATE`;
    const current=await tx.manualAccessRequest.findUnique({where:{id}});
    if (!current) fail('Request bai samu ba.',404);
    if (current.status==='APPROVED' && action==='approve') return current;
    if (current.status==='REJECTED' && action==='reject') return current;
    if (current.status!=='SUBMITTED') fail('Request ba ya jiran amincewa.',409);
    if (action==='approve') {
      const used=await tx.manualAccessRequest.findUnique({where:{verifiedTransferReference:verifiedBankRef}});
      if(used && used.id!==current.id)fail('An riga an yi amfani da wannan bank reference.',409);
      await applyManualAccess(tx,current);
    }
    return tx.manualAccessRequest.update({where:{id},data:{status:action==='approve'?'APPROVED':'REJECTED',
      reviewedBy:adminId,reviewedAt:new Date(),reviewNote:text(note,1000),...(action==='approve'?{verifiedTransferReference:verifiedBankRef}:{})}});
  },{timeout:15000});
}

// SilPay confirmed money on a manual request's own account: approve with the admin grant logic, once.
// Locks: user, request, payment (same order as admin approval) so webhook, polling and admin never double-grant.
export async function settleManualSilpay(prisma, payment, paid) {
  return prisma.$transaction(async tx=>{
    const request=await tx.manualAccessRequest.findUnique({where:{reference:payment.orderReference}});
    if(!request || request.webUserId!==payment.webUserId || request.source!=='USER')throw Object.assign(Error('Manual payment does not match request'),{code:'MANUAL_MISMATCH'});
    await lockUser(tx,request.webUserId);
    await tx.$queryRaw`SELECT "id" FROM "ManualAccessRequest" WHERE "id" = ${request.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "BillstackPayment" WHERE "id" = ${payment.id} FOR UPDATE`;
    const current=await tx.manualAccessRequest.findUnique({where:{id:request.id}});
    const pay=await tx.billstackPayment.findUnique({where:{id:payment.id}});
    if(pay.expectedKobo!==toKobo(current.amount))throw Object.assign(Error('Manual payment amount mismatch'),{code:'MANUAL_MISMATCH'});
    let total=0;
    for(const t of paid){
      const sessionId=`silpay:${t.id}`;
      const receipt=await tx.billstackReceipt.findUnique({where:{sessionId}});
      if(receipt){if(receipt.paymentId!==pay.id)throw Object.assign(Error('Session belongs to another payment'),{code:'MANUAL_MISMATCH'});}
      else await tx.billstackReceipt.create({data:{sessionId,paymentId:pay.id,amountKobo:Number(t.amountMinor),status:'RECEIVED'}});
      total+=Number(t.amountMinor);
    }
    const setPayment=status=>pay.status===status?null:tx.billstackPayment.update({where:{id:pay.id},data:{status}});
    if(current.status==='APPROVED'){await setPayment('PAID');return current;}
    const expiredBySystem=current.status==='REJECTED' && current.reviewedBy==null && current.reviewNote===EXPIRED_NOTE;
    if(!['PENDING_PAYMENT','SUBMITTED'].includes(current.status) && !expiredBySystem){
      // Admin already rejected it but money arrived: keep the receipt for the admin, never grant.
      await setPayment('REVIEW');return current;
    }
    const toAdmin=async note=>{
      await setPayment('REVIEW');
      return tx.manualAccessRequest.update({where:{id:current.id},data:{status:'SUBMITTED',submittedAt:current.submittedAt||new Date(),
        transferReference:current.transferReference||`silpay:${paid[0].id}`.slice(0,150),reviewNote:note.slice(0,1000)}});
    };
    if(total<pay.expectedKobo)return toAdmin(`SilPay: an tura NGN ${naira(total)}, bai kai NGN ${naira(pay.expectedKobo)} ba. Admin ya duba.`);
    if(current.kind==='FILM' && await tx.webPurchase.findUnique({where:{webUserId_filmId:{webUserId:current.webUserId,filmId:current.filmId}}})){
      return toAdmin('SilPay: kuɗi sun shigo amma user ya riga ya mallaki film. Admin ya duba (mayar da kuɗi).');
    }
    if(total>pay.expectedKobo)console.warn('MANUAL SILPAY OVERPAYMENT:',current.reference,total-pay.expectedKobo);
    await applyManualAccess(tx,current);
    let verified=`silpay:${paid[0].id}`.slice(0,150);
    const used=await tx.manualAccessRequest.findUnique({where:{verifiedTransferReference:verified}});
    if(used && used.id!==current.id)verified=null;
    await setPayment('PAID');
    return tx.manualAccessRequest.update({where:{id:current.id},data:{status:'APPROVED',reviewedBy:null,reviewedAt:new Date(),
      reviewNote:AUTO_NOTE,verifiedTransferReference:verified}});
  },{timeout:15000});
}

// The SilPay account closed with no money: the old app sees REJECTED with a clear note and the next tap makes a new account.
export async function expireManualSilpay(prisma, payment) {
  return prisma.$transaction(async tx=>{
    const request=await tx.manualAccessRequest.findUnique({where:{reference:payment.orderReference}});
    if(!request)return null;
    await tx.$queryRaw`SELECT "id" FROM "ManualAccessRequest" WHERE "id" = ${request.id} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "BillstackPayment" WHERE "id" = ${payment.id} FOR UPDATE`;
    const pay=await tx.billstackPayment.findUnique({where:{id:payment.id}});
    if(pay.status!=='PENDING')return request;
    await tx.billstackPayment.update({where:{id:pay.id},data:{status:'EXPIRED'}});
    const current=await tx.manualAccessRequest.findUnique({where:{id:request.id}});
    if(current.status==='PENDING_PAYMENT'){
      return tx.manualAccessRequest.update({where:{id:current.id},data:{status:'REJECTED',reviewedBy:null,reviewedAt:new Date(),reviewNote:EXPIRED_NOTE}});
    }
    // The user said they paid: leave it for the admin with what SilPay saw.
    if(current.status==='SUBMITTED' && !current.reviewNote){
      return tx.manualAccessRequest.update({where:{id:current.id},data:{reviewNote:'SilPay bai ga kuɗi ba kuma account ya ƙare.'}});
    }
    return current;
  },{timeout:15000});
}

export function registerManualPayments({app,prisma,requireWebUser,requireAdmin,plans,silpay=null}) {
  const env=silpay?.env || process.env;
  const lastCheck=new Map(), expiryCache=new Map();
  const silpayOn=()=>Boolean(silpay?.api && silpay?.ready?.());
  const fallbackExpiry=p=>new Date(p.createdAt).getTime()+silpaySettings(env).expiresInSeconds*1000;
  const expiryOf=p=>expiryCache.get(p.id) ?? fallbackExpiry(p);

  // Authoritative check of one manual SilPay account; used by the webhook, user polling and admin recheck.
  async function checkSilpayManual(payment,{timeoutMs}={}) {
    if(!payment?.accountReference || !payment.accountNumber || !silpay?.api)return {status:payment?.status,paidFound:false};
    const va=await silpay.api(`/virtual-accounts/${encodeURIComponent(payment.accountReference)}`,timeoutMs?{timeoutMs}:{});
    if(String(va?.id)!==payment.accountReference || String(va?.accountNumber)!==payment.accountNumber){
      throw Object.assign(Error('SilPay account mismatch'),{code:'SILPAY_MISMATCH'});
    }
    const paid=paidSilpayTransactions(va);
    if(paid.length)await settleManualSilpay(prisma,payment,paid);
    else if(silpayAccountClosed(va,fallbackExpiry(payment)))await expireManualSilpay(prisma,payment);
    const current=await prisma.billstackPayment.findUnique({where:{id:payment.id}});
    return {status:current?.status || payment.status,paidFound:paid.length>0};
  }
  const paymentsFor=async rows=>{
    const refs=rows.filter(r=>r.source==='USER').map(r=>r.reference);
    if(!refs.length)return new Map();
    const list=await prisma.billstackPayment.findMany({where:{orderReference:{in:refs},kind:'MANUAL'}});
    return new Map(list.map(p=>[p.orderReference,p]));
  };
  const extraFor=(r,pays)=>{const p=pays.get(r.reference);
    return p?{auto:true,silpayStatus:p.status,expiresAt:p.status==='PENDING'?new Date(expiryOf(p)).toISOString():null}:{};};
  // Webhook-delay fallback: ask SilPay directly, at most every 10 seconds per request.
  async function pollPending(rows,pays){
    const now=Date.now();let checked=false;
    const due=rows.filter(r=>['PENDING_PAYMENT','SUBMITTED'].includes(r.status) && pays.get(r.reference)?.status==='PENDING' &&
      now-(lastCheck.get(r.id)||0)>=10000).slice(0,3);
    await Promise.all(due.map(async r=>{
      lastCheck.set(r.id,now);checked=true;
      try{await checkSilpayManual(pays.get(r.reference),{timeoutMs:8000});}
      catch(e){console.error('MANUAL SILPAY CHECK:',e?.code || e?.name || 'Error');}
    }));
    if(lastCheck.size>5000)for(const [k,v] of lastCheck)if(now-v>60000)lastCheck.delete(k);
    return checked;
  }
  async function newSilpayAccount(user,p,reference){
    // Bank-transfer button uses the admin's own account unless MANUAL_SILPAY=on (user chose this 2026-12-22).
    if(String(env.MANUAL_SILPAY||'').toLowerCase()!=='on')return null;
    if(!silpayOn() || !user?.phone || !(p.amount>0))return null;
    try{
      const va=await createDynamicAccount(silpay.api,{env,user,amount:p.amount,reference});
      return va;
    }catch(e){console.error('MANUAL SILPAY CREATE:',e?.code || e?.name || 'Error');return null;}
  }

  const handler=fn=>async(req,res)=>{
    res.set('Cache-Control','private, no-store');
    try { await fn(req,res); }
    catch(e){
      console.error('MANUAL PAYMENT:',e?.code || e?.name || 'Error');
      res.status(e instanceof ManualError?e.status:e?.code==='P2002'?409:500).json({success:false,message:e instanceof ManualError?e.message:'An samu matsala. Sake duba status kafin sake gwadawa.'});
    }
  };
  app.get('/api/manual-payment/settings',requireWebUser,handler(async(req,res)=>{
    const s=await prisma.manualPaymentSettings.findUnique({where:{id:1}});
    res.json({success:true,settings:s?.enabled?{enabled:true,auto:silpayOn(),bankName:s.bankName,accountName:s.accountName,accountNumber:s.accountNumber,instructions:s.instructions}:{enabled:false}});
  }));
  app.get('/api/admin/manual-payment/settings',requireAdmin,handler(async(req,res)=>{
    const s=await prisma.manualPaymentSettings.findUnique({where:{id:1}});
    res.json({success:true,settings:s?{enabled:s.enabled,bankName:s.bankName,accountName:s.accountName,accountNumber:s.accountNumber,instructions:s.instructions}:null});
  }));
  app.put('/api/admin/manual-payment/settings',requireAdmin,handler(async(req,res)=>{
    const data={...validateBank(req.body || {}),updatedBy:req.webUser.id};
    await prisma.manualPaymentSettings.upsert({where:{id:1},create:{id:1,...data},update:data});
    res.json({success:true});
  }));
  app.post('/api/manual-payment/requests',requireWebUser,handler(async(req,res)=>{
    const user=req.webUser, userId=user.id, requestKey=keyOf(req.body?.requestKey);
    const p=await productFor(prisma,plans(),req.body || {});
    // account=null only looks for a request to reuse; otherwise it creates one with the given account.
    const attempt=(account,reference)=>prisma.$transaction(async tx=>{
      await lockUser(tx,userId);
      const old=await tx.manualAccessRequest.findUnique({where:{requestKey}});
      if(old){if(old.source!=='USER'||!sameTarget(old,userId,p))fail('Request key ya riga ya shiga wani order.',409);return {r:old};}
      const settings=await tx.manualPaymentSettings.findUnique({where:{id:1}});
      if(!settings?.enabled)fail('Biyan transfer na admin ba ya aiki yanzu.',503);
      if(p.kind==='FILM' && await tx.webPurchase.findUnique({where:{webUserId_filmId:{webUserId:userId,filmId:p.filmId}}}))fail('Ka riga ka mallaki film.',409);
      // Reopen one pending request for the same product instead of creating extra payment instructions.
      const pending=await tx.manualAccessRequest.findFirst({where:{webUserId:userId,kind:p.kind,filmId:p.filmId,plan:p.plan,source:'USER',status:{in:['PENDING_PAYMENT','SUBMITTED']}},orderBy:{createdAt:'desc'}});
      if(pending)return {r:pending,pending:true};
      if(await tx.manualAccessRequest.count({where:{webUserId:userId,status:{in:['PENDING_PAYMENT','SUBMITTED']}}})>=10)fail('Kana da buƙatu da yawa da ba a gama ba.',429);
      if(!account)return {needsNew:true};
      const accountData=account.silpay
        ?{bankName:account.silpay.bankName,accountName:account.silpay.accountName,accountNumber:account.silpay.accountNumber,instructions:autoInstructions(p.amount,p.kind)}
        :{bankName:settings.bankName,accountName:settings.accountName,accountNumber:settings.accountNumber,instructions:settings.instructions};
      const created=await tx.manualAccessRequest.create({data:{id:crypto.randomUUID(),requestKey,reference,webUserId:userId,...p,...accountData}});
      if(account.silpay){
        await tx.billstackPayment.create({data:{orderReference:reference,kind:'MANUAL',webUserId:userId,expectedKobo:toKobo(p.amount),
          tokenHash:crypto.createHash('sha256').update(crypto.randomBytes(32)).digest('hex'),returnTo:'manual',status:'PENDING',
          accountReference:account.silpay.id,accountNumber:account.silpay.accountNumber,accountName:account.silpay.accountName,bankName:account.silpay.bankName}});
      }
      return {r:created};
    },{timeout:10000});
    let out=await attempt(null);
    if(out.pending){
      // A reopened SilPay request whose account has expired: confirm with SilPay, then give a fresh account.
      const pay=(await paymentsFor([out.r])).get(out.r.reference);
      if(pay?.status==='PENDING' && expiryOf(pay)+5*60000<Date.now()){
        try{await checkSilpayManual(pay,{timeoutMs:8000});}catch(e){console.error('MANUAL SILPAY CHECK:',e?.code || e?.name || 'Error');}
        out=await attempt(null);
      }
    }
    if(out.needsNew){
      const reference=`MAN_${crypto.randomBytes(20).toString('hex')}`;
      const va=await newSilpayAccount(user,p,reference);
      if(va?.expiresAt)expiryCache.set(reference,va.expiresAt);
      // No SilPay account (not configured or it failed): the admin's fixed account and manual approval, as before.
      out=await attempt({silpay:va},reference);
    }
    const pays=await paymentsFor([out.r]);
    const pay=pays.get(out.r.reference);
    if(pay && expiryCache.has(out.r.reference)){expiryCache.set(pay.id,expiryCache.get(out.r.reference));expiryCache.delete(out.r.reference);}
    res.json({success:true,request:publicRequest(out.r,extraFor(out.r,pays))});
  }));
  app.get('/api/manual-payment/requests',requireWebUser,handler(async(req,res)=>{
    const load=()=>prisma.manualAccessRequest.findMany({where:{webUserId:req.webUser.id},orderBy:{createdAt:'desc'},take:50});
    let rows=await load(),pays=await paymentsFor(rows);
    if(await pollPending(rows,pays)){rows=await load();pays=await paymentsFor(rows);}
    res.json({success:true,requests:rows.map(r=>publicRequest(r,extraFor(r,pays)))});
  }));
  app.post('/api/manual-payment/requests/:id/submit',requireWebUser,handler(async(req,res)=>{
    const payerName=text(req.body?.payerName,150), transferReference=text(req.body?.transferReference,150), userNote=text(req.body?.userNote,1000);
    if(payerName.length<2 || transferReference.length<3)fail('Saka sunan mai tura kuÉ—i da transfer reference.');
    const count=await prisma.manualAccessRequest.updateMany({where:{id:req.params.id,webUserId:req.webUser.id,status:'PENDING_PAYMENT',source:'USER'},
      data:{payerName,transferReference,userNote,status:'SUBMITTED',submittedAt:new Date()}});
    const r=await prisma.manualAccessRequest.findFirst({where:{id:req.params.id,webUserId:req.webUser.id}});
    if(!r)fail('Request bai samu ba.',404);
    if(!count.count && r.status!=='SUBMITTED')fail('Ba za a sake tura wannan request ba.',409);
    res.json({success:true,request:publicRequest(r,extraFor(r,await paymentsFor([r])))});
  }));
  app.get('/api/admin/manual-payment/requests',requireAdmin,handler(async(req,res)=>{
    const page=Math.max(1,Math.min(10000,Number.parseInt(req.query.page,10)||1));
    const status=text(req.query.status,30);
    if(status && !['SUBMITTED','PENDING_PAYMENT','APPROVED','REJECTED'].includes(status))fail('Status bai dace ba.');
    const where=status?{status}:{};
    const [rows,total]=await Promise.all([prisma.manualAccessRequest.findMany({where,orderBy:{createdAt:'desc'},skip:(page-1)*30,take:30}),prisma.manualAccessRequest.count({where})]);
    const users=await prisma.webUser.findMany({where:{id:{in:[...new Set(rows.map(r=>r.webUserId))]}},select:{id:true,fullName:true,phone:true}});
    const pays=await paymentsFor(rows);
    res.json({success:true,page,total,requests:rows.map(r=>({...publicRequest(r,extraFor(r,pays)),user:users.find(u=>u.id===r.webUserId)||null}))});
  }));
  app.post('/api/admin/manual-payment/requests/:id/:action',requireAdmin,handler(async(req,res)=>{
    if(req.params.action==='recheck'){
      // Ask SilPay now for a request that has its own SilPay account.
      const found=await prisma.manualAccessRequest.findUnique({where:{id:text(req.params.id,64)}});
      if(!found)fail('Request bai samu ba.',404);
      const pay=(await paymentsFor([found])).get(found.reference);
      if(!pay)fail('Wannan request ba shi da account na SilPay.',400);
      if(!silpay?.api)fail('SilPay bai gama saitawa ba.',503);
      try{await checkSilpayManual(pay);}catch(e){console.error('MANUAL SILPAY RECHECK:',e?.code || e?.name || 'Error');fail('An kasa duba SilPay yanzu. Sake gwadawa.',502);}
      const r=await prisma.manualAccessRequest.findUnique({where:{id:found.id}});
      return res.json({success:true,request:publicRequest(r,extraFor(r,await paymentsFor([r])))});
    }
    const r=await reviewManualRequest(prisma,req.params.id,req.webUser.id,req.params.action,req.body?.note,req.body?.confirmed,req.body?.verifiedTransferReference);
    res.json({success:true,request:publicRequest(r,extraFor(r,await paymentsFor([r])))});
  }));
  app.get('/api/admin/manual-payment/users',requireAdmin,handler(async(req,res)=>{
    const q=text(req.query.q,100);if(q.length<2 && !/^[1-9]\d*$/.test(q))fail('Saka aÆ™alla haruffa biyu ko lambar waya.');
    const numeric=Number(q);
    const users=await prisma.webUser.findMany({where:{OR:[{fullName:{contains:q,mode:'insensitive'}},{phone:{contains:q}},...(Number.isSafeInteger(numeric)&&numeric>0?[{id:numeric}]:[])]},select:{id:true,fullName:true,phone:true},take:20,orderBy:{id:'desc'}});
    res.json({success:true,users});
  }));
  app.post('/api/admin/manual-payment/grants',requireAdmin,handler(async(req,res)=>{
    const userId=positiveId(req.body?.webUserId),requestKey=keyOf(req.body?.requestKey),note=text(req.body?.note,1000);
    if(note.length<5 || req.body?.confirmed!==true)fail('Rubuta dalili sannan ka tabbatar da user da zaÉ“insa.');
    const p=await productFor(prisma,plans(),req.body||{},true);
    const r=await prisma.$transaction(async tx=>{
      await lockUser(tx,userId);
      const old=await tx.manualAccessRequest.findUnique({where:{requestKey}});
      if(old){if(old.source!=='ADMIN'||old.createdBy!==req.webUser.id||!sameTarget(old,userId,p))fail('Request key ya riga ya shiga wani grant.',409);return old;}
      const created=await tx.manualAccessRequest.create({data:{id:crypto.randomUUID(),requestKey,reference:`GRANT_${crypto.randomBytes(20).toString('hex')}`,webUserId:userId,...p,
        amount:0,status:'APPROVED',source:'ADMIN',createdBy:req.webUser.id,reviewedBy:req.webUser.id,reviewedAt:new Date(),reviewNote:note}});
      await applyManualAccess(tx,created);
      return created;
    },{timeout:15000});
    res.json({success:true,request:publicRequest(r)});
  }));
  return {checkSilpayManual};
}
