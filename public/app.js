/* ALLINONE GLOBAL — client (navigateur). */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const state = {
    user: localStorage.getItem('allinone.user') || 'Utilisateur',
    posts: [],
    notes: [],
    aiHistory: [],
  };

  const els = {
    welcome: $('welcome'),
    question: $('question'),
    aiAnswer: $('aiAnswer'),
    aiNote: $('aiNote'),
    sourceText: $('sourceText'),
    targetLanguage: $('targetLanguage'),
    translationResult: $('translationResult'),
    noteInput: $('noteInput'),
    notes: $('notes'),
    notesCount: $('notesCount'),
    calcInput: $('calcInput'),
    calcResult: $('calcResult'),
    postText: $('postText'),
    posts: $('posts'),
    chatTo: $('chatTo'),
    chatText: $('chatText'),
    chatStatus: $('chatStatus'),
    conversation: $('conversation'),
    userName: $('userName'),
    profileName: $('profileName'),
    premiumState: $('premiumState'),
    profileStats: $('profileStats'),
    language: $('language'),
    currency: $('currency'),
    premiumPrice: $('premiumPrice'),
    paymentPrice: $('paymentPrice'),
    priceNote: $('priceNote'),
    mvolaNumber: $('mvolaNumber'),
    mvolaRef: $('mvolaRef'),
    paymentResult: $('paymentResult'),
    toast: $('toast'),
  };

  // ---------- Utilitaires ----------
  async function api(path, { method = 'GET', body, headers = {} } = {}) {
    const response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload.error || `Erreur serveur (${response.status}).`);
      error.status = response.status;
      error.code = payload.code;
      throw error;
    }
    return payload;
  }

  let toastTimer = null;
  function toast(message) {
    if (!els.toast) return;
    els.toast.textContent = message;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 3200);
  }

  function formatTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  // ---------- Navigation ----------
  function show(id, btn) {
    document.querySelectorAll('main section').forEach((section) => section.classList.add('hidden'));
    const target = $(id);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.nav button').forEach((button) => button.classList.remove('active'));
    if (btn) {
      btn.classList.add('active');
    } else {
      const match = document.querySelector(`.nav button[data-section="${id}"]`);
      if (match) match.classList.add('active');
    }
    window.scrollTo(0, 0);
  }

  // ---------- Langues ----------
  const translations = {
    fr: ['Bienvenue sur ALLINONE 👋', 'Accueil', 'Réseau social', 'Messages', 'Profil'],
    en: ['Welcome to ALLINONE 👋', 'Home', 'Social Network', 'Messages', 'Profile'],
    mg: ['Tongasoa eto amin’ny ALLINONE 👋', 'Fandraisana', 'Tambajotra', 'Hafatra', 'Mombamomba'],
    es: ['Bienvenido a ALLINONE 👋', 'Inicio', 'Red social', 'Mensajes', 'Perfil'],
    de: ['Willkommen bei ALLINONE 👋', 'Startseite', 'Soziales Netzwerk', 'Nachrichten', 'Profil'],
    pt: ['Bem-vindo ao ALLINONE 👋', 'Início', 'Rede social', 'Mensagens', 'Perfil'],
    ar: ['مرحبًا بك في ALLINONE 👋', 'الرئيسية', 'الشبكة الاجتماعية', 'الرسائل', 'الملف الشخصي'],
    zh: ['欢迎来到 ALLINONE 👋', '首页', '社交网络', '消息', '个人资料'],
    ja: ['ALLINONEへようこそ 👋', 'ホーム', 'ソーシャル', 'メッセージ', 'プロフィール'],
    sw: ['Karibu ALLINONE 👋', 'Nyumbani', 'Mtandao wa kijamii', 'Ujumbe', 'Wasifu'],
  };

  function changeLanguage() {
    const lang = els.language.value;
    const t = translations[lang] || translations.fr;
    localStorage.setItem('allinone.language', lang);
    els.welcome.textContent = t[0];

    const buttons = document.querySelectorAll('.nav button');
    const icons = ['🏠', '🌍', '💬', '👤'];
    buttons.forEach((button, index) => {
      if (t[index + 1]) button.textContent = `${icons[index]} ${t[index + 1]}`;
    });
    document.documentElement.lang = lang;
  }

  // ---------- Devises ----------
  async function updatePrice() {
    const currency = els.currency.value;
    localStorage.setItem('allinone.currency', currency);
    try {
      const data = await api(`/api/rates?currency=${encodeURIComponent(currency)}`);
      els.premiumPrice.textContent = data.formatted;
      els.paymentPrice.textContent = data.formatted;
      els.priceNote.textContent = data.indicative
        ? `Prix de référence : 10 000 MGA. Conversion indicative en ${data.currency}${data.updatedAt ? ` (taux du ${new Date(data.updatedAt).toLocaleDateString('fr-FR')})` : ''}.`
        : 'Le prix de référence est fixé à 10 000 MGA. La conversion en autres devises est indicative.';
    } catch (error) {
      els.premiumPrice.textContent = '10 000 MGA';
      els.paymentPrice.textContent = '10 000 MGA';
      els.priceNote.textContent = 'Prix de référence : 10 000 MGA. Conversion indisponible pour le moment.';
      toast(error.message);
    }
  }

  // ---------- Assistant IA ----------
  async function askAI() {
    const question = els.question.value.trim();
    if (!question) {
      els.aiAnswer.textContent = 'Écris une question.';
      return;
    }
    const uiLanguage = els.language ? els.language.value : 'auto';
    const language = ['fr', 'mg', 'en'].includes(uiLanguage) ? uiLanguage : 'auto';
    els.aiAnswer.textContent = 'Réflexion en cours...';
    try {
      const data = await api('/api/ai/ask', {
        method: 'POST',
        body: { question, language, history: state.aiHistory.slice(-6) },
      });
      els.aiAnswer.textContent = data.answer;
      state.aiHistory.push({ role: 'user', content: question }, { role: 'assistant', content: data.answer });
      if (state.aiHistory.length > 8) state.aiHistory = state.aiHistory.slice(-8);
      if (els.aiNote && data.model) els.aiNote.textContent = `Assistant connecté (${data.model}).`;
    } catch (error) {
      els.aiAnswer.textContent = error.message;
    }
  }

  // ---------- Traducteur ----------
  async function translateText() {
    const text = els.sourceText.value.trim();
    if (!text) {
      els.translationResult.textContent = 'Écris un texte à traduire.';
      return;
    }
    els.translationResult.textContent = 'Traduction en cours...';
    try {
      const data = await api('/api/translate', { method: 'POST', body: { text, to: els.targetLanguage.value } });
      els.translationResult.textContent = data.translated;
    } catch (error) {
      els.translationResult.textContent = error.message;
    }
  }

  // ---------- Calculatrice ----------
  async function calculate() {
    const expression = els.calcInput.value.trim();
    if (!expression) {
      els.calcResult.textContent = 'Écris un calcul à effectuer.';
      return;
    }
    try {
      const data = await api('/api/calc', { method: 'POST', body: { expression } });
      els.calcResult.textContent = `= ${data.result}`;
    } catch (error) {
      els.calcResult.textContent = error.message;
    }
  }

  // ---------- Organisation (notes) ----------
  async function loadNotes() {
    try {
      const data = await api(`/api/notes?owner=${encodeURIComponent(state.user)}`);
      state.notes = data.notes;
      renderNotes();
    } catch (error) {
      toast(error.message);
    }
  }

  function renderNotes() {
    els.notes.innerHTML = '';
    els.notesCount.textContent = `${state.notes.length} note(s)`;
    if (!state.notes.length) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = 'Aucune note pour le moment.';
      els.notes.append(li);
      return;
    }
    for (const note of state.notes) {
      const li = document.createElement('li');
      if (note.done) li.classList.add('done');

      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.checked = Boolean(note.done);
      toggle.setAttribute('aria-label', 'Marquer la note comme terminée');
      toggle.style.width = '18px';
      toggle.style.margin = '2px 0 0';
      toggle.addEventListener('change', () => toggleNote(note, toggle.checked));

      const text = document.createElement('span');
      text.className = 'note-text';
      text.textContent = note.text;

      const remove = document.createElement('button');
      remove.className = 'ghost small';
      remove.textContent = 'Supprimer';
      remove.addEventListener('click', () => deleteNote(note));

      li.append(toggle, text, remove);
      els.notes.append(li);
    }
  }

  async function addNote() {
    const text = els.noteInput.value.trim();
    if (!text) {
      toast('Écris une note à ajouter.');
      return;
    }
    try {
      const { note } = await api('/api/notes', { method: 'POST', body: { owner: state.user, text } });
      state.notes.unshift(note);
      els.noteInput.value = '';
      renderNotes();
    } catch (error) {
      toast(error.message);
    }
  }

  async function toggleNote(note, done) {
    try {
      const { note: updated } = await api(`/api/notes/${note.id}`, { method: 'PATCH', body: { owner: state.user, done } });
      const index = state.notes.findIndex((item) => item.id === note.id);
      if (index !== -1) state.notes[index] = updated;
      renderNotes();
    } catch (error) {
      toast(error.message);
    }
  }

  async function deleteNote(note) {
    try {
      await api(`/api/notes/${note.id}?owner=${encodeURIComponent(state.user)}`, { method: 'DELETE' });
      state.notes = state.notes.filter((item) => item.id !== note.id);
      renderNotes();
    } catch (error) {
      toast(error.message);
    }
  }

  // ---------- Réseau social ----------
  async function loadPosts() {
    try {
      const { posts } = await api('/api/posts');
      state.posts = posts;
      renderPosts(posts);
    } catch (error) {
      els.posts.innerHTML = '';
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = error.message;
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
      meta.className = 'meta';
      const author = document.createElement('b');
      author.textContent = post.author;
      const time = document.createElement('span');
      time.className = 'muted';
      time.textContent = formatTime(post.createdAt);
      meta.append(author, time);

      const text = document.createElement('p');
      text.textContent = post.text;

      const likeBtn = document.createElement('button');
      likeBtn.className = 'like';
      likeBtn.textContent = `❤️ ${Number(post.likes) || 0}`;
      likeBtn.addEventListener('click', () => likePost(post.id, likeBtn));

      article.append(meta, text, likeBtn);
      els.posts.append(article);
    }
  }

  async function publish() {
    const text = els.postText.value.trim();
    if (!text) {
      toast('Écris le contenu de ta publication.');
      return;
    }
    try {
      await api('/api/posts', { method: 'POST', body: { author: state.user, text } });
      els.postText.value = '';
      toast('Publication en ligne.');
      await loadPosts();
      await loadProfile();
    } catch (error) {
      toast(error.message);
    }
  }

  async function likePost(id, button) {
    button.disabled = true;
    try {
      const { post } = await api(`/api/posts/${id}/like`, { method: 'POST', body: {} });
      button.textContent = `❤️ ${post.likes}`;
    } catch (error) {
      toast(error.message);
    } finally {
      button.disabled = false;
    }
  }

  // ---------- Messagerie ----------
  async function loadConversation() {
    const peer = els.chatTo.value.trim();
    if (!peer) {
      els.chatStatus.textContent = 'Indique le nom du destinataire pour afficher la conversation.';
      return;
    }
    try {
      const { messages } = await api(`/api/messages?user=${encodeURIComponent(state.user)}&with=${encodeURIComponent(peer)}`);
      els.chatStatus.textContent = '';
      renderConversation(messages);
    } catch (error) {
      els.chatStatus.textContent = error.message;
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
      bubble.className = `msg ${message.from === state.user ? 'out' : 'in'}`;
      const text = document.createElement('span');
      text.textContent = message.text;
      const meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = `${message.from} · ${formatTime(message.createdAt)}`;
      bubble.append(text, meta);
      els.conversation.append(bubble);
    }
  }

  async function sendMessage() {
    const to = els.chatTo.value.trim();
    const text = els.chatText.value.trim();
    if (!to || !text) {
      toast('Renseigne le destinataire et le message.');
      return;
    }
    try {
      await api('/api/messages', { method: 'POST', body: { from: state.user, to, text } });
      els.chatText.value = '';
      toast('Message envoyé.');
      await loadConversation();
    } catch (error) {
      toast(error.message);
    }
  }

  // ---------- Profil ----------
  async function loadProfile() {
    try {
      const { profile } = await api(`/api/profile?name=${encodeURIComponent(state.user)}`);
      els.profileName.textContent = profile.name;
      els.premiumState.textContent = profile.premium
        ? `Compte : Premium${profile.premiumUntil ? ` jusqu'au ${new Date(profile.premiumUntil).toLocaleDateString('fr-FR')}` : ''}`
        : 'Compte : Gratuit';
      els.profileStats.textContent = `${profile.stats.posts} publication(s) · ${profile.stats.notes} note(s) · ${profile.stats.messages} message(s) envoyé(s)`;
    } catch (error) {
      toast(error.message);
    }
  }

  async function saveName() {
    const name = els.userName.value.trim();
    if (!name) {
      toast('Le nom ne peut pas être vide.');
      return;
    }
    try {
      const { profile } = await api('/api/profile', { method: 'POST', body: { name } });
      state.user = profile.name;
      localStorage.setItem('allinone.user', state.user);
      els.userName.value = state.user;
      els.profileName.textContent = profile.name;
      await Promise.all([loadNotes(), loadProfile()]);
      toast('Nom enregistré.');
    } catch (error) {
      toast(error.message);
    }
  }

  // ---------- Paiement MVola ----------
  async function declareMvola() {
    const transactionRef = els.mvolaRef.value.trim();
    if (!transactionRef) {
      els.paymentResult.textContent = 'Saisis la référence de ta transaction MVola.';
      return;
    }
    els.paymentResult.textContent = 'Enregistrement en cours...';
    try {
      const data = await api('/api/payments/mvola/declare', {
        method: 'POST',
        body: { name: state.user, transaction_ref: transactionRef },
      });
      els.paymentResult.textContent = data.message;
      els.mvolaRef.value = '';
      await loadProfile();
    } catch (error) {
      els.paymentResult.textContent = error.message;
    }
  }

  // ---------- Santé / configuration ----------
  async function loadHealth() {
    try {
      const health = await api('/api/health');
      if (health?.payments?.receiving_number) els.mvolaNumber.textContent = health.payments.receiving_number;
      if (health?.ai?.configured) {
        els.aiNote.textContent = `Assistant connecté (${health.ai.model}).`;
      } else {
        els.aiNote.textContent = "Assistant de démonstration : le service IA n'est pas encore configuré.";
      }
    } catch {
      /* le serveur répondra sur les routes métier */
    }
  }

  // ---------- Événements ----------
  function bindEvents() {
    els.calcInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') calculate();
    });
    els.question.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') askAI();
    });
    els.noteInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') addNote();
    });
    els.chatTo.addEventListener('change', () => {
      if (els.chatTo.value.trim()) loadConversation();
    });
  }

  async function init() {
    const savedLang = localStorage.getItem('allinone.language') || 'fr';
    els.language.value = translations[savedLang] ? savedLang : 'fr';
    changeLanguage();

    const savedCurrency = localStorage.getItem('allinone.currency') || 'MGA';
    els.currency.value = savedCurrency;
    updatePrice();

    els.userName.value = state.user;
    bindEvents();
    loadHealth();
    await Promise.all([loadPosts(), loadNotes(), loadProfile()]);
  }

  window.show = show;
  window.changeLanguage = changeLanguage;
  window.updatePrice = updatePrice;
  window.askAI = askAI;
  window.translateText = translateText;
  window.calculate = calculate;
  window.addNote = addNote;
  window.publish = publish;
  window.loadPosts = loadPosts;
  window.sendMessage = sendMessage;
  window.loadConversation = loadConversation;
  window.saveName = saveName;
  window.declareMvola = declareMvola;

  init();
})();
