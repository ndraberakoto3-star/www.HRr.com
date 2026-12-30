const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const TIMEOUT_MS = 30000;

/** Langues gérées explicitement par l'assistant. */
export const SUPPORTED_LANGUAGES = ['fr', 'mg', 'en', 'es', 'de', 'pt', 'ar', 'zh', 'ja', 'sw'];

const LANGUAGE_LABELS = {
  fr: 'français',
  mg: 'malgache',
  en: 'anglais',
  es: 'espagnol',
  de: 'allemand',
  pt: 'portugais',
  ar: 'arabe',
  zh: 'chinois',
  ja: 'japonais',
  sw: 'swahili',
};

const DETECTION_MARKERS = {
  mg: [
    'ny', 'ilay', 'sy', 'ho', 'tsy', 'amin', 'misy', 've', 'izany', 'ity', 'iny', 'aho', 'ianao',
    'iza', 'inona', 'firy', 'manao', 'salama', 'misaotra', 'tongasoa', 'eny', 'tsia', 'izao',
    'izay', 'aiza', 'oviana', 'nahoana', 'ahoana', 'koa', 'dia', 'afaka', 'tianao', 'nahita',
    'hilaza', 'hazavana', 'mampianatra', 'fandaharana', 'fantatrao', 'tsara', 'tena', 'loatra',
  ],
  en: [
    'the', 'what', 'how', 'why', 'who', 'when', 'where', 'which', 'is', 'are', 'am', 'was',
    'were', 'can', 'could', 'would', 'should', 'do', 'does', 'did', 'please', 'hello', 'hi',
    'explain', 'write', 'tell', 'give', 'make', 'with', 'for', 'and', 'of', 'to', 'my', 'your',
    'about', 'this', 'that', 'there', 'they', 'have', 'has', 'need', 'want', 'know', 'help',
  ],
  fr: [
    'le', 'la', 'les', 'un', 'une', 'des', 'est', 'sont', 'que', 'qui', 'quoi', 'comment',
    'pourquoi', 'où', 'quand', 'avec', 'pour', 'dans', 'je', 'tu', 'il', 'elle', 'vous', 'nous',
    'bonjour', 'merci', 'explique', 'écris', 'dis', 'donne', 'peux', 'plaît', 'ce', 'cette',
    'ces', 'mon', 'ma', 'mes', 'sur', 'par', 'pas', 'plus', 'bien', 'quoi', 'aide', 'besoin',
  ],
};

const DETECTABLE_LANGUAGES = ['fr', 'mg', 'en'];

function detectLanguage(text) {
  const tokens = String(text).toLowerCase().split(/[^a-zà-ÿ']+/i).filter(Boolean);
  const scores = { fr: 0, mg: 0, en: 0 };
  for (const token of tokens) {
    for (const lang of DETECTABLE_LANGUAGES) {
      if (DETECTION_MARKERS[lang].includes(token)) scores[lang] += 1;
    }
  }
  const best = DETECTABLE_LANGUAGES.reduce((winner, lang) => (scores[lang] > scores[winner] ? lang : winner), 'fr');
  return scores[best] > 0 ? best : 'fr';
}

/** Résout la langue de réponse : explicite (langue prise en charge) sinon détection automatique. */
function resolveLanguage(question, requested) {
  const wanted = String(requested ?? 'auto').trim().toLowerCase();
  if (!wanted || wanted === 'auto') return detectLanguage(question);
  if (SUPPORTED_LANGUAGES.includes(wanted)) return wanted;
  const error = new Error(`Langue non prise en charge (${SUPPORTED_LANGUAGES.join(', ')}).`);
  error.status = 400;
  error.code = 'ai_bad_language';
  throw error;
}

/** Nettoie l'historique de conversation fourni par le client. */
function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  const clean = [];
  for (const entry of history.slice(-8)) {
    const role = entry?.role;
    if (role !== 'user' && role !== 'assistant') continue;
    const content = String(entry?.content ?? '').trim().slice(0, 2000);
    if (!content) continue;
    clean.push({ role, content });
  }
  return clean;
}

function buildSystemPrompt(language, hasHistory) {
  const label = LANGUAGE_LABELS[language];
  return [
    "Tu es l'assistant IA de l'application ALLINONE (réseau social, messagerie, traduction, notes, calculatrice, conversion de devise et abonnement Premium via MVola).",
    "Réponds de façon claire, utile et concise. Si tu ne sais pas ou si une information doit être vérifiée, dis-le honnêtement au lieu d'inventer.",
    "Tu prends en charge le français, le malgache et l'anglais, ainsi que d'autres langues lorsqu'elles sont demandées explicitement.",
    `Langue de réponse pour cette question : ${label} (${language}). Réponds exclusivement dans cette langue.`,
    hasHistory ? "La conversation précédente est fournie : tiens-en compte pour rester cohérent." : 'Il s\'agit du premier échange de la conversation.',
  ].join(' ');
}

function providerError(response, payload, model) {
  const detail = String(payload?.error?.message || payload?.message || payload?.error || `HTTP ${response.status}`).slice(0, 200);
  const make = (code, message) => {
    const error = new Error(message);
    error.status = 502;
    error.code = code;
    return error;
  };

  if (response.status === 401 || response.status === 403) {
    return make(
      'ai_provider_auth',
      `Le fournisseur IA a refusé la clé API (HTTP ${response.status}). Vérifiez LLM_API_KEY et l'accès au modèle côté fournisseur.`,
    );
  }
  if (response.status === 429) {
    return make(
      'ai_provider_quota',
      `Le fournisseur IA a atteint sa limite de requêtes ou son crédit (HTTP 429). Réessayez plus tard ou vérifiez le solde du compte fournisseur.`,
    );
  }
  if (response.status === 404) {
    return make(
      'ai_provider_model',
      `Le modèle « ${model} » ou la route n'a pas été trouvé chez le fournisseur (HTTP 404). Vérifiez LLM_MODEL et LLM_BASE_URL.`,
    );
  }
  return make('ai_provider_error', `Le service d'IA a refusé la requête : ${detail}`);
}

function extractAnswer(payload) {
  const content = payload?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content.trim();
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('')
      .trim();
  }
  return '';
}

export function aiStatus() {
  return {
    configured: Boolean(process.env.LLM_API_KEY),
    model: process.env.LLM_MODEL || DEFAULT_MODEL,
    base_url: process.env.LLM_BASE_URL || DEFAULT_BASE_URL,
    languages: SUPPORTED_LANGUAGES,
  };
}

/**
 * Appelle un fournisseur compatible OpenAI (LLM_BASE_URL / chat/completions)
 * avec la clé LLM_API_KEY et le modèle LLM_MODEL pour répondre réellement.
 */
export async function askAI(question, { language, history } = {}) {
  if (!process.env.LLM_API_KEY) {
    const error = new Error(
      "L'assistant IA n'est pas configuré. Ajoutez LLM_API_KEY (et éventuellement LLM_MODEL, LLM_BASE_URL) dans Settings → Environment variables.",
    );
    error.status = 503;
    error.code = 'ai_not_configured';
    throw error;
  }

  const resolvedLanguage = resolveLanguage(question, language);
  const pastMessages = sanitizeHistory(history);
  const base = (process.env.LLM_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const model = process.env.LLM_MODEL || DEFAULT_MODEL;

  let endpoint;
  try {
    endpoint = new URL(`${base}/chat/completions`);
  } catch (cause) {
    const error = new Error("LLM_BASE_URL n'est pas une URL valide.");
    error.status = 500;
    error.code = 'ai_bad_base_url';
    error.cause = cause;
    throw error;
  }

  const messages = [
    { role: 'system', content: buildSystemPrompt(resolvedLanguage, pastMessages.length > 0) },
    ...pastMessages,
    { role: 'user', content: question },
  ];

  const callProvider = async (body) => {
    let response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.LLM_API_KEY}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (cause) {
      const error = new Error("Impossible de joindre le service d'IA pour le moment. Vérifiez LLM_BASE_URL et la connectivité.");
      error.status = 502;
      error.code = 'ai_unreachable';
      error.cause = cause;
      throw error;
    }
    const payload = await response.json().catch(() => null);
    return { response, payload };
  };

  let body = { model, max_tokens: 600, messages };
  let { response, payload } = await callProvider(body);

  // Certains modèles récents n'acceptent plus max_tokens : on réessaie avec max_completion_tokens.
  const firstDetail = String(payload?.error?.message || '').toLowerCase();
  if (!response.ok && firstDetail.includes('max_tokens')) {
    const { max_tokens: _removed, ...rest } = body;
    body = { ...rest, max_completion_tokens: 600 };
    ({ response, payload } = await callProvider(body));
  }

  if (!response.ok) throw providerError(response, payload, model);

  const answer = extractAnswer(payload);
  if (!answer) {
    const error = new Error("Le service d'IA n'a renvoyé aucune réponse exploitable.");
    error.status = 502;
    error.code = 'ai_empty_response';
    throw error;
  }

  return { answer, reply: answer, model, provider: endpoint.host, language: resolvedLanguage };
}
