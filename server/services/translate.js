const ENDPOINT = 'https://api.mymemory.translated.net/get';
const SUPPORTED = new Set(['fr', 'en', 'mg', 'es']);

/** Traduction réelle via l'API publique MyMemory (aucune clé requise). */
export async function translateText({ text, from = 'fr', to = 'en' }) {
  if (!SUPPORTED.has(from) || !SUPPORTED.has(to)) {
    const error = new Error('Langue non prise en charge (fr, en, mg, es).');
    error.status = 400;
    error.code = 'translation_bad_language';
    throw error;
  }

  const url = `${ENDPOINT}?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${from}|${to}`)}`;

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

  return { translated, from, to, provider: 'mymemory' };
}
