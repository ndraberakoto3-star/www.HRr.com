import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { Store } from '../server/store.js';

let server;
let base;

before(async () => {
  delete process.env.LLM_API_KEY;
  delete process.env.AIRTEL_MONEY_CLIENT_ID;
  delete process.env.AIRTEL_MONEY_CLIENT_SECRET;

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'allinone-test-'));
  const store = await new Store(path.join(dir, 'db.json')).init();
  const app = createApp({ store });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function call(method, pathname, body) {
  const res = await fetch(base + pathname, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

test('la page HTML ALLINONE est servie', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /ALLINONE/);
  assert.match(html, /AI Assistant/);
});

test('/api/health expose les états IA, traduction et paiement', async () => {
  const { status, data } = await call('GET', '/api/health');
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.ai.configured, false);
  assert.equal(data.translate.provider, 'mymemory');
  assert.equal(data.payments.configured, false);
  assert.equal(data.payments.amount, 10000);
});

test('publications : création, like et validation', async () => {
  const initial = await call('GET', '/api/posts');
  assert.equal(initial.status, 200);
  assert.ok(initial.data.posts.some((post) => post.id === 'seed-welcome'));

  const created = await call('POST', '/api/posts', { author: 'Fanja', text: 'Mon premier post' });
  assert.equal(created.status, 201);
  assert.equal(created.data.post.author, 'Fanja');

  const id = created.data.post.id;
  const liked = await call('POST', `/api/posts/${id}/like`, {});
  assert.equal(liked.status, 200);
  assert.equal(liked.data.post.likes, 1);

  const listed = await call('GET', '/api/posts');
  assert.equal(listed.data.posts[0].id, id, 'le fil est trié du plus récent au plus ancien');

  const empty = await call('POST', '/api/posts', { author: 'Fanja', text: '   ' });
  assert.equal(empty.status, 400);

  const missing = await call('POST', '/api/posts/inconnu/like', {});
  assert.equal(missing.status, 404);
});

test('notes : création, cochage, suppression, isolées par utilisateur', async () => {
  const created = await call('POST', '/api/notes', { owner: 'Fanja', text: 'Réviser le vocabulaire' });
  assert.equal(created.status, 201);
  const id = created.data.note.id;

  const other = await call('GET', '/api/notes?owner=Rina');
  assert.equal(other.data.notes.length, 0);

  const done = await call('PATCH', `/api/notes/${id}`, { owner: 'Fanja', done: true });
  assert.equal(done.status, 200);
  assert.equal(done.data.note.done, true);

  const listed = await call('GET', '/api/notes?owner=Fanja');
  assert.equal(listed.data.notes.length, 1);

  const removed = await call('DELETE', `/api/notes/${id}?owner=Fanja`, undefined);
  assert.equal(removed.status, 200);

  const after = await call('GET', '/api/notes?owner=Fanja');
  assert.equal(after.data.notes.length, 0);
});

test('messagerie : échange entre deux utilisateurs', async () => {
  const sent = await call('POST', '/api/messages', { from: 'Fanja', to: 'Rina', text: 'Salut !' });
  assert.equal(sent.status, 201);

  const reply = await call('POST', '/api/messages', { from: 'Rina', to: 'Fanja', text: 'Bonjour' });
  assert.equal(reply.status, 201);

  const conversation = await call('GET', '/api/messages?user=Fanja&with=Rina');
  assert.equal(conversation.status, 200);
  assert.equal(conversation.data.messages.length, 2);
  assert.equal(conversation.data.messages[0].text, 'Salut !');

  const self = await call('POST', '/api/messages', { from: 'Fanja', to: 'Fanja', text: 'moi' });
  assert.equal(self.status, 400);
});

test('profil : premium faux par défaut et statistiques', async () => {
  const created = await call('POST', '/api/profile', { name: 'Fanja' });
  assert.equal(created.status, 200);
  assert.equal(created.data.profile.premium, false);
  assert.equal(created.data.profile.stats.posts, 1);
  assert.equal(created.data.profile.stats.messages, 1, 'seuls les messages envoyés par Fanja sont comptés');

  const fetched = await call('GET', '/api/profile?name=Fanja');
  assert.equal(fetched.data.profile.name, 'Fanja');
});

test("assistant IA : refuse proprement sans clé configurée", async () => {
  const { status, data } = await call('POST', '/api/ai/ask', { question: 'Bonjour ?' });
  assert.equal(status, 503);
  assert.equal(data.code, 'ai_not_configured');

  const empty = await call('POST', '/api/ai/ask', { question: '' });
  assert.equal(empty.status, 400);
});

test('paiement Airtel Money : refuse proprement sans identifiants', async () => {
  const { status, data } = await call('POST', '/api/payments/airtel', {
    name: 'Fanja',
    msisdn: '0340000000',
  });
  assert.equal(status, 503);
  assert.equal(data.code, 'payments_not_configured');

  const badNumber = await call('POST', '/api/payments/airtel', { name: 'Fanja', msisdn: '12' });
  assert.equal(badNumber.status, 400);
});

test('traduction : valide les entrées', async () => {
  const missing = await call('POST', '/api/translate', { text: '', from: 'fr', to: 'en' });
  assert.equal(missing.status, 400);

  const sameLang = await call('POST', '/api/translate', { text: 'Bonjour', from: 'fr', to: 'fr' });
  assert.equal(sameLang.status, 400);

  const badLang = await call('POST', '/api/translate', { text: 'Bonjour', from: 'fr', to: 'de' });
  assert.equal(badLang.status, 400);
});
