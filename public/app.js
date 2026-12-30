/* ALLINONE GLOBAL — client (navigateur). */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const NAV_ICONS = ['🏠', '🤖', '🌍', '📚', '👥', '💬', '🧮', '⭐', '👤'];
  const NAV_LABELS = {
    fr: ['Accueil', 'Assistant IA', 'Traduction', 'Apprendre', 'Social', 'Chat', 'Outils', 'Premium', 'Profil'],
    mg: ['Fandraisana', 'Mpanampy IA', 'Fandikana', 'Mianatra', 'Tambajotra', 'Hafatra', 'Fitaovana', 'Premium', 'Mombamomba'],
    en: ['Home', 'AI Assistant', 'Translation', 'Learn', 'Social', 'Chat', 'Tools', 'Premium', 'Profile'],
    es: ['Inicio', 'Asistente IA', 'Traducción', 'Aprender', 'Social', 'Chat', 'Herramientas', 'Premium', 'Perfil'],
    de: ['Start', 'KI-Assistent', 'Übersetzung', 'Lernen', 'Sozial', 'Chat', 'Werkzeuge', 'Premium', 'Profil'],
    pt: ['Início', 'Assistente IA', 'Tradução', 'Aprender', 'Social', 'Chat', 'Ferramentas', 'Premium', 'Perfil'],
    ar: ['الرئيسية', 'المساعد الذكي', 'الترجمة', 'التعلّم', 'الشبكة الاجتماعية', 'الدردشة', 'الأدوات', 'بريميوم', 'الملف الشخصي'],
    zh: ['首页', 'AI 助手', '翻译', '学习', '社交', '聊天', '工具', '会员', '个人资料'],
    ja: ['ホーム', 'AIアシスタント', '翻訳', '学習', 'ソーシャル', 'チャット', 'ツール', 'プレミアム', 'プロフィール'],
    sw: ['Nyumbani', 'Msaidizi AI', 'Tafsiri', 'Kujifunza', 'Jamii', 'Gumzo', 'Zana', 'Premium', 'Wasifu'],
  };
  const WELCOME = {
    fr: 'Bienvenue sur ALLINONE 🌍',
    mg: 'Tongasoa eto amin’ny ALLINONE 🌍',
    en: 'Welcome to ALLINONE 🌍',
    es: 'Bienvenido a ALLINONE 🌍',
    de: 'Willkommen bei ALLINONE 🌍',
    pt: 'Bem-vindo ao ALLINONE 🌍',
    ar: 'مرحبًا بك في ALLINONE 🌍',
    zh: '欢迎来到 ALLINONE 🌍',
    ja: 'ALLINONE へようこそ 🌍',
    sw: 'Karibu ALLINONE 🌍',
  };

  const state = {
    user: localStorage.getItem('allinone.user') || 'Utilisateur',
    language: localStorage.getItem('allinone.language') || 'fr',
    currency: localStorage.getItem('allinone.currency') || 'MGA',
    aiHistory: [],
    conversationStarted: false,
    notes: [],
  };

  const els = {
    language: $('language'),
    welcome: $('welcome'),
    conversation: $('conversation'),
    question: $('question'),
    send: $('send'),
    aiStatus: $('aiStatus'),
    from: $('from'),
    to: $('to'),
    sourceText: $('sourceText'),
    translateBtn: $('translateBtn'),
    translation: $('translation'),
    lesson: $('lesson'),
    postAuthor: $('postAuthor'),
    postText: $('postText'),
    publishBtn: $('publishBtn'),
    posts: $('posts'),
    chatFrom: $('chatFrom'),
    recipient: $('recipient'),
    messageText: $('messageText'),
    sendPrivateBtn: $('sendPrivateBtn'),
    chatStatus: $('chatStatus'),
    messages: $('messages'),
    refreshChatBtn: $('refreshChatBtn'),
    calcInput: $('calcInput'),
    calcBtn: $('calcBtn'),
    calcResult: $('calcResult'),
    notesOwner: $('notesOwner'),
    noteInput: $('noteInput'),
    addNoteBtn: $('addNoteBtn'),
    notes: $('notes'),
    premiumPrice: $('premiumPrice'),
    priceNote: $('priceNote'),
    currency: $('currency'),
    mvolaNumber: $('mvolaNumber'),
    mvolaRef: $('mvolaRef'),
    declareMvolaBtn: $('declareMvolaBtn'),
    paymentResult: $('paymentResult'),
    paymentsList: $('paymentsList'),
    profileName: $('profileName'),
    saveProfileBtn: $('saveProfileBtn'),
    profileResult: $('profileResult'),
    toast: $('toast'),
  };

  // ---------- Utilitaires ----------
  async function api(path, { method = 'GET', body } = {}) {
    let response;
    try {
      response = await fetch(path, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      const error = new Error('Serveur ALLINONE injoignable. Vérifie ta connexion puis réessaie.');
      error.code = 'network_error';
      throw error;
    }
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
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 3400);
  }

  function formatTime(iso) {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  // ---------- Navigation ----------
  function show(id) {
    document.querySelectorAll('main section').forEach((section) => section.classList.remove('active'));
    const target = $(id);
    if (target) target.classList.add('active');
    document.querySelectorAll('#mainNav button').forEach((button) => {
      button.classList.toggle('active', button.dataset.section === id);
    });
    window.scrollTo(0, 0);
  }

  // ---------- Langues ----------
  function applyLanguage() {
    const lang = NAV_LABELS[state.language] ? state.language : 'fr';
    document.documentElement.lang = lang;
    els.language.value = lang;
    const labels = NAV_LABELS[lang];
    document.querySelectorAll('#mainNav button').forEach((button, index) => {
      button.textContent = `${NAV_ICONS[index]} ${labels[index]}`;
    });
    els.welcome.textContent = WELCOME[lang] || WELCOME.fr;
  }

  function changeLanguage() {
    state.language = els.language.value;
    localStorage.setItem('allinone.language', state.language);
    applyLanguage();
    if (state.language !== 'fr') {
      toast('Navigation traduite. Les contenus (cours, réponses IA) suivent la langue choisie.');
    }
  }

  // ---------- Assistant IA ----------
  function appendChat(kind, text) {
    const line = document.createElement('div');
    line.className = `chatline ${kind}`;
    line.textContent = text;
    els.conversation.append(line);
    els.conversation.scrollTop = els.conversation.scrollHeight;
  }

  function aiLanguage() {
    return NAV_LABELS[state.language] ? state.language : 'auto';
  }

  async function askAI(prompt, { history = [] } = {}) {
    return api('/api/chat', {
      method: 'POST',
      body: { message: prompt, language: aiLanguage(), history },
    });
  }

  async function sendMessage() {
    const message = els.question.value.trim();
    if (!message) {
      els.aiStatus.textContent = 'Écris une question avant d’envoyer.';
      return;
    }
    if (!state.conversationStarted) {
      els.conversation.textContent = '';
      state.conversationStarted = true;
    }
    appendChat('user', `Vous : ${message}`);
    els.question.value = '';
    els.send.disabled = true;
    els.send.textContent = 'Réponse en cours...';
    els.aiStatus.textContent = 'Connexion au service IA...';
    try {
      const data = await api('/api/chat', {
        method: 'POST',
        body: { message, language: aiLanguage(), history: state.aiHistory.slice(-8) },
      });
      appendChat('bot', `ALLINONE IA : ${data.reply}`);
      state.aiHistory.push({ role: 'user', content: message }, { role: 'assistant', content: data.reply });
      if (state.aiHistory.length > 8) state.aiHistory = state.aiHistory.slice(-8);
      els.aiStatus.textContent = `Réponse reçue${data.model ? ` (${data.model})` : ''}.`;
    } catch (error) {
      appendChat('bot error', `Assistant indisponible : ${error.message}`);
      els.aiStatus.textContent = error.code === 'ai_not_configured'
        ? 'Assistant IA non configuré : ajoutez LLM_API_KEY dans Settings → Environment variables.'
        : error.code === 'network_error'
          ? 'Serveur ALLINONE injoignable.'
          : 'Service IA indisponible.';
    } finally {
      els.send.disabled = false;
      els.send.textContent = 'Envoyer';
    }
  }

  // ---------- Traduction ----------
  async function translateText() {
    const text = els.sourceText.value.trim();
    if (!text) {
      els.translation.textContent = 'Écris un texte à traduire.';
      return;
    }
    els.translation.textContent = 'Traduction en cours...';
    try {
      const data = await api('/api/translate', {
        method: 'POST',
        body: { text, from: els.from.value, to: els.to.value },
      });
      els.translation.textContent = data.translated;
    } catch (error) {
      els.translation.textContent = `Erreur : ${error.message}`;
    }
  }

  // ---------- Apprentissage ----------
  async function learnTopic(topic) {
    els.lesson.textContent = 'Préparation de la leçon...';
    try {
      const data = await askAI(`Prépare une leçon claire et progressive sur : ${topic}`);
      els.lesson.textContent = data.reply;
    } catch (error) {
      els.lesson.textContent = `Leçon indisponible : ${error.message}`;
    }
  }

  // ---------- Réseau social ----------
  async function loadPosts() {
    try {
      const { posts } = await api('/api/posts');
      renderPosts(posts);
    } catch (error) {
      els.posts.textContent = '';
      const p = document.createElement('p');
      p.className = 'result';
      p.textContent = error.message;
      els.posts.append(p);
    }
  }

  function renderPosts(posts) {
    els.posts.textContent = '';
    if (!posts.length) {
      const p = document.createElement('p');
      p.className = 'result';
      p.textContent = 'Aucune publication pour le moment.';
      els.posts.append(p);
      return;
    }
    for (const post of posts) {
      const article = document.createElement('article');
      article.className = 'post';

      const head = document.createElement('div');
      head.className = 'post-head';
      const author = document.createElement('b');
      author.textContent = post.author;
      const time = document.createElement('span');
      time.className = 'small';
      time.textContent = formatTime(post.createdAt);
      head.append(author, time);

      const text = document.createElement('p');
      text.textContent = post.text;

      const like = document.createElement('button');
      like.className = 'like';
      like.textContent = `♡ ${Number(post.likes) || 0}`;
      like.addEventListener('click', async () => {
        like.disabled = true;
        try {
          const { post: updated } = await api(`/api/posts/${encodeURIComponent(post.id)}/like`, { method: 'POST', body: {} });
          like.textContent = `♥ ${updated.likes}`;
        } catch (error) {
          toast(error.message);
          like.disabled = false;
        }
      });

      article.append(head, text, like);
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
      await Promise.all([loadPosts(), loadProfile()]);
    } catch (error) {
      toast(error.message);
    }
  }

  // ---------- Messagerie ----------
  async function loadConversation() {
    const peer = els.recipient.value.trim();
    if (!peer) {
      els.chatStatus.textContent = 'Indique un destinataire pour afficher la conversation.';
      return;
    }
    try {
      const { messages } = await api(
        `/api/messages?user=${encodeURIComponent(state.user)}&with=${encodeURIComponent(peer)}`,
      );
      els.chatStatus.textContent = '';
      renderConversation(messages);
    } catch (error) {
      els.chatStatus.textContent = error.message;
    }
  }

  function renderConversation(messages) {
    els.messages.textContent = '';
    if (!messages.length) {
      els.messages.textContent = 'Aucun message pour le moment.';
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
      els.messages.append(bubble);
    }
  }

  async function sendMessagePrivately() {
    const to = els.recipient.value.trim();
    const text = els.messageText.value.trim();
    if (!to || !text) {
      els.chatStatus.textContent = 'Remplis le destinataire et le message.';
      return;
    }
    try {
      await api('/api/messages', { method: 'POST', body: { from: state.user, to, text } });
      els.messageText.value = '';
      els.chatStatus.textContent = 'Message envoyé.';
      await Promise.all([loadConversation(), loadProfile()]);
    } catch (error) {
      els.chatStatus.textContent = error.message;
    }
  }

  // ---------- Outils : calculatrice ----------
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

  // ---------- Outils : notes serveur ----------
  async function loadNotes() {
    try {
      const { notes } = await api(`/api/notes?owner=${encodeURIComponent(state.user)}`);
      state.notes = notes;
      renderNotes();
    } catch (error) {
      toast(error.message);
    }
  }

  function renderNotes() {
    els.notes.textContent = '';
    if (!state.notes.length) {
      const li = document.createElement('li');
      li.className = 'small';
      li.textContent = 'Aucune note pour le moment.';
      els.notes.append(li);
      return;
    }
    for (const note of state.notes) {
      const li = document.createElement('li');
      if (note.done) li.classList.add('done');

      const toggle = document.createElement('input');
      toggle.type = 'checkbox';
      toggle.className = 'note-check';
      toggle.checked = Boolean(note.done);
      toggle.setAttribute('aria-label', 'Marquer la note comme terminée');
      toggle.addEventListener('change', () => toggleNote(note, toggle.checked));

      const text = document.createElement('span');
      text.className = 'note-text';
      text.textContent = note.text;

      const remove = document.createElement('button');
      remove.className = 'note-delete';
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
      loadProfile();
    } catch (error) {
      toast(error.message);
    }
  }

  async function toggleNote(note, done) {
    try {
      const { note: updated } = await api(`/api/notes/${encodeURIComponent(note.id)}`, {
        method: 'PATCH',
        body: { owner: state.user, done },
      });
      const index = state.notes.findIndex((item) => item.id === note.id);
      if (index !== -1) state.notes[index] = updated;
      renderNotes();
    } catch (error) {
      toast(error.message);
    }
  }

  async function deleteNote(note) {
    try {
      await api(`/api/notes/${encodeURIComponent(note.id)}?owner=${encodeURIComponent(state.user)}`, { method: 'DELETE' });
      state.notes = state.notes.filter((item) => item.id !== note.id);
      renderNotes();
      loadProfile();
    } catch (error) {
      toast(error.message);
    }
  }

  // ---------- Premium / devises ----------
  async function updatePrice() {
    const currency = els.currency.value;
    localStorage.setItem('allinone.currency', currency);
    try {
      const data = await api(`/api/rates?currency=${encodeURIComponent(currency)}`);
      els.premiumPrice.textContent = data.formatted;
      els.priceNote.textContent = data.indicative
        ? `Prix de référence : 10 000 MGA. Conversion indicative en ${data.currency}${data.updatedAt ? ` (taux du ${new Date(data.updatedAt).toLocaleDateString('fr-FR')})` : ''}.`
        : 'Le prix de référence est fixé à 10 000 MGA. La conversion en autres devises est indicative.';
    } catch (error) {
      els.premiumPrice.textContent = '10 000 MGA';
      els.priceNote.textContent = 'Prix de référence : 10 000 MGA. Conversion indisponible pour le moment.';
      toast(error.message);
    }
  }

  // ---------- Paiement MVola ----------
  async function loadPayments() {
    try {
      const data = await api(`/api/payments/mvola?name=${encodeURIComponent(state.user)}`);
      if (data.config?.receiving_number) els.mvolaNumber.textContent = data.config.receiving_number;
      els.paymentsList.textContent = '';
      for (const payment of data.payments || []) {
        const li = document.createElement('li');
        const text = document.createElement('span');
        text.className = 'note-text';
        const label = payment.status === 'confirmed' ? 'confirmé' : 'en attente de confirmation';
        text.textContent = `${payment.transaction_ref} · ${payment.amount} ${payment.currency} · ${label} · ${formatTime(payment.createdAt)}`;
        li.append(text);
        els.paymentsList.append(li);
      }
    } catch (error) {
      toast(error.message);
    }
  }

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
      await Promise.all([loadPayments(), loadProfile()]);
    } catch (error) {
      els.paymentResult.textContent = error.message;
    }
  }

  // ---------- Profil ----------
  function setUser(name) {
    state.user = name;
    localStorage.setItem('allinone.user', name);
    els.postAuthor.textContent = name;
    els.chatFrom.textContent = name;
    els.notesOwner.textContent = name;
    els.profileName.value = name;
  }

  function renderProfile(profile) {
    const stateLabel = profile.premium
      ? `Premium${profile.premiumUntil ? ` jusqu'au ${new Date(profile.premiumUntil).toLocaleDateString('fr-FR')}` : ''}`
      : 'Gratuit';
    const s = profile.stats || {};
    els.profileResult.textContent =
      `Nom : ${profile.name}\nCompte : ${stateLabel}\n` +
      `${s.posts || 0} publication(s) · ${s.notes || 0} note(s) · ${s.messages || 0} message(s) envoyé(s)`;
  }

  async function loadProfile() {
    try {
      const { profile } = await api(`/api/profile?name=${encodeURIComponent(state.user)}`);
      renderProfile(profile);
    } catch (error) {
      els.profileResult.textContent = error.message;
    }
  }

  async function saveProfile() {
    const name = els.profileName.value.trim();
    if (!name) {
      toast('Le nom ne peut pas être vide.');
      return;
    }
    try {
      const { profile } = await api('/api/profile', { method: 'POST', body: { name } });
      setUser(profile.name);
      renderProfile(profile);
      toast('Profil enregistré.');
      await Promise.all([loadNotes(), loadPayments(), loadPosts()]);
    } catch (error) {
      toast(error.message);
    }
  }

  // ---------- Santé / configuration ----------
  async function loadHealth() {
    try {
      const health = await api('/api/health');
      if (health?.payments?.receiving_number) els.mvolaNumber.textContent = health.payments.receiving_number;
      if (health?.ai?.configured) {
        els.aiStatus.textContent = `Assistant IA connecté (${health.ai.model}).`;
      } else {
        els.aiStatus.textContent = "Assistant IA non configuré : ajoutez LLM_API_KEY dans Settings → Environment variables.";
      }
    } catch {
      els.aiStatus.textContent = 'État du serveur indisponible.';
    }
  }

  // ---------- Événements ----------
  function bindEvents() {
    document.querySelectorAll('#mainNav button, [data-section]').forEach((button) => {
      button.addEventListener('click', () => show(button.dataset.section));
    });
    document.querySelectorAll('[data-topic]').forEach((button) => {
      button.addEventListener('click', () => learnTopic(button.dataset.topic));
    });
    els.language.addEventListener('change', changeLanguage);
    els.currency.addEventListener('change', updatePrice);
    els.send.addEventListener('click', sendMessage);
    els.translateBtn.addEventListener('click', translateText);
    els.publishBtn.addEventListener('click', publish);
    els.sendPrivateBtn.addEventListener('click', sendMessagePrivately);
    els.refreshChatBtn.addEventListener('click', loadConversation);
    els.recipient.addEventListener('change', () => {
      if (els.recipient.value.trim()) loadConversation();
    });
    els.calcBtn.addEventListener('click', calculate);
    els.addNoteBtn.addEventListener('click', addNote);
    els.declareMvolaBtn.addEventListener('click', declareMvola);
    els.saveProfileBtn.addEventListener('click', saveProfile);
    els.question.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
      }
    });
    els.calcInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') calculate();
    });
    els.noteInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') addNote();
    });
  }

  function init() {
    setUser(state.user);
    applyLanguage();
    els.currency.value = state.currency;
    bindEvents();
    loadHealth();
    updatePrice();
    loadPosts();
    loadNotes();
    loadProfile();
    loadPayments();
  }

  init();
})();
