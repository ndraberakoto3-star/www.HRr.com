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
  delete process.env.PAYMENT_ADMIN_TOKEN;
  delete process.env.MVOLA_RECEIVING_NUMBER;

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'allinone-test-'));
  const store = await new Store(path.join(dir, 'db.json')).init();
  const app = createApp({ store });
  server = app.listen(0, '0.0.0.0');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function call(method, pathname, body, headers) {
  const res = await fetch(base + pathname, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(headers || {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

test('la page HTML ALLINONE GLOBAL est servie', async () => {
  const res = await fetch(base + '/');
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /ALLINONE GLOBAL/);
  assert.match(html, /🧮 Calculatrice/);
  assert.match(html, /MVola/);
});

test('/api/health expose IA, traduction, devises et paiement MVola', async () => {
  const { status, data } = await call('GET', '/api/health');
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.ai.configured, false);
  assert.equal(data.translate.provider, 'mymemory');
  assert.ok(data.translate.languages.includes('sw'));
  assert.equal(data.translate.languages.length, 10);
  assert.equal(data.rates.base, 'MGA');
  assert.equal(data.rates.amount, 10000);
  assert.ok(data.rates.currencies.includes('EUR'));
  assert.equal(data.payments.provider, 'mvola');
  assert.equal(data.payments.receiving_number, '0344072030');
  assert.equal(data.payments.amount, 10000);
  assert.equal(data.payments.currency, 'MGA');
  assert.equal(data.payments.confirmation.automatic, false);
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
  assert.equal(created.data.profile.premiumUntil, null);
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

test('calculatrice : évalue sans eval et refuse les expressions invalides', async () => {
  const simple = await call('POST', '/api/calc', { expression: '25 + 30' });
  assert.equal(simple.status, 200);
  assert.equal(simple.data.result, 55);

  const parens = await call('POST', '/api/calc', { expression: '(2 + 3) * 4' });
  assert.equal(parens.data.result, 20);

  const decimal = await call('POST', '/api/calc', { expression: '7 / 2' });
  assert.equal(decimal.data.result, 3.5);

  const divisionByZero = await call('POST', '/api/calc', { expression: '2 / 0' });
  assert.equal(divisionByZero.status, 400);
  assert.equal(divisionByZero.data.code, 'calc_invalid_expression');

  const injection = await call('POST', '/api/calc', { expression: 'alert(1)' });
  assert.equal(injection.status, 400);
  assert.equal(injection.data.code, 'calc_invalid_expression');

  const empty = await call('POST', '/api/calc', { expression: '   ' });
  assert.equal(empty.status, 400);
});

test('devises : MGA fixe, devise inconnue refusée, conversion réelle en EUR', async () => {
  const mga = await call('GET', '/api/rates?currency=MGA');
  assert.equal(mga.status, 200);
  assert.equal(mga.data.amount, 10000);
  assert.equal(mga.data.indicative, false);
  assert.match(mga.data.formatted, /^10\s000 MGA$/);

  const bad = await call('GET', '/api/rates?currency=XYZ');
  assert.equal(bad.status, 400);
  assert.equal(bad.data.code, 'rates_bad_currency');

  const eur = await call('GET', '/api/rates?currency=EUR');
  assert.equal(eur.status, 200, 'la conversion réelle doit répondre');
  assert.equal(eur.data.provider, 'open.er-api.com');
  assert.equal(eur.data.currency, 'EUR');
  assert.equal(eur.data.indicative, true);
  assert.ok(eur.data.rate > 0, 'un taux réel est renvoyé');
  assert.ok(eur.data.amount > 0);
  assert.match(eur.data.formatted, /EUR$/);
});

test('paiement MVola : déclaration sans activation, confirmation protégée', async () => {
  const config = await call('GET', '/api/payments/mvola?name=Fanja');
  assert.equal(config.status, 200);
  assert.equal(config.data.config.receiving_number, '0344072030');
  assert.equal(config.data.payments.length, 0);

  const badRef = await call('POST', '/api/payments/mvola/declare', { name: 'Fanja', transaction_ref: 'ab' });
  assert.equal(badRef.status, 400);
  assert.equal(badRef.data.code, 'payments_bad_reference');

  const declared = await call('POST', '/api/payments/mvola/declare', {
    name: 'Fanja',
    transaction_ref: 'MV-2026-0001',
  });
  assert.equal(declared.status, 201);
  assert.equal(declared.data.payment.status, 'pending_confirmation');
  assert.equal(declared.data.payment.amount, 10000);
  assert.match(declared.data.message, /confirmation/);

  const stillFree = await call('GET', '/api/profile?name=Fanja');
  assert.equal(stillFree.data.profile.premium, false, 'déclarer un paiement n’active rien');

  const duplicate = await call('POST', '/api/payments/mvola/declare', {
    name: 'Rina',
    transaction_ref: 'MV-2026-0001',
  });
  assert.equal(duplicate.status, 400);
  assert.equal(duplicate.data.code, 'payments_duplicate_reference');

  const paymentId = declared.data.payment.id;
  const notConfigured = await call('POST', '/api/payments/mvola/confirm', { id: paymentId });
  assert.equal(notConfigured.status, 503);
  assert.equal(notConfigured.data.code, 'payments_confirmation_not_configured');

  process.env.PAYMENT_ADMIN_TOKEN = 'jeton-de-test';
  try {
    const wrongToken = await call('POST', '/api/payments/mvola/confirm', { id: paymentId }, { 'x-admin-token': 'mauvais' });
    assert.equal(wrongToken.status, 401);
    assert.equal(wrongToken.data.code, 'payments_bad_token');

    const confirmed = await call('POST', '/api/payments/mvola/confirm', { id: paymentId }, { 'x-admin-token': 'jeton-de-test' });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.data.payment.status, 'confirmed');
    assert.equal(confirmed.data.profile.premium, true);
    assert.ok(new Date(confirmed.data.profile.premiumUntil).getTime() > Date.now(), 'abonnement de 30 jours');

    const again = await call('POST', '/api/payments/mvola/confirm', { id: paymentId }, { 'x-admin-token': 'jeton-de-test' });
    assert.equal(again.status, 200);
    assert.equal(again.data.already_confirmed, true);

    const listed = await call('GET', '/api/payments/mvola?name=Fanja');
    assert.equal(listed.data.payments[0].status, 'confirmed');
  } finally {
    delete process.env.PAYMENT_ADMIN_TOKEN;
  }
});

test('traduction : valide les entrées', async () => {
  const missing = await call('POST', '/api/translate', { text: '' });
  assert.equal(missing.status, 400);

  const sameLang = await call('POST', '/api/translate', { text: 'Bonjour', from: 'fr', to: 'fr' });
  assert.equal(sameLang.status, 400);
  assert.equal(sameLang.data.code, 'translation_same_language');

  const badLang = await call('POST', '/api/translate', { text: 'Bonjour', to: 'xx' });
  assert.equal(badLang.status, 400);
  assert.equal(badLang.data.code, 'translation_bad_language');
});

test('traduction réelle : français vers anglais via MyMemory (détection auto)', async () => {
  const { status, data } = await call('POST', '/api/translate', { text: 'Bonjour le monde', to: 'en' });
  assert.equal(status, 200, 'le service de traduction réel doit répondre');
  assert.equal(data.provider, 'mymemory');
  assert.equal(data.to, 'en');
  assert.match(data.translated, /hello/i, 'traduction anglaise réelle attendue');
});
