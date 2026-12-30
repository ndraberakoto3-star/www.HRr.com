import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { Store } from './server/store.js';
import { aiStatus, askAI } from './server/services/ai.js';
import { translateText } from './server/services/translate.js';
import { airtelStatus, initiateAirtelPayment } from './server/services/payments.js';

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
  app.use(express.json({ limit: '100kb' }));

  const api = express.Router();

  api.get('/health', (req, res) => {
    res.json({
      ok: true,
      app: 'ALLINONE',
      ai: { configured: aiStatus().configured, model: aiStatus().model },
      translate: { provider: 'mymemory', languages: ['fr', 'en', 'mg', 'es'] },
      payments: {
        configured: airtelStatus().configured,
        provider: airtelStatus().provider,
        amount: airtelStatus().amount,
        currency: airtelStatus().currency,
      },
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
      premium: Boolean(user?.premium),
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
    const result = await askAI(question);
    res.json({ question, ...result });
  });

  // ---------- Traduction ----------
  api.post('/translate', async (req, res) => {
    const text = requireText(req.body?.text, 'texte', { max: 500 });
    const from = requireText(req.body?.from ?? 'fr', 'langue source', { max: 5 });
    const to = requireText(req.body?.to ?? 'en', 'langue cible', { max: 5 });
    if (from === to) throw badRequest('Choisis deux langues différentes.', 'translation_same_language');
    const result = await translateText({ text, from, to });
    res.json({ text, ...result });
  });

  // ---------- Premium / paiement ----------
  api.post('/payments/airtel', async (req, res) => {
    const name = requireText(req.body?.name ?? 'Utilisateur', 'nom', { max: 40 });
    const msisdn = requireText(req.body?.msisdn, 'numéro Airtel Money', { max: 20 });
    if (msisdn.replace(/\D/g, '').length < 9) {
      throw badRequest('Numéro Airtel Money invalide (au moins 9 chiffres).', 'payments_bad_msisdn');
    }
    const result = await initiateAirtelPayment({ name, msisdn });
    res.json(result);
  });

  app.use('/api', api);

  api.use((req, res) => {
    res.status(404).json({ error: 'Endpoint inconnu.', code: 'unknown_endpoint' });
  });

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
    if (status >= 500) console.error('[ALLINONE]', error);
    res.status(status).json({
      error: status >= 500 && !error?.status ? 'Erreur interne du serveur.' : error.message,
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
