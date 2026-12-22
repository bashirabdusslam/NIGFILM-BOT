import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { registerManualPayments, AUTO_NOTE, EXPIRED_NOTE } from '../handlers/manualPayments.js';
import { createSilpayApi, registerSilpay } from '../handlers/silpay.js';

const env = { SILPAY_SECRET_KEY: 'sk_live_example', SILPAY_WEBHOOK_SECRET: 'whsec_x', MANUAL_SILPAY: 'on' };
const matches = (row, where = {}) => Object.entries(where).every(([k, v]) =>
  v && typeof v === 'object' && Array.isArray(v.in) ? v.in.includes(row[k]) : row[k] === v);

function fakePrisma() {
  const db = { manualAccessRequest: [], billstackPayment: [], billstackReceipt: [], webPurchase: [], webOrder: [],
    premiumOrder: [], premiumSubscription: [] };
  let seq = 0;
  const table = name => ({
    async create({ data }) { const defaults = name === 'manualAccessRequest' ? { status: 'PENDING_PAYMENT', source: 'USER', reviewedBy: null, reviewNote: null } : {};
      const row = { id: data.id ?? ++seq, createdAt: new Date(), ...defaults, ...data }; db[name].push(row); return { ...row }; },
    async findUnique({ where }) {
      if (where.webUserId_filmId) return db[name].find(r => r.webUserId === where.webUserId_filmId.webUserId && r.filmId === where.webUserId_filmId.filmId) ?? null;
      const [k, v] = Object.entries(where)[0];
      const row = v == null ? null : db[name].find(r => r[k] === v);
      return row ? { ...row } : null;
    },
    async findFirst({ where }) { const rows = db[name].filter(r => matches(r, where)); return rows.length ? { ...rows.at(-1) } : null; },
    async findMany({ where } = {}) { return db[name].filter(r => matches(r, where)).map(r => ({ ...r })).reverse(); },
    async count({ where }) { return db[name].filter(r => matches(r, where)).length; },
    async update({ where, data }) { const [k, v] = Object.entries(where)[0]; const r = db[name].find(x => x[k] === v); Object.assign(r, data); return { ...r }; },
    async updateMany({ where, data }) { const rows = db[name].filter(r => matches(r, where)); rows.forEach(r => Object.assign(r, data)); return { count: rows.length }; },
  });
  const prisma = {
    ...Object.fromEntries(Object.keys(db).map(n => [n, table(n)])),
    webUser: { async findUnique({ where }) { return { id: where.id }; } },
    film: { async findUnique({ where }) { return where.id === 7 ? { id: 7, title: 'Test', price: 500 } : null; } },
    manualPaymentSettings: { async findUnique() { return { id: 1, enabled: true, bankName: 'Opay', accountName: 'Admin', accountNumber: '8100000000', instructions: 'Tura' }; } },
    async $queryRaw() { return []; },
    async $transaction(fn) { return fn(prisma); },
  };
  return { prisma, db };
}

function harness({ fetchImpl, silpayEnv = env }) {
  const routes = new Map();
  const app = Object.fromEntries(['get', 'post', 'put'].map(m => [m, (path, ...h) => routes.set(m + path, [...(routes.get(m + path) || []), ...h])]));
  const { prisma, db } = fakePrisma();
  const requireWebUser = (req, res, next) => { req.webUser = { id: 3, fullName: 'Ada Obi', phone: '08012345678' }; return next(); };
  const manual = registerManualPayments({
    app, prisma, requireWebUser, requireAdmin: (req, res, next) => { req.webUser = { id: 1 }; return next(); },
    plans: () => ({ MONTHLY: { name: 'Monthly', amount: 1500, durationDays: 30 } }),
    silpay: { ready: () => true, api: createSilpayApi({ env: silpayEnv, fetchImpl }), env: silpayEnv },
  });
  registerSilpay({
    app, prisma, env: silpayEnv, fetchImpl, requireWebUser, checkManualPayment: p => manual.checkSilpayManual(p),
    plans: () => ({}), expiry: () => new Date(), baseUrl: 'https://api.nigfilm.test', webUrl: 'https://nigfilm.test/',
  });
  const call = async (key, req = {}) => {
    const out = { status: 200 };
    const res = { status(c) { out.status = c; return this; }, set() { return this; }, type() { return this; },
      json(b) { out.body = b; return this; }, send(b) { out.body = b; return this; }, sendStatus(c) { out.status = c; return this; } };
    const chain = routes.get(key); let i = 0;
    const request = { headers: {}, params: {}, query: {}, ...req };
    const next = async () => { const h = chain[i++]; if (h) await h(request, res, next); };
    await next();
    return out;
  };
  return { call, db };
}

function silpayFake({ amountMinor = 50000 } = {}) {
  const state = { txs: [], posts: [], gets: 0, accountStatus: 'ACTIVE', expiresAt: 'Tue 2099-12-22 3:08 PM WAT (UTC+01:00)' };
  state.fetchImpl = async (url, opts) => {
    const va = { id: 'va_m1', accountNumber: '6905000077', accountName: 'NIGFILM-Ada Obi', bankName: '9PSB', type: 'DYNAMIC', amountMinor, status: state.accountStatus, expiresAt: state.expiresAt };
    if (opts.method === 'POST') { state.posts.push(opts); return { ok: true, status: 201, json: async () => ({ status: true, data: { virtualAccount: va } }) }; }
    state.gets++;
    return { ok: true, status: 200, json: async () => ({ status: true, data: { ...va, transactions: state.txs } }) };
  };
  return state;
}

const webhook = (call, data = { id: 'txn_1', virtual_account: { id: 'va_m1' } }) => {
  const payload = Buffer.from(JSON.stringify({ event_type: 'transfer.received', data }));
  const sig = createHmac('sha256', 'whsec_x').update(payload).digest('hex');
  return call('post/silpay/webhook', { rawBody: payload, body: JSON.parse(payload), headers: { 'x-paygateway-signature': sig } });
};
const key = n => `00000000-0000-4000-8000-00000000000${n}`;

test('Manual transfer gets its own SilPay account and the webhook approves it exactly once', async () => {
  const sp = silpayFake();
  const { call, db } = harness({ fetchImpl: sp.fetchImpl });
  const created = await call('post/api/manual-payment/requests', { body: { kind: 'FILM', filmId: 7, requestKey: key(1) } });
  const r = created.body.request;
  assert.equal(created.body.success, true);
  assert.equal(r.auto, true);
  assert.equal(r.status, 'PENDING_PAYMENT');
  assert.equal(r.accountNumber, '6905000077');
  assert.equal(r.bankName, '9PSB');
  assert.match(r.instructions, /Ba sai ka cika fom ba/);
  assert.equal(sp.posts[0].headers['Idempotency-Key'], r.reference);
  assert.equal(JSON.parse(sp.posts[0].body).amount, '500');
  assert.equal(db.billstackPayment[0].kind, 'MANUAL');
  assert.equal(db.billstackPayment[0].accountReference, 'va_m1');

  // Same product again reuses the same request and account.
  const again = await call('post/api/manual-payment/requests', { body: { kind: 'FILM', filmId: 7, requestKey: key(2) } });
  assert.equal(again.body.request.id, r.id);
  assert.equal(sp.posts.length, 1);

  // Not yet visible at SilPay: retry, no unlock.
  assert.equal((await webhook(call)).status, 503);
  assert.equal(db.webPurchase.length, 0);
  sp.txs = [{ id: 'txn_1', amountMinor: 50000, currency: 'NGN', status: 'SUCCESSFUL' }];
  assert.equal((await webhook(call)).status, 200);
  assert.equal((await webhook(call)).status, 200);
  assert.equal(db.webPurchase.length, 1);
  assert.equal(db.webOrder.length, 1);
  const row = db.manualAccessRequest[0];
  assert.equal(row.status, 'APPROVED');
  assert.equal(row.reviewNote, AUTO_NOTE);
  assert.equal(row.reviewedBy, null);
  assert.equal(row.verifiedTransferReference, 'silpay:txn_1');
  assert.equal(db.billstackPayment[0].status, 'PAID');
  assert.equal(db.billstackReceipt.length, 1);

  // What the installed app polls.
  const list = await call('get/api/manual-payment/requests');
  assert.equal(list.body.requests[0].status, 'APPROVED');
  assert.equal(list.body.requests[0].autoApproved, true);
  // Admin approve afterwards cannot double-grant.
  await call('post/api/admin/manual-payment/requests/:id/:action', { params: { id: r.id, action: 'approve' }, body: { confirmed: true, verifiedTransferReference: 'abc123' } });
  assert.equal(db.webPurchase.length, 1);
});

test('Polling fallback approves Premium without a webhook, at most one SilPay read per 10 seconds', async () => {
  const sp = silpayFake({ amountMinor: 150000 });
  const { call, db } = harness({ fetchImpl: sp.fetchImpl });
  const created = await call('post/api/manual-payment/requests', { body: { kind: 'PREMIUM', plan: 'MONTHLY', requestKey: key(3) } });
  assert.equal(created.body.request.auto, true);
  sp.txs = [{ id: 'txn_p', amountMinor: 150000, currency: 'NGN', status: 'SUCCESS' }];
  const first = await call('get/api/manual-payment/requests');
  assert.equal(first.body.requests[0].status, 'APPROVED');
  await call('get/api/manual-payment/requests');
  assert.equal(sp.gets, 1);
  assert.equal(db.premiumSubscription.length, 1);
  assert.equal(db.premiumOrder.length, 1);
});

test('Underpayment is left for the admin, not approved', async () => {
  const sp = silpayFake();
  const { call, db } = harness({ fetchImpl: sp.fetchImpl });
  await call('post/api/manual-payment/requests', { body: { kind: 'FILM', filmId: 7, requestKey: key(4) } });
  sp.txs = [{ id: 'txn_low', amountMinor: 30000, currency: 'NGN', status: 'SUCCESSFUL' }];
  assert.equal((await webhook(call, { id: 'txn_low', virtual_account: { id: 'va_m1' } })).status, 200);
  assert.equal(db.webPurchase.length, 0);
  assert.equal(db.manualAccessRequest[0].status, 'SUBMITTED');
  assert.match(db.manualAccessRequest[0].reviewNote, /bai kai NGN 500/);
  assert.equal(db.billstackPayment[0].status, 'REVIEW');
  // The admin can still approve it by hand.
  const approved = await call('post/api/admin/manual-payment/requests/:id/:action', {
    params: { id: db.manualAccessRequest[0].id, action: 'approve' }, body: { confirmed: true, verifiedTransferReference: 'BANK123' } });
  assert.equal(approved.body.request.status, 'APPROVED');
  assert.equal(db.webPurchase.length, 1);
});

test('If SilPay fails the request falls back to the admin account and manual approval', async () => {
  const fetchImpl = async () => ({ ok: false, status: 500, json: async () => ({ status: false }) });
  const { call, db } = harness({ fetchImpl });
  const created = await call('post/api/manual-payment/requests', { body: { kind: 'FILM', filmId: 7, requestKey: key(5) } });
  const r = created.body.request;
  assert.equal(created.body.success, true);
  assert.equal(r.auto, false);
  assert.equal(r.accountNumber, '8100000000');
  assert.equal(db.billstackPayment.length, 0);
  await call('post/api/manual-payment/requests/:id/submit', { params: { id: r.id }, body: { payerName: 'Ada', transferReference: 'REF123' } });
  const approved = await call('post/api/admin/manual-payment/requests/:id/:action', { params: { id: r.id, action: 'approve' }, body: { confirmed: true, verifiedTransferReference: 'REF123' } });
  assert.equal(approved.body.request.status, 'APPROVED');
  assert.equal(db.webPurchase.length, 1);
});

test('An expired SilPay account with no money is closed and the next tap gets a fresh account', async () => {
  const sp = silpayFake();
  sp.expiresAt = 'Tue 2020-12-22 3:08 PM WAT (UTC+01:00)';
  const { call, db } = harness({ fetchImpl: sp.fetchImpl });
  await call('post/api/manual-payment/requests', { body: { kind: 'FILM', filmId: 7, requestKey: key(6) } });
  const list = await call('get/api/manual-payment/requests');
  assert.equal(list.body.requests[0].status, 'REJECTED');
  assert.equal(list.body.requests[0].reviewNote, EXPIRED_NOTE);
  assert.equal(db.billstackPayment[0].status, 'EXPIRED');
  sp.expiresAt = 'Tue 2099-12-22 3:08 PM WAT (UTC+01:00)';
  const again = await call('post/api/manual-payment/requests', { body: { kind: 'FILM', filmId: 7, requestKey: key(7) } });
  assert.equal(again.body.request.status, 'PENDING_PAYMENT');
  assert.equal(db.manualAccessRequest.length, 2);
  assert.equal(sp.posts.length, 2);
});
