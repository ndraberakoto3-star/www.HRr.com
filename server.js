import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { Store } from './server/store.js';
import { aiStatus, askAI } from './server/services/ai.js';
import { translateText, SUPPORTED_LANGUAGES } from './server/services/translate.js';
import { evaluateExpression } from './server/services/calc.js';
import { ratesStatus, convertPrice } from './server/services/rates.js';
import {
  paymentStatus,
  normalizeTransactionRef,
  isPremiumActive,
  confirmPremium,
  assertAdminToken,
} from './server/services/payments.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

function badRequest(message, code = 'invalid_input') {
  const error = new Error(message);
  error.status = 400;
  error.code = code;
  return error;
}

function notFound(message, code = 'not_found') {
  const error = new Error(message);
  error.status = 404;
  error.code = code;
  return error;
}

/** Valide et nettoie un texte fourni par le client. */
function requireText(value, field, { max, min = 1 } = {}) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text.length < min) throw badRequest(`Le champ « ${field} » est requis.`);
  if (max && text.length > max) throw badRequest(`Le champ « ${field} » dépasse ${max} caractères.`);
  return text;
}

export function createApp({ store } = {}) {
  if (!store) throw new Error('createApp requiert un store initialisé.');

  const app = express();
  app.disable('x-powered-by');

  // ---------- En-têtes de sécurité ----------
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    );
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();

  api.get('/health', (req, res) => {
    res.json({
      ok: true,
      app: 'ALLINONE',
      ai: { configured: aiStatus().configured, model: aiStatus().model },
      translate: { provider: 'mymemory', languages: SUPPORTED_LANGUAGES },
      rates: ratesStatus(),
      payments: paymentStatus(),
    });
  });

  // ---------- Réseau social ----------
  api.get('/posts', (req, res) => {
    const posts = [...store.data.posts].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    res.json({ posts });
  });

  api.post('/posts', async (req, res) => {
    const author = requireText(req.body?.author ?? 'Utilisateur', 'auteur', { max: 40 });
    const text = requireText(req.body?.text, 'publication', { max: 500 });
    const post = { id: randomUUID(), author, text, likes: 0, createdAt: new Date().toISOString() };
    store.data.posts.push(post);
    await store.persist();
    res.status(201).json({ post });
  });

  api.post('/posts/:id/like', async (req, res) => {
    const post = store.data.posts.find((item) => item.id === req.params.id);
    if (!post) throw notFound('Publication introuvable.', 'post_not_found');
    post.likes = (Number(post.likes) || 0) + 1;
    await store.persist();
    res.json({ post });
  });

  // ---------- Organisation (notes) ----------
  const ownerOf = (value) => requireText(value ?? 'Utilisateur', 'utilisateur', { max: 40 });

  api.get('/notes', (req, res) => {
    const owner = ownerOf(req.query.owner);
    const notes = store.data.notes
      .filter((note) => note.owner === owner)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    res.json({ notes });
  });

  api.post('/notes', async (req, res) => {
    const owner = ownerOf(req.body?.owner);
    const text = requireText(req.body?.text, 'note', { max: 300 });
    const note = { id: randomUUID(), owner, text, done: false, createdAt: new Date().toISOString() };
    store.data.notes.push(note);
    await store.persist();
    res.status(201).json({ note });
  });

  api.patch('/notes/:id', async (req, res) => {
    const owner = ownerOf(req.body?.owner);
    const note = store.data.notes.find((item) => item.id === req.params.id && item.owner === owner);
    if (!note) throw notFound('Note introuvable.', 'note_not_found');
    note.done = Boolean(req.body?.done);
    await store.persist();
    res.json({ note });
  });

  api.delete('/notes/:id', async (req, res) => {
    const owner = ownerOf(req.query.owner ?? req.body?.owner);
    const index = store.data.notes.findIndex((item) => item.id === req.params.id && item.owner === owner);
    if (index === -1) throw notFound('Note introuvable.', 'note_not_found');
    store.data.notes.splice(index, 1);
    await store.persist();
    res.json({ ok: true });
  });

  // ---------- Messagerie ----------
  api.get('/messages', (req, res) => {
    const user = requireText(req.query.user, 'utilisateur', { max: 40 });
    const peer = requireText(req.query.with, 'destinataire', { max: 40 });
    const messages = store.data.messages
      .filter(
        (m) =>
          (m.from === user && m.to === peer) || (m.from === peer && m.to === user),
      )
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    res.json({ messages, user, with: peer });
  });

  api.post('/messages', async (req, res) => {
    const from = requireText(req.body?.from, 'expéditeur', { max: 40 });
    const to = requireText(req.body?.to, 'destinataire', { max: 40 });
    const text = requireText(req.body?.text, 'message', { max: 500 });
    if (from.toLowerCase() === to.toLowerCase()) {
      throw badRequest('Choisis un destinataire différent de toi.', 'message_self');
    }
    const message = { id: randomUUID(), from, to, text, createdAt: new Date().toISOString() };
    store.data.messages.push(message);
    await store.persist();
    res.status(201).json({ message });
  });

  // ---------- Profil ----------
  api.post('/profile', async (req, res) => {
    const name = requireText(req.body?.name, 'nom', { max: 40 });
    const existing = store.data.users[name] || { name, premium: false };
    store.data.users[name] = { ...existing, name, updatedAt: new Date().toISOString() };
    await store.persist();
    res.json({ profile: buildProfile(store, name) });
  });

  api.get('/profile', (req, res) => {
    const name = requireText(req.query.name, 'nom', { max: 40 });
    res.json({ profile: buildProfile(store, name) });
  });

  function buildProfile(currentStore, name) {
    const user = currentStore.data.users[name];
    return {
      name,
      premium: isPremiumActive(user),
      premiumUntil: user?.premiumUntil || null,
      stats: {
        posts: currentStore.data.posts.filter((post) => post.author === name).length,
        notes: currentStore.data.notes.filter((note) => note.owner === name).length,
        messages: currentStore.data.messages.filter((m) => m.from === name).length,
      },
    };
  }

  // ---------- Assistant IA ----------
  api.post('/ai/ask', async (req, res) => {
    const question = requireText(req.body?.question, 'question', { max: 600 });
    const result = await askAI(question, {
      language: req.body?.language,
      history: req.body?.history,
    });
    res.json({ question, ...result });
  });

  // Endpoint public utilisé par l'interface : { reply: "..." }.
  // La clé fournisseur reste côté serveur (LLM_API_KEY), jamais renvoyée au client.
  api.post('/chat', async (req, res) => {
    const message = requireText(req.body?.message, 'message', { max: 600 });
    const result = await askAI(message, {
      language: req.body?.language ?? 'auto',
      history: req.body?.history,
    });
    res.json({
      reply: result.answer,
      model: result.model,
      provider: result.provider,
      language: result.language,
    });
  });

  // ---------- Traduction ----------
  api.post('/translate', async (req, res) => {
    const text = requireText(req.body?.text, 'texte', { max: 500 });
    const from = requireText(req.body?.from ?? 'auto', 'langue source', { max: 8 });
    const to = requireText(req.body?.to ?? 'en', 'langue cible', { max: 5 });
    const result = await translateText({ text, from, to });
    res.json({ text, ...result });
  });

  // ---------- Calculatrice ----------
  api.post('/calc', (req, res) => {
    const expression = requireText(req.body?.expression, 'calcul', { max: 120 });
    res.json({ expression, result: evaluateExpression(expression) });
  });

  // ---------- Conversion de devise ----------
  api.get('/rates', async (req, res) => {
    const currency = requireText(req.query.currency ?? 'MGA', 'devise', { max: 3 }).toUpperCase();
    const result = await convertPrice(currency);
    res.json(result);
  });

  // ---------- Premium / paiement MVola ----------
  api.get('/payments/mvola', (req, res) => {
    const name = requireText(req.query.name, 'nom', { max: 40 });
    const payments = store.data.payments
      .filter((payment) => payment.name === name)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    res.json({ payments, config: paymentStatus() });
  });

  // Déclare un paiement MVola : aucun abonnement n'est activé à cette étape.
  api.post('/payments/mvola/declare', async (req, res) => {
    const name = requireText(req.body?.name ?? 'Utilisateur', 'nom', { max: 40 });
    const transactionRef = normalizeTransactionRef(req.body?.transaction_ref);
    const duplicate = store.data.payments.some(
      (payment) => payment.transaction_ref.toLowerCase() === transactionRef.toLowerCase(),
    );
    if (duplicate) {
      throw badRequest('Cette référence de transaction est déjà enregistrée.', 'payments_duplicate_reference');
    }
    const config = paymentStatus();
    const payment = {
      id: randomUUID(),
      name,
      transaction_ref: transactionRef,
      amount: config.amount,
      currency: config.currency,
      status: 'pending_confirmation',
      createdAt: new Date().toISOString(),
      confirmedAt: null,
    };
    store.data.payments.push(payment);
    await store.persist();
    res.status(201).json({
      payment,
      message: `Paiement déclaré avec la référence ${transactionRef}. L'abonnement Premium sera activé après confirmation du paiement par le système sécurisé.`,
    });
  });

  // Confirmation réservée à l'administrateur (en-tête x-admin-token).
  api.post('/payments/mvola/confirm', async (req, res) => {
    assertAdminToken(req.get('x-admin-token'));
    const id = requireText(req.body?.id, 'paiement', { max: 64 });
    const payment = store.data.payments.find((item) => item.id === id);
    if (!payment) throw notFound('Paiement introuvable.', 'payments_not_found');
    if (payment.status === 'confirmed') {
      res.json({ payment, already_confirmed: true });
      return;
    }
    payment.status = 'confirmed';
    payment.confirmedAt = new Date().toISOString();
    const existing = store.data.users[payment.name] || { name: payment.name, premium: false };
    store.data.users[payment.name] = {
      ...confirmPremium(existing, new Date(payment.confirmedAt)),
      name: payment.name,
      updatedAt: payment.confirmedAt,
    };
    await store.persist();
    res.json({ payment, profile: buildProfile(store, payment.name) });
  });

  api.use((req, res) => {
    res.status(404).json({ error: 'Endpoint inconnu.', code: 'unknown_endpoint' });
  });

  app.use('/api', api);

  // ---------- Client statique ----------
  const distDir = path.join(ROOT, 'dist');
  const staticDir = fs.existsSync(path.join(distDir, 'index.html'))
    ? distDir
    : path.join(ROOT, 'public');
  app.use(express.static(staticDir));

  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.sendFile(path.join(staticDir, 'index.html'));
  });

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    const status = Number(error?.status) || 500;
    if (!error?.status) console.error('[ALLINONE]', error);
    res.status(status).json({
      error: error?.status ? error.message : 'Erreur interne du serveur.',
      code: error?.code || 'server_error',
    });
  });

  return app;
}

async function main() {
  const dataFile = process.env.DATA_FILE || path.join(ROOT, 'data', 'db.json');
  const store = await new Store(dataFile).init();
  const app = createApp({ store });
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`ALLINONE écoute sur http://0.0.0.0:${port} (données : ${dataFile})`);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
