import {createPrivateKey, randomUUID, sign} from "node:crypto";

const OAUTH_URL = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const BATCH = 24;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function imageMime(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 12 || bytes.length > 900 * 1024) return null;
  if (bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) &&
      bytes.subarray(12,16).toString() === "IHDR") return "image/png";
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 &&
      bytes.at(-2) === 255 && bytes.at(-1) === 217) return "image/jpeg";
  return null;
}
const TIMEOUT = 8000;
const LEASE_MS = 120_000;
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
// Accepts the service-account JSON as pasted in a hosting dashboard: plain,
// wrapped in quotes, base64, or with real line breaks inside private_key.
function parseServiceAccount(raw) {
  let text = String(raw || "").trim().replace(/^\uFEFF/, "");
  if (!text) return {};
  if ((text.startsWith("'") && text.endsWith("'")) || (text.startsWith('"') && text.endsWith('"') && !text.startsWith('"{'))) {
    text = text.slice(1, -1).trim();
  }
  const attempts = [text];
  if (!text.startsWith("{")) {
    try { attempts.push(Buffer.from(text, "base64").toString("utf8").trim()); } catch {}
  }
  for (const candidate of attempts) {
    for (const value of [candidate, candidate.replace(/("private_key"\s*:\s*")([\s\S]*?)(")/, (_m, a, key, b) => a + key.replace(/\r?\n/g, "\\n") + b)]) {
      try {
        let parsed = JSON.parse(value);
        if (typeof parsed === "string") parsed = JSON.parse(parsed);
        if (parsed && typeof parsed === "object") {
          if (typeof parsed.private_key === "string") {
            parsed.private_key = parsed.private_key.replace(/\\n/g, "\n");
          }
          return parsed;
        }
      } catch {}
    }
  }
  return {};
}
const PROJECT_ID_RE = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
// FCM_PROJECT_ID may be pasted with quotes or spaces; fall back to the key file's project_id.
function pickProjectId(account) {
  const fromEnv = String(process.env.FCM_PROJECT_ID || "").trim().replace(/^["']|["']$/g, "").trim();
  if (PROJECT_ID_RE.test(fromEnv)) return fromEnv;
  return String(account.project_id || "").trim();
}
const config = () => {
  const account = parseServiceAccount(process.env.FCM_SERVICE_ACCOUNT_JSON);
  const projectId = pickProjectId(account);
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(projectId || "") ||
      typeof account.client_email !== "string" || !account.client_email.includes("@")) {
    throw new Error("FCM_CONFIG");
  }
  return {projectId, email: account.client_email, key: createPrivateKey(account.private_key)};
};
const configured = () => { try { config(); return true; } catch { return false; } };
// Safe reason for the admin panel: never includes key material.
const configProblem = () => {
  const raw = String(process.env.FCM_SERVICE_ACCOUNT_JSON || "");
  if (!raw.trim()) return "FCM_SERVICE_ACCOUNT_JSON is empty";
  const account = parseServiceAccount(raw);
  if (!Object.keys(account).length) return `FCM_SERVICE_ACCOUNT_JSON is not valid JSON (length ${raw.length}, starts with "${raw.trim().slice(0, 1)}")`;
  const projectId = pickProjectId(account);
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(projectId || "")) return "project id missing or invalid";
  if (typeof account.client_email !== "string" || !account.client_email.includes("@")) return `client_email missing (keys: ${Object.keys(account).join(",")})`;
  if (typeof account.private_key !== "string") return "private_key missing";
  try { createPrivateKey(account.private_key); } catch (e) { return `private_key unreadable: ${e.code || e.message?.slice(0, 60)}`; }
  return null;
};
function pushError(code) {
  return Object.assign(new Error(code), {code});
}
export function createFcmClient({loadConfig = config, fetcher = globalThis.fetch, now = Date.now} = {}) {
  let cache;
  let authenticating;
  async function credentials() {
    if (cache?.expires > now() + 60_000) return cache;
    if (!authenticating) authenticating = (async () => {
      const c = loadConfig();
      const iat = Math.floor(now() / 1000);
      const unsigned = b64({alg:"RS256",typ:"JWT"}) + "." +
        b64({iss:c.email,scope:SCOPE,aud:OAUTH_URL,iat,exp:iat+3600});
      const assertion = unsigned + "." + sign("RSA-SHA256", Buffer.from(unsigned), c.key).toString("base64url");
      const response = await fetcher(OAUTH_URL, {
        method:"POST", signal:AbortSignal.timeout(TIMEOUT),
        body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || typeof result.access_token !== "string") throw pushError("FCM_AUTH");
      cache = {projectId:c.projectId, token:result.access_token, expires:now()+Number(result.expires_in || 3600)*1000};
      return cache;
    })().finally(() => { authenticating = null; });
    return authenticating;
  }
  async function send(deviceToken, job, c) {
    const filmId = filmIdFromCampaign(job.id);
    const dataPayload = { ...(job.imageUrl ? {imageUrl:job.imageUrl} : {}), ...(filmId ? {filmId:String(filmId)} : {}),
      ...(job.id.startsWith("comment-reply:") ? {section:"comments"} : {}) };
    try {
      const response = await fetcher(`https://fcm.googleapis.com/v1/projects/${c.projectId}/messages:send`, {
        method:"POST", signal:AbortSignal.timeout(TIMEOUT),
        headers:{Authorization:`Bearer ${c.token}`,"Content-Type":"application/json"},
        body:JSON.stringify({message:{
          token:deviceToken, notification:{title:job.title,body:job.body},
          ...(Object.keys(dataPayload).length ? {data:dataPayload} : {}),
          android:{priority:"HIGH",ttl:"3600s",notification:{tag:`nigfilm-${job.id}`,channel_id:"nigfilm_updates",sound:"default",...(job.imageUrl ? {image:job.imageUrl} : {})}},
        }}),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && typeof data.name === "string") return {accepted:true};
      const code = data.error?.details?.find?.(d => d["@type"] === "type.googleapis.com/google.firebase.fcm.v1.FcmError")?.errorCode;
      if (response.status === 401) cache = null;
      return {accepted:false, unregistered:code === "UNREGISTERED",
        code: code === "SENDER_ID_MISMATCH" ? code : `FCM_HTTP_${response.status}`};
    } catch {
      return {accepted:false, code:"FCM_NETWORK"};
    }
  }
  return {credentials, send};
}
export function parsePushCampaign(input) {
  const clean = value => typeof value === "string" ? value.trim() : "";
  const title = clean(input?.title), body = clean(input?.body);
  const requestId = clean(input?.requestId);
  const imageId = clean(input?.imageId) || null;
  if (!UUID.test(requestId) || (imageId && !UUID.test(imageId)) ||
      !title || title.length > 80 || !body || body.length > 300) return null;
  if (input.audience === "all") return {id:requestId,title,body,imageId,targetUserId:null};
  if (input.audience !== "user" || !Number.isInteger(input.userId) || input.userId < 1 || input.userId > 2147483647) return null;
  return {id:requestId,title,body,imageId,targetUserId:input.userId};
}
const audienceFilter = targetUserId => ({
  enabled:true, platform:"android", ...(targetUserId === null ? {} : {webUserId:targetUserId}),
});

const filmCampaignId = filmId => `film-public:${filmId}`;
const filmIdFromCampaign = id => Number(/^(?:film-public|comment-reply):([1-9]\d*)(?::\d+)?$/.exec(id)?.[1] || 0);
const commentReplyCampaignId = (filmId, commentId) => `comment-reply:${filmId}:${commentId}`;

async function filmIsReadyForApp(film) {
  if (!film.bunnyVideoId) return Boolean(film.webVideoUrl);
  const library = process.env.BUNNY_STREAM_LIBRARY_ID;
  const key = process.env.BUNNY_STREAM_API_KEY;
  if (!library || !key) return false;
  const url = `https://video.bunnycdn.com/library/${encodeURIComponent(library)}/videos/${encodeURIComponent(film.bunnyVideoId)}`;
  const response = await fetch(url, {
    headers:{AccessKey:key},signal:AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) return false;
  const video = await response.json();
  return [3, 4].includes(Number(video.status));
}

const filmPushStatusSelect = {status:true,accepted:true,failed:true,estimatedDevices:true,errorCode:true};

export function readPublishedFilmPush(prisma, filmId) {
  return prisma.pushCampaign.findUnique({where:{id:filmCampaignId(filmId)},select:filmPushStatusSelect});
}

export function canRetryPublishedFilmPush(campaign) {
  return campaign?.accepted === 0 && ["FAILED","FINISHED"].includes(campaign.status);
}

export async function queuePublishedFilmPush({prisma,film,baseUrl,retry = false,isReady = filmIsReadyForApp,isConfigured = configured}) {
  if (film.hiddenFromCatalog) return {status:"hidden"};
  const id = filmCampaignId(film.id);
  const existing = await readPublishedFilmPush(prisma,film.id);
  if (existing && (!retry || !canRetryPublishedFilmPush(existing))) return {status:"alreadyQueued",campaign:existing};
  if (!isConfigured()) return {status:"notConfigured"};
  if (!await isReady(film)) return {status:"notReady"};

  const where = audienceFilter(null);
  const newest = await prisma.pushDevice.findFirst({where,orderBy:{id:"desc"},select:{id:true}});
  if (!newest) return {status:"noDevices"};
  const estimatedDevices = await prisma.pushDevice.count({where:{...where,id:{lte:newest.id}}});
  let imageUrl = null;
  try {
    const url = new URL(`/api/films/${film.id}/poster`,baseUrl);
    if (url.protocol === "https:" && film.posterFileId) imageUrl = url.href;
  } catch {}
  const payload = {
    imageUrl,title:"Sabon Film 🎬",
    body:`${film.title.slice(0,240)} ya shigo NIGFILM yanzu. Kalli yanzu!`,
    estimatedDevices,lastDeviceId:newest.id,
  };
  if (existing) {
    const updated = await prisma.pushCampaign.updateMany({
      where:{id,status:existing.status,accepted:0,leaseId:null},
      data:{...payload,status:"QUEUED",cursor:0,failed:0,errorCode:null,leaseUntil:null,finishedAt:null,createdAt:new Date()},
    });
    if (updated.count) return {status:"queued",estimatedDevices};
    return {status:"alreadyQueued",campaign:await readPublishedFilmPush(prisma,film.id)};
  }
  try {
    await prisma.pushCampaign.create({data:{id,adminId:0,targetUserId:null,...payload}});
  } catch (error) {
    if (error?.code === "P2002") return {status:"alreadyQueued",campaign:await readPublishedFilmPush(prisma,film.id)};
    throw error;
  }
  return {status:"queued",estimatedDevices};
}

// Push to one user when someone replies to their comment. Never throws.
export async function queueCommentReplyPush({prisma,filmId,commentId,recipientUserId,replierUserId,replierName,body,isConfigured = configured}) {
  try {
    if (!recipientUserId || Number(recipientUserId) === Number(replierUserId)) return {status:"self"};
    if (!isConfigured()) return {status:"notConfigured"};
    const where = audienceFilter(Number(recipientUserId));
    const newest = await prisma.pushDevice.findFirst({where,orderBy:{id:"desc"},select:{id:true}});
    if (!newest) return {status:"noDevices"};
    const estimatedDevices = await prisma.pushDevice.count({where:{...where,id:{lte:newest.id}}});
    const text = String(body || "").replace(/\s+/g," ").trim();
    await prisma.pushCampaign.create({data:{
      id:commentReplyCampaignId(filmId,commentId),adminId:0,targetUserId:Number(recipientUserId),imageUrl:null,
      title:`${String(replierName || "Wani").slice(0,50)} ya ba ka amsa`,
      body:text.length > 80 ? `${text.slice(0,79)}…` : text,
      estimatedDevices,lastDeviceId:newest.id,
    }});
    return {status:"queued",estimatedDevices};
  } catch (error) {
    if (error?.code === "P2002") return {status:"alreadyQueued"};
    console.error("COMMENT REPLY PUSH ERROR:", error?.code || error?.name || "error");
    return {status:"error"};
  }
}

const view = {
  id:true,title:true,body:true,targetUserId:true,createdAt:true,status:true,estimatedDevices:true,
  accepted:true,failed:true,finishedAt:true,errorCode:true,
};
export async function processPushBatch(prisma, fcm, now = new Date()) {
  const ready = {status:{in:["QUEUED","SENDING"]},OR:[{leaseUntil:null},{leaseUntil:{lte:now}}]};
  const job = await prisma.pushCampaign.findFirst({where:ready,orderBy:[{createdAt:"asc"},{id:"asc"}]});
  if (!job) return false;
  const leaseId = randomUUID();
  const claimed = await prisma.pushCampaign.updateMany({
    where:{id:job.id,...ready},
    data:{status:"SENDING",leaseId,leaseUntil:new Date(now.getTime()+LEASE_MS)},
  });
  if (!claimed.count) return false;
  const update = data => prisma.pushCampaign.updateMany({
    where:{id:job.id,leaseId},data:{...data,leaseId:null,leaseUntil:null},
  });
  if (now.getTime() - job.createdAt.getTime() > 86400_000) {
    await update({status:"FAILED",errorCode:"CAMPAIGN_EXPIRED",finishedAt:now});
    return true;
  }
  const filmId = filmIdFromCampaign(job.id);
  if (filmId && !await prisma.film.findFirst({where:{id:filmId,hiddenFromCatalog:false},select:{id:true}})) {
    await update({status:"FAILED",errorCode:"FILM_NOT_PUBLIC",finishedAt:now});
    return true;
  }
  const devices = await prisma.pushDevice.findMany({
    where:{...audienceFilter(job.targetUserId),id:{gt:job.cursor,lte:job.lastDeviceId},createdAt:{lte:job.createdAt}},
    orderBy:{id:"asc"},take:BATCH,select:{id:true,token:true,webUserId:true,updatedAt:true},
  });
  if (!devices.length) {
    await update({status:"FINISHED",finishedAt:now});
    return true;
  }
  let c;
  try { c = await fcm.credentials(); }
  catch {
    await update({status:"FAILED",errorCode:"FCM_AUTH",finishedAt:now});
    return true;
  }
  let accepted = 0, failed = 0, errorCode = job.errorCode;
  for (let i=0;i<devices.length;i+=8) {
    await Promise.all(devices.slice(i,i+8).map(async device => {
      const result = await fcm.send(device.token,job,c);
      if (result.accepted) accepted++;
      else {
        failed++;
        errorCode = result.unregistered ? "UNREGISTERED" : result.code;
        if (result.unregistered) await prisma.pushDevice.updateMany({
          where:{id:device.id,webUserId:device.webUserId,updatedAt:device.updatedAt}, data:{enabled:false},
        }).catch(() => {});
      }
    }));
  }
  const finished = devices.length < BATCH;
  await update({
    cursor:devices.at(-1).id,accepted:{increment:accepted},failed:{increment:failed},errorCode,
    ...(finished ? {status:"FINISHED",finishedAt:new Date()} : {}),
  });
  return true;
}
export function registerPushNotifications({app,prisma,requireAdmin,requireWebUser,parseImage,baseUrl}) {
  const route = handler => async (req,res) => {
    try { await handler(req,res); }
    catch (e) {
      console.error("Push operation failed:", e?.code || e?.name || "error");
      res.status(500).json({success:false,message:"An samu matsala wajen notification."});
    }
  };
  app.post("/api/admin/push/images",requireAdmin,(req,res,next) => {
    parseImage(req,res,error => {
      if (error) return res.status(error.status === 413 ? 413 : 400).json({success:false,message:"Hoton ya yi girma ko bai dace ba."});
      next();
    });
  },route(async (req,res) => {
    const mime = imageMime(req.body);
    if (!mime) return res.status(400).json({success:false,message:"Zaɓi hoton JPG ko PNG da bai wuce 900 KB ba."});
    if (!baseUrl?.startsWith("https://")) return res.status(503).json({success:false,message:"PUBLIC_BASE_URL yana buƙatar HTTPS domin aika hoto."});
    const id = randomUUID();
    await prisma.pushImage.create({data:{
      id,adminId:req.webUser.id,mime,bytes:req.body,expiresAt:new Date(Date.now()+48*3600_000),
    }});
    res.status(201).json({success:true,imageId:id});
  }));
  app.get("/api/push/images/:id",route(async (req,res) => {
    if (!UUID.test(req.params.id)) return res.sendStatus(404);
    const image = await prisma.pushImage.findFirst({
      where:{id:req.params.id,expiresAt:{gt:new Date()}},select:{mime:true,bytes:true},
    });
    if (!image) return res.sendStatus(404);
    res.set({"Cache-Control":"public, max-age=3600","X-Content-Type-Options":"nosniff"});
    res.type(image.mime).send(Buffer.from(image.bytes));
  }));
  app.post("/api/web/push/unregister",requireWebUser,route(async (req,res) => {
    const token = req.body?.token;
    if (typeof token !== "string" || token.length < 20 || token.length > 4096) {
      return res.status(400).json({success:false,message:"Token bai dace ba."});
    }
    await prisma.pushDevice.updateMany({where:{token,webUserId:req.webUser.id},data:{enabled:false}});
    res.json({success:true});
  }));
  app.get("/api/admin/push",requireAdmin,route(async (_req,res) => {
    res.set("Cache-Control","no-store");
    const campaigns = await prisma.pushCampaign.findMany({orderBy:{createdAt:"desc"},take:12,select:view});
    res.json({success:true,configured:configured(),configProblem:configProblem(),campaigns});
  }));
  app.post("/api/admin/push",requireAdmin,route(async (req,res) => {
    const data = parsePushCampaign(req.body);
    if (!data) return res.status(400).json({success:false,message:"Duba take, saƙo, da wanda za a tura wa."});
    const existing = await prisma.pushCampaign.findUnique({where:{id:data.id}});
    const adminId = req.webUser.id;
    if (existing) {
      if (existing.adminId !== adminId || existing.title !== data.title ||
          existing.body !== data.body || existing.targetUserId !== data.targetUserId || existing.imageId !== data.imageId) {
        return res.status(409).json({success:false,message:"Wannan request ya riga ya wanzu."});
      }
      return res.json({success:true,id:existing.id,estimatedDevices:existing.estimatedDevices});
    }
    if (!configured()) return res.status(503).json({success:false,message:"Ba a saita Firebase a backend ba."});
    let imageUrl = null;
    if (data.imageId) {
      const image = await prisma.pushImage.findFirst({
        where:{id:data.imageId,adminId,expiresAt:{gt:new Date(Date.now()+25*3600_000)}},select:{id:true},
      });
      if (!image || !baseUrl?.startsWith("https://")) return res.status(400).json({success:false,message:"Sake zaɓar hoton."});
      imageUrl = `${baseUrl.replace(/\/$/,"")}/api/push/images/${image.id}`;
    }
    const where = audienceFilter(data.targetUserId);
    const newest = await prisma.pushDevice.findFirst({where,orderBy:{id:"desc"},select:{id:true}});
    if (!newest) return res.status(400).json({success:false,message:"Babu Android da ya yi rajistar notification ga wannan zaɓi."});
    const estimatedDevices = await prisma.pushDevice.count({where:{...where,id:{lte:newest.id}}});
    try {
      await prisma.pushCampaign.create({data:{...data,adminId,imageUrl,estimatedDevices,lastDeviceId:newest.id}});
    } catch (error) {
      if (error?.code !== "P2002") throw error;
      const duplicate = await prisma.pushCampaign.findUnique({where:{id:data.id}});
      if (!duplicate || duplicate.adminId !== adminId || duplicate.title !== data.title ||
          duplicate.body !== data.body || duplicate.targetUserId !== data.targetUserId || duplicate.imageId !== data.imageId) {
        return res.status(409).json({success:false,message:"Wannan request ya riga ya wanzu."});
      }
      return res.json({success:true,id:duplicate.id,estimatedDevices:duplicate.estimatedDevices});
    }
    res.status(202).json({success:true,id:data.id,estimatedDevices});
  }));
  const fcm = createFcmClient();
  let running = false, lastCleanup = 0;
  const timer = setInterval(async () => {
    if (running || !process.env.FCM_SERVICE_ACCOUNT_JSON) return;
    running = true;
    try {
      await processPushBatch(prisma,fcm);
      if (Date.now() - lastCleanup > 3600_000) {
        lastCleanup = Date.now();
        await prisma.pushImage.deleteMany({where:{expiresAt:{lte:new Date()}}});
      }
    }
    catch (e) { console.error("Push queue failed:",e?.code || e?.name || "error"); }
    finally { running = false; }
  }, 4000);
  timer.unref?.();
  return () => clearInterval(timer);
}
