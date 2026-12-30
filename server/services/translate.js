const ENDPOINT = 'https://api.mymemory.translated.net/get';

export const SUPPORTED_LANGUAGES = ['fr', 'en', 'mg', 'es', 'de', 'pt', 'ar', 'zh', 'ja', 'sw'];
const SUPPORTED = new Set(SUPPORTED_LANGUAGES);

/** Traduction réelle via l'API publique MyMemory (aucune clé requise). */
export async function translateText({ text, from = 'auto', to = 'en' }) {
  const source = String(from || 'auto').toLowerCase();
  const target = String(to || '').toLowerCase();

  if (!SUPPORTED.has(target)) {
    const error = new Error(`Langue cible non prise en charge (${SUPPORTED_LANGUAGES.join(', ')}).`);
    error.status = 400;
    error.code = 'translation_bad_language';
    throw error;
  }
  if (source !== 'auto' && !SUPPORTED.has(source)) {
    const error = new Error(`Langue source non prise en charge (${SUPPORTED_LANGUAGES.join(', ')}, ou détection auto).`);
    error.status = 400;
    error.code = 'translation_bad_language';
    throw error;
  }
  if (source !== 'auto' && source === target) {
    const error = new Error('Choisis deux langues différentes.');
    error.status = 400;
    error.code = 'translation_same_language';
    throw error;
  }

  const pair = source === 'auto' ? `autodetect|${target}` : `${source}|${target}`;
  const url = `${ENDPOINT}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(pair)}`;

  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(12000) });
  } catch (cause) {
    const error = new Error('Le service de traduction est injoignable pour le moment.');
    error.status = 502;
    error.code = 'translation_unreachable';
    error.cause = cause;
    throw error;
  }

  const payload = await response.json().catch(() => null);
  const translated = payload?.responseData?.translatedText;
  const httpStatus = Number(payload?.responseStatus ?? response.status);

  if (!response.ok || !translated || httpStatus !== 200 || /MYMEMORY WARNING/i.test(translated)) {
    const error = new Error('La traduction a échoué (quota ou réponse invalide du service).');
    error.status = 502;
    error.code = 'translation_failed';
    throw error;
  }

  return {
    translated,
    from: source,
    to: target,
    detected: source === 'auto' ? payload?.responseData?.detectedLanguage || null : source,
    provider: 'mymemory',
  };
}
