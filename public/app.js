'use strict';

const STORAGE_KEY = 'allinone.user';

const state = {
  user: (localStorage.getItem(STORAGE_KEY) || 'Utilisateur').slice(0, 40),
  health: null,
  notes: [],
  currentSection: 'home',
};

const $ = (id) => document.getElementById(id);

const els = {
  question: $('question'),
  askBtn: $('askBtn'),
  answer: $('answer'),
  aiNote: $('aiNote'),
  trFrom: $('trFrom'),
  trTo: $('trTo'),
  translation: $('translation'),
  translateBtn: $('translateBtn'),
  translated: $('translated'),
  noteInput: $('noteInput'),
  notes: $('notes'),
  notesCount: $('notesCount'),
  newPost: $('newPost'),
  publishBtn: $('publishBtn'),
  posts: $('posts'),
  chatTo: $('chatTo'),
  chatText: $('chatText'),
  sendMsgBtn: $('sendMsgBtn'),
  conversation: $('conversation'),
  userName: $('userName'),
  profileTitle: $('profileTitle'),
  premiumState: $('premiumState'),
  profileStats: $('profileStats'),
  msisdn: $('msisdn'),
  payBtn: $('payBtn'),
  paymentResult: $('paymentResult'),
  toast: $('toast'),
};

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }
  if (!res.ok) {
    const error = new Error(data.error || `Erreur ${res.status}`);
    error.code = data.code;
    error.status = res.status;
    throw error;
  }
  return data;
}

let toastTimer;
function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2400);
}

function setAnswer(el, text, isError) {
  el.textContent = text;
  el.classList.toggle('error', Boolean(isError));
}

function formatDate(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return "à l'instant";
  if (diff < 3600) return `il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `il y a ${Math.floor(diff / 3600)} h`;
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

/* ---------------- Navigation ---------------- */

function show(id, btn) {
  document.querySelectorAll('main section').forEach((section) => section.classList.add('hidden'));
  const section = $(id);
  if (!section) return;
  section.classList.remove('hidden');
  state.currentSection = id;

  document.querySelectorAll('.nav button').forEach((b) => b.classList.remove('active'));
  const navButton =
    btn && btn.closest('.nav')
      ? btn
      : document.querySelector(`.nav button[data-section="${id}"]`);
  if (navButton) navButton.classList.add('active');
  window.scrollTo(0, 0);

  if (id === 'social') loadPosts();
  if (id === 'chat') loadConversation();
  if (id === 'profile') loadProfile();
  if (id === 'home') loadNotes();
}
window.show = show;

/* ---------------- Réseau social ---------------- */

async function loadPosts() {
  try {
    const { posts } = await api('/api/posts');
    renderPosts(posts);
  } catch (error) {
    els.posts.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = `Fil indisponible : ${error.message}`;
    els.posts.append(p);
  }
}

function renderPosts(posts) {
  els.posts.innerHTML = '';
  if (!posts.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Aucune publication pour le moment.';
    els.posts.append(p);
    return;
  }

  for (const post of posts) {
    const article = document.createElement('div');
    article.className = 'post';

    const meta = document.createElement('div');
    meta.className = 'post-meta';
    const author = document.createElement('b');
    author.textContent = post.author;
    const date = document.createElement('span');
    date.className = 'muted';
    date.textContent = formatDate(post.createdAt);
    meta.append(author, date);

    const text = document.createElement('p');
    text.textContent = post.text;

    const likeBtn = document.createElement('button');
    likeBtn.textContent = `❤️ ${Number(post.likes) || 0}`;
    likeBtn.addEventListener('click', () => likePost(post.id, likeBtn));

    article.append(meta, text, likeBtn);
    els.posts.append(article);
  }
}

async function likePost(id, btn) {
  btn.disabled = true;
  try {
    const { post } = await api(`/api/posts/${id}/like`, { method: 'POST', body: {} });
    btn.textContent = `❤️ ${post.likes}`;
  } catch (error) {
    toast(error.message);
  } finally {
    btn.disabled = false;
  }
}

async function publish() {
  const value = els.newPost.value.trim();
  if (!value) return toast('Écris un message à publier.');
  els.publishBtn.disabled = true;
  try {
    await api('/api/posts', {
      method: 'POST',
      body: { author: state.user, text: value },
    });
    els.newPost.value = '';
    await loadPosts();
    toast('Publication en ligne.');
  } catch (error) {
    toast(error.message);
  } finally {
    els.publishBtn.disabled = false;
  }
}
window.publish = publish;
window.loadPosts = loadPosts;

/* ---------------- Organisation (notes) ---------------- */

async function loadNotes() {
  try {
    const { notes } = await api(`/api/notes?owner=${encodeURIComponent(state.user)}`);
    state.notes = notes;
    renderNotes();
  } catch (error) {
    els.notes.innerHTML = '';
    els.notesCount.textContent = '';
    toast(error.message);
  }
}

function renderNotes() {
  els.notes.innerHTML = '';
  els.notesCount.textContent = state.notes.length ? `${state.notes.length} note(s)` : '';
  if (!state.notes.length) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.style.border = '0';
    li.style.background = 'transparent';
    li.textContent = 'Aucune note pour le moment.';
    els.notes.append(li);
    return;
  }

  for (const note of state.notes) {
    const li = document.createElement('li');
    if (note.done) li.classList.add('done');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = Boolean(note.done);
    checkbox.setAttribute('aria-label', `Terminer : ${note.text}`);
    checkbox.addEventListener('change', () => toggleNote(note, checkbox.checked));

    const text = document.createElement('span');
    text.textContent = note.text;

    const del = document.createElement('button');
    del.textContent = '🗑';
    del.setAttribute('aria-label', 'Supprimer la note');
    del.addEventListener('click', () => deleteNote(note.id));

    li.append(checkbox, text, del);
    els.notes.append(li);
  }
}

async function addNote() {
  const value = els.noteInput.value.trim();
  if (!value) return toast('Écris une note.');
  try {
    await api('/api/notes', { method: 'POST', body: { owner: state.user, text: value } });
    els.noteInput.value = '';
  } catch (error) {
    toast(error.message);
  }
}

async function toggleNote(note, done) {
  try {
    await api(`/api/notes/${note.id}`, { method: 'PATCH', body: { owner: state.user, done } });
    note.done = done;
    renderNotes();
  } catch (error) {
    toast(error.message);
  }
}

async function deleteNote(id) {
  try {
    await api(`/api/notes/${id}?owner=${encodeURIComponent(state.user)}`, { method: 'DELETE' });
    state.notes = state.notes.filter((note) => note.id !== id);
    renderNotes();
  } catch (error) {
    toast(error.message);
  }
}

async function refreshNotes() {
  await loadNotes();
  renderNotes();
}
window.addNote = () => addNote().then(refreshNotes);

/* ---------------- Messagerie ---------------- */

async function loadConversation() {
  const peer = els.chatTo.value.trim();
  els.conversation.innerHTML = '';
  if (!peer) return;
  try {
    const { messages } = await api(
      `/api/messages?user=${encodeURIComponent(state.user)}&with=${encodeURIComponent(peer)}`,
    );
    renderConversation(messages);
  } catch (error) {
    toast(error.message);
  }
}

function renderConversation(messages) {
  els.conversation.innerHTML = '';
  if (!messages.length) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = 'Aucun message pour le moment.';
    els.conversation.append(p);
    return;
  }
  for (const message of messages) {
    const bubble = document.createElement('div');
    bubble.className = 'msg';
    if (message.from === state.user) bubble.classList.add('mine');
    const body = document.createElement('span');
    body.textContent = message.text;
    const meta = document.createElement('small');
    meta.textContent = `${message.from} · ${formatDate(message.createdAt)}`;
    bubble.append(body, meta);
    els.conversation.append(bubble);
  }
}

async function sendMessage() {
  const peer = els.chatTo.value.trim();
  const text = els.chatText.value.trim();
  if (!peer) return toast('Indique le nom du destinataire.');
  if (!text) return toast('Écris ton message.');
  els.sendMsgBtn.disabled = true;
  try {
    await api('/api/messages', {
      method: 'POST',
      body: { from: state.user, to: peer, text },
    });
    els.chatText.value = '';
    await loadConversation();
  } catch (error) {
    toast(error.message);
  } finally {
    els.sendMsgBtn.disabled = false;
  }
}
window.sendMessage = sendMessage;

/* ---------------- Profil ---------------- */

async function loadProfile() {
  els.userName.value = state.user;
  els.profileTitle.textContent = state.user;
  try {
    const { profile } = await api(`/api/profile?name=${encodeURIComponent(state.user)}`);
    els.premiumState.textContent = profile.premium ? 'Premium 👑' : 'Gratuit';
    const s = profile.stats;
    els.profileStats.textContent = `${s.posts} publication(s) · ${s.notes} note(s) · ${s.messages} message(s) envoyé(s)`;
  } catch (error) {
    toast(error.message);
  }
}

async function saveName() {
  const name = els.userName.value.trim();
  if (!name) return toast('Choisis un nom.');
  state.user = name;
  localStorage.setItem(STORAGE_KEY, name);
  try {
    await api('/api/profile', { method: 'POST', body: { name } });
    toast('Profil enregistré.');
    await loadProfile();
    await loadNotes();
  } catch (error) {
    toast(error.message);
  }
}
window.saveName = saveName;

/* ---------------- Assistant IA & traduction ---------------- */

async function askAI() {
  const question = els.question.value.trim();
  if (!question) return setAnswer(els.answer, 'Écris une question.', true);
  els.askBtn.disabled = true;
  els.askBtn.textContent = 'Réflexion...';
  setAnswer(els.answer, '');
  try {
    const result = await api('/api/ai/ask', { method: 'POST', body: { question } });
    setAnswer(els.answer, result.answer);
  } catch (error) {
    setAnswer(
      els.answer,
      error.code === 'ai_not_configured'
        ? error.message
        : `Assistant indisponible : ${error.message}`,
      true,
    );
  } finally {
    els.askBtn.disabled = false;
    els.askBtn.textContent = 'Envoyer';
  }
}
window.askAI = askAI;

async function translateText() {
  const text = els.translation.value.trim();
  if (!text) return setAnswer(els.translated, 'Écris ton texte.', true);
  els.translateBtn.disabled = true;
  els.translateBtn.textContent = 'Traduction...';
  setAnswer(els.translated, '');
  try {
    const result = await api('/api/translate', {
      method: 'POST',
      body: { text, from: els.trFrom.value, to: els.trTo.value },
    });
    setAnswer(els.translated, result.translated);
  } catch (error) {
    setAnswer(els.translated, `Traduction impossible : ${error.message}`, true);
  } finally {
    els.translateBtn.disabled = false;
    els.translateBtn.textContent = 'Traduire';
  }
}
window.translateText = translateText;

/* ---------------- Paiement Airtel Money ---------------- */

async function payAirtel() {
  const msisdn = els.msisdn.value.trim();
  if (!msisdn) return setAnswer(els.paymentResult, 'Indique ton numéro Airtel Money.', true);
  els.payBtn.disabled = true;
  els.payBtn.textContent = 'Traitement...';
  try {
    const result = await api('/api/payments/airtel', {
      method: 'POST',
      body: { name: state.user, msisdn },
    });
    setAnswer(els.paymentResult, `${result.message} (référence ${result.reference})`);
  } catch (error) {
    setAnswer(els.paymentResult, error.message, true);
  } finally {
    els.payBtn.disabled = false;
    els.payBtn.textContent = 'Payer 10 000 Ar';
  }
}
window.payAirtel = payAirtel;

/* ---------------- Initialisation ---------------- */

async function loadHealth() {
  try {
    const health = await api('/api/health');
    state.health = health;
    els.aiNote.textContent = health.ai.configured
      ? `Assistant IA connecté (modèle ${health.ai.model}).`
      : "Assistant IA non configuré : ajoute LLM_API_KEY dans Settings → Environment variables.";
  } catch {
    els.aiNote.textContent = 'Serveur injoignable : vérifie la connexion.';
  }
}

async function init() {
  els.chatTo.value = localStorage.getItem('allinone.chat') || '';
  els.chatTo.addEventListener('change', () => {
    localStorage.setItem('allinone.chat', els.chatTo.value.trim());
    loadConversation();
  });
  els.noteInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      window.addNote();
    }
  });
  els.question.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      askAI();
    }
  });

  await loadHealth();
  await loadNotes();
  renderNotes();
}

init();
