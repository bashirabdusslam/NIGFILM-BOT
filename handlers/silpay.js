// SilPay dynamic (one-time) bank-transfer accounts for Film and Premium checkout.
//
// Works entirely server-side so already-installed apps need no update: the
// initialize endpoints answer with the same fields as Flutterwave/Billstack
// ({ success, provider, reference, authorizationUrl, order }) and the app simply
// opens authorizationUrl, a server-rendered page that shows the account number,
// counts down to expiry, polls the payment status and returns to the app.
//
// Storage reuses the existing BillstackPayment / BillstackReceipt tables (no
// migration): orderReference = our "SLP_..." reference, accountReference = the
// SilPay virtual-account id, receipts dedupe every SilPay transaction id.
import crypto from 'node:crypto';
import { fulfillVerifiedPayment, toKobo } from './billstack.js';

const API = 'https://api.silpay.ng/v1';
const paths = [['/api/web/payments/initialize', 'FILM'], ['/api/web/premium/initialize', 'PREMIUM']];
const referencePattern = /^SLP_(FILM|PREMIUM)_[a-f0-9]{32}$/;
const appReturnUrl = 'com.nigfilm.app://payment-success';
const paidStatuses = new Set(['SUCCESS', 'SUCCESSFUL', 'PAID', 'COMPLETED']);
const closedAccountStatuses = new Set(['EXPIRED', 'DISABLED', 'DELETED', 'CLOSED', 'INACTIVE']);
const failedTransactionStatuses = new Set(['EXPIRED', 'FAILED', 'CANCELLED', 'CANCELED']);
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const isSilpayReference = reference => typeof reference === 'string' && referencePattern.test(reference);

function secretKey(env) {
  const key = env.SILPAY_SECRET_KEY?.trim();
  if (!key || /\s/.test(key)) return null;
  // Test keys never run in production.
  if (key.startsWith('sk_test_') && (env.NODE_ENV === 'production' ||
      env.RAILWAY_ENVIRONMENT_NAME?.toLowerCase() === 'production')) return null;
  return key;
}

function secureOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}

export function silpayReady({ baseUrl, env = process.env }) {
  return Boolean(secretKey(env) && env.SILPAY_WEBHOOK_SECRET?.trim() && secureOrigin(baseUrl));
}

// x-paygateway-signature = hex HMAC-SHA256 of the exact raw body with the endpoint signing secret.
export function validSilpayWebhook(rawBody, headers, secret) {
  const signature = headers?.['x-paygateway-signature'];
  if (!secret || !Buffer.isBuffer(rawBody) || typeof signature !== 'string' ||
      !/^[a-fA-F0-9]{64}$/.test(signature)) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest();
  return crypto.timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}

// SilPay returns dates either as ISO strings or as "Tue 2026-12-22 3:08 PM WAT (UTC+01:00)".
export function parseSilpayDate(value) {
  if (typeof value !== 'string' || !value) return null;
  const m = /(\d{4})-(\d{2})-(\d{2})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?.*?\(UTC([+-])(\d{2}):(\d{2})\)/i.exec(value);
  if (m) {
    let hour = Number(m[4]) % 12;
    if (!m[7]) hour = Number(m[4]);
    else if (m[7].toUpperCase() === 'PM') hour += 12;
    const offset = (m[8] === '-' ? -1 : 1) * (Number(m[9]) * 60 + Number(m[10]));
    const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], hour, +m[5], +(m[6] || 0)) - offset * 60000;
    return Number.isFinite(ms) ? ms : null;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(value)) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function settings(env) {
  const bankCode = ['120001', '20867'].includes(env.SILPAY_BANK_CODE?.trim()) ? env.SILPAY_BANK_CODE.trim() : '120001';
  const seconds = Number(env.SILPAY_EXPIRES_SECONDS || 3600);
  const expiresInSeconds = Number.isSafeInteger(seconds) ? Math.min(86400, Math.max(1800, seconds)) : 3600;
  return { bankCode, expiresInSeconds };
}

export function registerSilpay({
  app, prisma, requireWebUser, plans, expiry, baseUrl, webUrl, env = process.env, fetchImpl = fetch,
}) {
  const origin = secureOrigin(baseUrl);
  const expiryCache = new Map();
  const lastCheck = new Map();

  async function api(path, { method = 'GET', body, idempotencyKey } = {}) {
    const key = secretKey(env);
    if (!key) throw Object.assign(Error('SilPay not configured'), { code: 'SILPAY_CONFIG' });
    const headers = { Authorization: `Bearer ${key}`, Accept: 'application/json' };
    if (body) headers['Content-Type'] = 'application/json';
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    const response = await fetchImpl(API + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25000),
    });
    let payload = null;
    try { payload = await response.json(); } catch { /* handled below */ }
    if (!response.ok || payload?.status !== true || !payload.data) {
      // Never log credentials or full upstream responses.
      throw Object.assign(Error(`SilPay API rejected request (${response.status})`), {
        code: payload?.code || 'SILPAY_HTTP', httpStatus: response.status,
      });
    }
    return payload.data;
  }

  async function initialize(req, res, kind) {
    const sendError = (status, message, extra = {}) => res.status(status).json({ success: false, message, ...extra });
    if (!silpayReady({ baseUrl, env })) return sendError(503, 'SilPay bai gama saitawa ba.');
    let payment;
    try {
      const user = req.webUser;
      const returnTo = req.body?.returnTo === 'app' ? 'app' : 'web';
      let amount, orderData, description;
      if (kind === 'FILM') {
        const filmId = Number(req.body?.filmId);
        if (!Number.isSafeInteger(filmId) || filmId <= 0) return sendError(400, 'Film ID bai dace ba.');
        const film = await prisma.film.findUnique({ where: { id: filmId } });
        if (!film || film.hiddenFromCatalog) return sendError(404, 'Ba a samu fim ba.');
        if (await prisma.webPurchase.findUnique({ where: { webUserId_filmId: { webUserId: user.id, filmId } } })) {
          return sendError(409, 'Ka riga ka sayi fim.', { alreadyPurchased: true });
        }
        amount = film.price;
        orderData = { filmId };
        description = film.title;
      } else {
        const plan = String(req.body?.plan || '').trim().toUpperCase();
        const allPlans = plans();
        if (!Object.hasOwn(allPlans, plan)) return sendError(400, 'Premium plan bai dace ba.');
        amount = allPlans[plan].amount;
        orderData = { plan };
        description = `Premium ${plan}`;
      }
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 21474836) return sendError(409, 'Farashin order bai dace ba.');
      const expectedKobo = toKobo(amount);
      if (!user?.phone) return sendError(400, 'Cika lambar waya a profile.');

      const reference = `SLP_${kind}_${crypto.randomBytes(16).toString('hex')}`;
      const token = crypto.randomBytes(32).toString('hex');
      const order = await prisma.$transaction(async tx => {
        const created = kind === 'FILM'
          ? await tx.webOrder.create({ data: { ...orderData, webUserId: user.id, amount, status: 'pending', paymentReference: reference } })
          : await tx.premiumOrder.create({ data: { ...orderData, webUserId: user.id, amount, status: 'pending', paymentReference: reference } });
        // RESERVING (never CREATING) so the Billstack account route cannot touch this row.
        payment = await tx.billstackPayment.create({ data: {
          orderReference: reference, kind, webUserId: user.id, expectedKobo, tokenHash: hash(token), returnTo, status: 'RESERVING',
        } });
        return created;
      });

      const { bankCode, expiresInSeconds } = settings(env);
      const body = {
        accountType: 'dynamic', bankCode,
        name: String(user.fullName || '').trim().slice(0, 100) || 'NIGFILM Customer',
        // SilPay requires an email for a new customer; NIGFILM accounts have none.
        email: `webuser${user.id}@nigfilm.app`,
        phoneNumber: String(user.phone),
        amount: String(amount),
        expiresInSeconds,
        externalReference: reference,
      };
      let data;
      try {
        data = await api('/virtual-accounts', { method: 'POST', body, idempotencyKey: reference });
      } catch (error) {
        // One retry with the same key and body is replay-safe (no second account).
        if (error?.httpStatus && error.httpStatus < 500 && error.httpStatus !== 429) throw error;
        data = await api('/virtual-accounts', { method: 'POST', body, idempotencyKey: reference });
      }
      const va = data?.virtualAccount;
      if (!va?.id || !/^\d{10}$/.test(String(va.accountNumber || '')) || !va.bankName ||
          String(va.type || '').toUpperCase() !== 'DYNAMIC' ||
          (va.amountMinor != null && Number(va.amountMinor) !== expectedKobo)) {
        throw Object.assign(Error('Incomplete SilPay account'), { code: 'SILPAY_SHAPE' });
      }
      await prisma.billstackPayment.update({ where: { id: payment.id }, data: {
        accountReference: String(va.id), accountNumber: String(va.accountNumber),
        accountName: String(va.accountName || va.displayName || 'NIGFILM'), bankName: String(va.bankName), status: 'PENDING',
      } });
      const expiresAt = parseSilpayDate(va.expiresAt);
      if (expiresAt) expiryCache.set(payment.id, expiresAt);
      return res.json({
        success: true, provider: 'silpay', reference,
        authorizationUrl: `${origin}/silpay/checkout/${token}`,
        order: { id: order.id, amount: order.amount, status: order.status },
        // Extra fields for newer clients; older apps ignore them.
        transfer: {
          bankName: String(va.bankName), accountNumber: String(va.accountNumber),
          accountName: String(va.accountName || va.displayName || 'NIGFILM'), amount,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null, description,
        },
      });
    } catch (error) {
      console.error('SILPAY INITIALIZE:', error?.code || error?.name || 'Error');
      if (payment) {
        // The customer never saw an account, so nobody can pay into it: close the order.
        await prisma.billstackPayment.update({ where: { id: payment.id }, data: { status: 'FAILED' } }).catch(() => {});
        const model = kind === 'FILM' ? prisma.webOrder : prisma.premiumOrder;
        await model.update({ where: { paymentReference: payment.orderReference }, data: { status: 'failed' } }).catch(() => {});
      }
      return sendError(502, 'An kasa samar da account na transfer. Sake gwadawa.');
    }
  }

  // Must be registered after Flutterwave (which loads the saved provider) and before Billstack/Paystack.
  for (const [path, kind] of paths) {
    app.post(path, (req, res, next) => {
      const selected = req.checkoutProvider ?? (env.WEB_PAYMENT_PROVIDER === 'silpay' ? 'silpay' : null);
      if (selected !== 'silpay') return next();
      res.set('Cache-Control', 'no-store');
      return requireWebUser(req, res, () => initialize(req, res, kind));
    });
  }

  const isSilpayPayment = payment => Boolean(payment && isSilpayReference(payment.orderReference));
  const findByToken = async token => {
    if (!/^[a-f0-9]{64}$/.test(String(token || ''))) return null;
    const payment = await prisma.billstackPayment.findUnique({ where: { tokenHash: hash(token) } });
    return isSilpayPayment(payment) ? payment : null;
  };

  async function markExpired(payment) {
    const updated = await prisma.billstackPayment.updateMany({
      where: { id: payment.id, status: 'PENDING' }, data: { status: 'EXPIRED' },
    });
    if (updated.count === 1) {
      const model = payment.kind === 'FILM' ? prisma.webOrder : prisma.premiumOrder;
      await model.updateMany({ where: { paymentReference: payment.orderReference, status: 'pending' }, data: { status: 'expired' } });
    }
  }

  // Authoritative check: reads the account and its collections from SilPay with our secret key.
  async function checkPayment(payment) {
    if (!payment.accountReference || !payment.accountNumber) return { status: payment.status };
    const va = await api(`/virtual-accounts/${encodeURIComponent(payment.accountReference)}`);
    if (String(va?.id) !== payment.accountReference || String(va?.accountNumber) !== payment.accountNumber) {
      throw Object.assign(Error('SilPay account mismatch'), { code: 'SILPAY_MISMATCH' });
    }
    const expiresAt = parseSilpayDate(va.expiresAt);
    if (expiresAt) expiryCache.set(payment.id, expiresAt);
    const transactions = Array.isArray(va.transactions) ? va.transactions : [];
    const paid = transactions.filter(t => paidStatuses.has(String(t?.status || '').toUpperCase()) &&
      t?.id && (t.currency == null || t.currency === 'NGN') && Number.isSafeInteger(Number(t.amountMinor)) && Number(t.amountMinor) > 0);
    for (const t of paid) {
      const amountKobo = Number(t.amountMinor);
      if (amountKobo > payment.expectedKobo) {
        console.warn('SILPAY OVERPAYMENT:', payment.orderReference, amountKobo - payment.expectedKobo);
      }
      // amount >= expected unlocks; less goes to REVIEW. Receipts make this idempotent per transaction.
      await fulfillVerifiedPayment(prisma, payment, `silpay:${t.id}`,
        amountKobo >= payment.expectedKobo ? payment.expectedKobo : amountKobo, expiry);
    }
    if (!paid.length) {
      const closed = closedAccountStatuses.has(String(va.status || '').toUpperCase()) ||
        transactions.some(t => failedTransactionStatuses.has(String(t?.status || '').toUpperCase())) ||
        (expiresAt && expiresAt + 5 * 60000 < Date.now());
      if (closed) await markExpired(payment);
    }
    const current = await prisma.billstackPayment.findUnique({ where: { id: payment.id } });
    return { status: current?.status || payment.status, expiresAt, paidFound: paid.length > 0 };
  }

  const expiryFor = payment => expiryCache.get(payment.id) ??
    new Date(payment.createdAt).getTime() + settings(env).expiresInSeconds * 1000;

  app.get('/silpay/status/:token', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      let payment = await findByToken(req.params.token);
      if (!payment) return res.status(404).json({ success: false });
      let status = payment.status;
      const now = Date.now();
      // Fallback for a delayed webhook: ask SilPay directly, at most every 10 seconds per payment.
      if (status === 'PENDING' && now - (lastCheck.get(payment.id) || 0) >= 10000) {
        lastCheck.set(payment.id, now);
        try { status = (await checkPayment(payment)).status; } catch (error) {
          console.error('SILPAY STATUS CHECK:', error?.code || error?.name || 'Error');
        }
      }
      return res.json({ success: true, status, expiresAt: new Date(expiryFor(payment)).toISOString() });
    } catch {
      return res.status(503).json({ success: false });
    }
  });

  app.get('/silpay/checkout/:token', async (req, res) => {
    res.set({ 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' });
    try {
      const payment = await findByToken(req.params.token);
      if (!payment) return res.status(404).type('html').send(page({ body: '<p>Ba a samu wannan payment ba.</p>' }));
      const returnUrl = payment.returnTo === 'app' ? appReturnUrl : webUrl;
      if (!payment.accountNumber) {
        return res.type('html').send(page({ body: `<p>Ba a samu account na wannan order ba. Koma NIGFILM ka sake danna Buy.</p><a class="btn" href="${esc(returnUrl)}">Komawa NIGFILM</a>` }));
      }
      if (payment.status === 'PENDING' && !expiryCache.has(payment.id)) {
        await checkPayment(payment).catch(() => {});
      }
      const nonce = crypto.randomBytes(16).toString('base64');
      res.set('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`);
      return res.type('html').send(checkoutPage({ payment, token: req.params.token, returnUrl, expiresAt: expiryFor(payment), nonce }));
    } catch {
      return res.status(503).type('html').send(page({ body: '<p>Shafin biyan kuɗi bai samu ba. Sake gwadawa.</p>' }));
    }
  });

  app.get('/silpay/webhook', (req, res) => res.json({ success: true, service: 'NIGFILM SilPay webhook' }));
  app.post('/silpay/webhook', async (req, res) => {
    if (!validSilpayWebhook(req.rawBody, req.headers, env.SILPAY_WEBHOOK_SECRET?.trim())) return res.sendStatus(401);
    const type = String(req.body?.event_type || req.body?.event || '');
    const data = req.body?.data || {};
    if (type === 'virtual_account.created') return res.sendStatus(200);
    try {
      const accountId = data.virtual_account?.id ?? data.virtualAccount?.id ?? data.virtualAccountId ?? data.virtual_account_id ??
        (type.startsWith('virtual_account.') ? data.id : null);
      const merchantReference = data.merchant_reference ?? data.merchantReference ?? data.external_reference ?? data.externalReference;
      let payment = null;
      if (typeof accountId === 'string' && accountId && accountId.length <= 128) {
        payment = await prisma.billstackPayment.findUnique({ where: { accountReference: accountId } });
      }
      if (!payment && isSilpayReference(merchantReference)) {
        payment = await prisma.billstackPayment.findUnique({ where: { orderReference: merchantReference } });
      }
      // Not a NIGFILM checkout (e.g. the business's static accounts): acknowledge.
      if (!isSilpayPayment(payment)) return res.sendStatus(200);
      const result = await checkPayment(payment);
      if ((type === 'transfer.received' || type === 'transaction.successful') &&
          !result.paidFound && result.status !== 'PAID' && result.status !== 'REVIEW') {
        // SilPay has not exposed the collection yet; ask for a retry.
        return res.sendStatus(503);
      }
      return res.sendStatus(200);
    } catch (error) {
      console.error('SILPAY WEBHOOK:', error?.code || error?.name || 'Error');
      return res.sendStatus(503);
    }
  });

  // Admin "recheck" for a pending SLP_ order (Film or Premium).
  async function recheckSilpay(reference) {
    if (!isSilpayReference(reference)) return { code: 400, success: false, message: 'Reference bai dace ba.' };
    const payment = await prisma.billstackPayment.findUnique({ where: { orderReference: reference } });
    if (!isSilpayPayment(payment)) return { code: 404, success: false, message: 'Ba a samu odar SilPay ba.' };
    if (payment.status === 'PAID') return { code: 200, success: true, status: 'paid', message: 'An riga an tabbatar da wannan odar.' };
    const result = await checkPayment(payment);
    if (result.status === 'PAID') return { code: 200, success: true, status: 'paid', message: 'An tabbatar an biya. Mai saya zai ga abin da ya saya.' };
    if (result.status === 'REVIEW') return { code: 409, success: false, message: 'Adadin kuɗin bai kai farashin ba. Ana bukatar dubawa.' };
    return { code: 200, success: true, status: 'unconfirmed', message: 'SilPay bai tabbatar da biyan kuɗi ba. Ba a buɗe ba.' };
  }

  return { recheckSilpay };
}

const icons = {
  bank: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10l9-6 9 6"/><path d="M5 10v8M9 10v8M15 10v8M19 10v8"/><path d="M3 20h18"/></svg>',
  copy: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  clock: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="56" height="56" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M7 12.5l3.2 3.2L17 9"/></svg>',
  alert: '<svg viewBox="0 0 24 24" width="56" height="56" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 17h.01"/></svg>',
};

const styles = `*{box-sizing:border-box}body{margin:0;background:#080808;color:#fff;font:16px/1.5 Arial,Helvetica,sans-serif;padding:12px}
main{max-width:440px;margin:12px auto;padding:20px;background:#151515;border:1px solid #2a2a2a;border-radius:18px}
h1{color:#d4af37;font-size:22px;margin:0 0 4px;letter-spacing:1px}.muted{color:#a8a8a8;font-size:14px}
.amount{font-size:34px;font-weight:800;margin:10px 0 4px;color:#fff}.row{display:flex;align-items:center;gap:10px;color:#d4af37}
.box{background:#0d0d0d;border:1px solid #3a3220;border-radius:14px;padding:16px;margin:16px 0;overflow:hidden}
@media (max-width:380px){.acct button.copy{width:100%}}
.label{color:#a8a8a8;font-size:13px;margin-top:10px}.value{font-size:17px;font-weight:600}
.acct{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:4px}.acct strong{min-width:0;font-size:clamp(22px,7.2vw,30px);letter-spacing:1.5px;font-variant-numeric:tabular-nums;word-break:break-all}
button.copy{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;background:#d4af37;color:#111;border:0;border-radius:10px;padding:10px 12px;font:inherit;font-weight:700}
.timer{display:flex;align-items:center;gap:8px;color:#d4af37;font-weight:700}.status{display:flex;align-items:center;gap:10px;margin:14px 0}
.spin{width:18px;height:18px;border:3px solid #333;border-top-color:#d4af37;border-radius:50%;animation:s 1s linear infinite}@keyframes s{to{transform:rotate(360deg)}}
.btn{display:block;text-align:center;background:#d4af37;color:#111;padding:14px;border-radius:12px;text-decoration:none;font-weight:700;margin-top:12px}
.done{text-align:center;color:#4ade80}.bad{text-align:center;color:#f87171}[hidden]{display:none!important}`;

function page({ body }) {
  return `<!doctype html><html lang="ha"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NIGFILM payment</title><style>${styles}</style></head><body><main><h1>NIGFILM</h1>${body}</main></body></html>`;
}

function checkoutPage({ payment, token, returnUrl, expiresAt, nonce }) {
  const naira = (payment.expectedKobo / 100).toLocaleString('en-NG', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const state = payment.status;
  const body = `
<div id="pay"${state === 'PENDING' ? '' : ' hidden'}>
  <p class="muted">Tura daidai wannan kuɗi zuwa account ɗin da ke ƙasa:</p>
  <div class="amount">NGN ${esc(naira)}</div>
  <div class="box">
    <div class="row">${icons.bank}<span class="value">${esc(payment.bankName)}</span></div>
    <div class="label">Account number</div>
    <div class="acct"><strong id="acct">${esc(payment.accountNumber)}</strong><button class="copy" id="copy" type="button">${icons.copy}<span>Kwafa</span></button></div>
    <div class="label">Sunan account</div><div class="value">${esc(payment.accountName)}</div>
    <div class="label">Adadi</div><div class="value">NGN ${esc(naira)}</div>
  </div>
  <div class="timer">${icons.clock}<span>Account zai ƙare cikin <span id="left">--:--</span></span></div>
  <div class="status"><span class="spin"></span><span id="msg">Ana jiran transfer ɗinka. Za a buɗe kai tsaye idan kuɗi ya shigo.</span></div>
  <p class="muted">Wannan account na wannan order ne kawai, kuma sau ɗaya ake amfani da shi. Kada ka sake biya idan ka riga ka tura kuɗi.</p>
</div>
<div id="paid" class="done"${state === 'PAID' ? '' : ' hidden'}>${icons.check}<p>An tabbatar da biyan kuɗi. An buɗe maka.</p></div>
<div id="review" class="bad"${state === 'REVIEW' ? '' : ' hidden'}>${icons.alert}<p>Kuɗin da aka tura bai kai farashin ba. Tuntuɓi customer care da reference: ${esc(payment.orderReference)}. Kada ka sake biya.</p></div>
<div id="expired" class="bad"${['EXPIRED', 'FAILED'].includes(state) ? '' : ' hidden'}>${icons.alert}<p>Wannan account ya ƙare. Idan ba ka tura kuɗi ba, koma NIGFILM ka sake danna Buy. Idan ka riga ka tura, tuntuɓi customer care da reference: ${esc(payment.orderReference)}.</p></div>
<a class="btn" id="back" href="${esc(returnUrl)}">Komawa NIGFILM</a>`;
  const script = `<script nonce="${nonce}">(function(){
var expires=${Number(expiresAt) || 0},back=${JSON.stringify(returnUrl)},state=${JSON.stringify(state)};
var $=function(id){return document.getElementById(id)};
function show(s){state=s;$('pay').hidden=s!=='PENDING';$('paid').hidden=s!=='PAID';$('review').hidden=s!=='REVIEW';$('expired').hidden=!(s==='EXPIRED'||s==='FAILED');
 if(s==='PAID'){setTimeout(function(){location.href=back},2500)}}
var c=$('copy');if(c)c.addEventListener('click',function(){var t=$('acct').textContent;function ok(){c.lastChild.textContent='An kwafa'}
 if(navigator.clipboard)navigator.clipboard.writeText(t).then(ok,function(){});else{var r=document.createRange();r.selectNode($('acct'));getSelection().removeAllRanges();getSelection().addRange(r);try{document.execCommand('copy');ok()}catch(e){}}});
function tick(){var ms=expires-Date.now();if(ms<0)ms=0;var m=Math.floor(ms/60000),s=Math.floor(ms%60000/1000);$('left').textContent=(m<10?'0':'')+m+':'+(s<10?'0':'')+s;
 if(ms===0&&state==='PENDING')$('msg').textContent='Lokaci ya ƙare. Idan ka riga ka tura kuɗi, jira kaɗan, ana duba.'}
if(state==='PENDING'){tick();setInterval(tick,1000)}
function poll(){if(state!=='PENDING')return;fetch('/silpay/status/${token}',{cache:'no-store'}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(d){
 if(d.expiresAt){var e=Date.parse(d.expiresAt);if(e)expires=e}if(d.status&&d.status!=='PENDING'&&d.status!=='RESERVING')show(d.status)}).catch(function(){}).then(function(){if(state==='PENDING')setTimeout(poll,5000)})}
setTimeout(poll,3000);if(state==='PAID')show('PAID');})();</script>`;
  return page({ body: body + script });
}
