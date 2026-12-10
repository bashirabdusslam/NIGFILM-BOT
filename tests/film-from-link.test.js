import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bunnyFetchFromUrl, cleanVideoUrl, parseNewFilm, buildWebVideoUrl } from '../handlers/filmFromLink.js';

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const GUID = '0f8fad5b-d9cb-469f-a165-70867728950e';

test('cleanVideoUrl accepts http(s) links only', () => {
  assert.equal(cleanVideoUrl(' https://cdn.example.com/a.mp4?sig=1 '), 'https://cdn.example.com/a.mp4?sig=1');
  assert.equal(cleanVideoUrl('ftp://x/a.mp4'), null);
  assert.equal(cleanVideoUrl('not a url'), null);
  assert.equal(cleanVideoUrl(''), null);
});

test('bunnyFetchFromUrl posts url+title and uses guid from response', async () => {
  const calls = [];
  const fetcher = async (url, options) => { calls.push({ url, options }); return json(200, { success: true, id: GUID }); };
  const guid = await bunnyFetchFromUrl({ libraryId: '123', apiKey: 'k', url: 'https://x/a.mp4', title: 'Film', fetcher });
  assert.equal(guid, GUID);
  assert.equal(calls[0].url, 'https://video.bunnycdn.com/library/123/videos/fetch');
  assert.equal(calls[0].options.headers.AccessKey, 'k');
  const body = JSON.parse(calls[0].options.body);
  assert.equal(body.url, 'https://x/a.mp4');
  assert.match(body.title, /^Film \[nf/);
});

test('bunnyFetchFromUrl finds the guid by title tag when response lacks it', async () => {
  let tag;
  const fetcher = async (url, options) => {
    if (options?.method === 'POST') { tag = JSON.parse(options.body).title.match(/\[(nf\w+)\]/)[1]; return json(200, { success: true, statusCode: 200 }); }
    assert.ok(url.includes(encodeURIComponent(tag)));
    return json(200, { items: [{ guid: GUID, title: `Film [${tag}]` }] });
  };
  assert.equal(await bunnyFetchFromUrl({ libraryId: '1', apiKey: 'k', url: 'https://x/a.mp4', title: 'Film', fetcher, wait: async () => {} }), GUID);
});

test('bunnyFetchFromUrl throws a Hausa error when Bunny refuses', async () => {
  const fetcher = async () => json(400, { success: false, message: 'bad url' });
  await assert.rejects(bunnyFetchFromUrl({ libraryId: '1', apiKey: 'k', url: 'https://x', title: 't', fetcher }), /Bunny ya ƙi/);
});

test('parseNewFilm validates and maps genre/studio', async () => {
  const prisma = { studio: { findFirst: async () => ({ id: 7, active: true }), findUnique: async () => null } };
  const ok = await parseNewFilm({ title: 'A', description: 'B', genre: 'Hausa', price: 300, studio: 'Kannywood' }, prisma);
  assert.deepEqual(ok.data, { title: 'A', description: 'B', category: 'Hausa', studioId: 7, price: 300, featured: false, hiddenFromCatalog: false, posterUrl: null });
  assert.match((await parseNewFilm({ title: 'A', description: 'B', genre: 'H', price: -1 }, prisma)).error, /price/);
  assert.equal((await parseNewFilm({ title: 'A', description: 'B', genre: 'H', price: 1, studioId: 9 }, prisma)).status, 404);
  assert.equal(buildWebVideoUrl('1', GUID), `https://player.mediadelivery.net/embed/1/${GUID}`);
});
