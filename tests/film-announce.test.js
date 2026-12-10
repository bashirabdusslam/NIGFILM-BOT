import { test } from 'node:test';
import assert from 'node:assert/strict';
import { announceFilmIfReady, checkRecentFilmsOnce, POSTER_GRACE_MS } from '../handlers/filmAnnounce.js';
import { queuePublishedFilmPush } from '../handlers/pushNotifications.js';
import { uploadPosterToTelegram, telegramErrorText } from '../handlers/filmFromLink.js';

const NOW = Date.parse('2026-12-10T23:00:00Z');
const film = (o = {}) => ({ id: 383, title: 'TSAWAR DAJI', hiddenFromCatalog: false, bunnyVideoId: 'v', webVideoUrl: null,
  posterFileId: 'p', posterUrl: null, createdAt: new Date(NOW - 60_000), ...o });

function fakePrisma() {
  const campaigns = new Map();
  return {
    campaigns,
    pushCampaign: {
      findUnique: async ({ where }) => campaigns.get(where.id) || null,
      create: async ({ data }) => {
        if (campaigns.has(data.id)) throw Object.assign(new Error('dup'), { code: 'P2002' });
        campaigns.set(data.id, { ...data, status: 'QUEUED', accepted: 0, failed: 0 });
        return data;
      },
    },
    pushDevice: { findFirst: async () => ({ id: 9 }), count: async () => 3 },
  };
}

test('new playable film is announced exactly once with the new text', async () => {
  const prisma = fakePrisma();
  const queue = (args) => queuePublishedFilmPush({ ...args, isReady: async () => true, isConfigured: () => true });
  const first = await announceFilmIfReady({ prisma, film: film(), baseUrl: 'https://api.example.com', now: NOW, queue });
  assert.equal(first.status, 'queued');
  const c = prisma.campaigns.get('film-public:383');
  assert.equal(c.title, 'Sabon Film 🎬');
  assert.equal(c.body, 'TSAWAR DAJI ya shigo NIGFILM yanzu. Kalli yanzu!');
  assert.equal(c.imageUrl, 'https://api.example.com/api/films/383/poster');
  const second = await announceFilmIfReady({ prisma, film: film(), baseUrl: 'https://api.example.com', now: NOW, queue });
  assert.equal(second.status, 'alreadyQueued');
  assert.equal(prisma.campaigns.size, 1);
});

test('hidden, old, not-ready and poster-less (within grace) films are not announced', async () => {
  const queue = async () => { throw new Error('should not queue'); };
  const p = fakePrisma();
  assert.equal((await announceFilmIfReady({ prisma: p, film: film({ hiddenFromCatalog: true }), now: NOW, queue })).status, 'hidden');
  assert.equal((await announceFilmIfReady({ prisma: p, film: film({ createdAt: new Date(NOW - 49 * 3600_000) }), now: NOW, queue })).status, 'tooOld');
  assert.equal((await announceFilmIfReady({ prisma: p, film: film({ bunnyVideoId: null }), now: NOW, queue })).status, 'notReady');
  assert.equal((await announceFilmIfReady({ prisma: p, film: film({ posterFileId: null }), now: NOW, queue })).status, 'waitingPoster');
  const late = film({ posterFileId: null, createdAt: new Date(NOW - POSTER_GRACE_MS - 1) });
  const r = await announceFilmIfReady({ prisma: p, film: late, now: NOW, queue: async () => ({ status: 'queued' }) });
  assert.equal(r.status, 'queued');
});

test('background check skips films that already have a campaign', async () => {
  const seen = [];
  const prisma = { film: { findMany: async () => [film({ id: 1 }), film({ id: 2 })] } };
  const out = await checkRecentFilmsOnce({ prisma, now: NOW,
    readCampaign: async (_p, id) => (id === 1 ? { status: 'FINISHED' } : null),
    announce: async ({ film: f }) => { seen.push(f.id); return { status: 'queued' }; } });
  assert.deepEqual(seen, [2]);
  assert.deepEqual(out, [{ filmId: 2, status: 'queued' }]);
});

test('poster upload retries over a fresh connection after "socket hang up"', async () => {
  const telegram = { token: '123:ABC', options: { apiRoot: 'https://api.telegram.org' },
    sendPhoto: async (_c, input) => { assert.equal(input.filename, 'poster.jpg'); throw new Error('request to https://api.telegram.org/bot123:ABC/sendPhoto failed, reason: socket hang up'); } };
  let called = 0;
  const fetcher = async (url, opts) => { called++; assert.ok(url.endsWith('/sendPhoto')); assert.ok(opts.body instanceof FormData);
    return { ok: true, status: 200, json: async () => ({ ok: true, result: { photo: [{ file_id: 'small' }, { file_id: 'big' }] } }) }; };
  const id = await uploadPosterToTelegram({ telegram, chatId: 1, bytes: Buffer.from([0xff, 0xd8, 0xff, 0]), mime: 'image/jpeg', caption: 'x', fetcher });
  assert.equal(id, 'big');
  assert.equal(called, 1);
});

test('telegram error text never leaks the bot token', () => {
  assert.equal(telegramErrorText(new Error('request to https://api.telegram.org/bot123:ABC-x_y/sendPhoto failed')).includes('ABC'), false);
  assert.equal(telegramErrorText({ response: { error_code: 400, description: 'Bad Request: chat not found' } }), '400 Bad Request: chat not found');
});
