import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queueCommentReplyPush } from '../handlers/pushNotifications.js';
import { registerFilmComments } from '../handlers/filmComments.js';

function pushPrisma({ devices = [5] } = {}) {
  const created = [];
  return { created,
    pushDevice: { findFirst: async () => (devices.length ? { id: Math.max(...devices) } : null), count: async () => devices.length },
    pushCampaign: { create: async ({ data }) => { created.push(data); return data; } } };
}

test('reply push goes only to the parent author with short body', async () => {
  const prisma = pushPrisma();
  const r = await queueCommentReplyPush({ prisma, filmId: 383, commentId: 77, recipientUserId: 12, replierUserId: 34,
    replierName: 'Musa A.', body: 'x'.repeat(200), isConfigured: () => true });
  assert.equal(r.status, 'queued');
  const c = prisma.created[0];
  assert.equal(c.id, 'comment-reply:383:77');
  assert.equal(c.targetUserId, 12);
  assert.equal(c.title, 'Musa A. ya ba ka amsa');
  assert.ok(c.body.length <= 80);
});

test('no push to self, no push without devices, never throws', async () => {
  const prisma = pushPrisma();
  const base = { filmId: 1, commentId: 2, replierName: 'A', body: 'hi', isConfigured: () => true };
  assert.equal((await queueCommentReplyPush({ ...base, prisma, recipientUserId: 9, replierUserId: 9 })).status, 'self');
  assert.equal((await queueCommentReplyPush({ ...base, prisma: pushPrisma({ devices: [] }), recipientUserId: 9, replierUserId: 1 })).status, 'noDevices');
  const broken = { pushDevice: { findFirst: async () => { throw new Error('db down'); } } };
  assert.equal((await queueCommentReplyPush({ ...base, prisma: broken, recipientUserId: 9, replierUserId: 1 })).status, 'error');
  assert.equal(prisma.created.length, 0);
});

function setup(notifyReply, replier) {
  const routes = {};
  const app = { get: () => {}, delete: () => {}, post: (path, _mw, handler) => { routes[path] = handler; } };
  const prisma = {
    $executeRawUnsafe: async () => {},
    film: { findUnique: async () => ({ id: 383 }) },
    $queryRaw: async (strings) => (strings.join('').includes('INSERT')
      ? [{ id: 900, authorName: 'Musa', body: 'Na gode', parentId: 50, replyToName: 'Aisha', createdAt: new Date() }]
      : [{ id: 50, parentId: null, authorName: 'Aisha', userId: 12 }]),
  };
  registerFilmComments({ app, prisma, requireWebUser: () => {}, notifyReply });
  const handler = routes['/api/films/:id/comments'];
  return async () => {
    let out; const res = { set() { return this; }, setHeader() {}, status() { return this; }, json(v) { out = v; return v; } };
    await handler({ params: { id: '383' }, body: { body: 'Na gode sosai', replyTo: 50 }, webUser: { id: replier, fullName: 'Musa Ali' } }, res);
    await new Promise((r) => setImmediate(r));
    return out;
  };
}

test('posting a reply notifies the parent author; a failing push does not fail the save', async () => {
  const calls = [];
  const out = await setup(async (a) => { calls.push(a); throw new Error('fcm down'); }, 34)();
  assert.equal(out.success, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].recipientUserId, 12);
  assert.equal(calls[0].filmId, 383);
  assert.equal(calls[0].commentId, 900);
});

test('replying to your own comment sends nothing', async () => {
  const calls = [];
  const out = await setup(async (a) => { calls.push(a); }, 12)();
  assert.equal(out.success, true);
  assert.equal(calls.length, 0);
});
