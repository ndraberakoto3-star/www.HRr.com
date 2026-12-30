const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';

export function aiStatus() {
  return {
    configured: Boolean(process.env.LLM_API_KEY),
    model: process.env.LLM_MODEL || DEFAULT_MODEL,
    base_url: process.env.LLM_BASE_URL || DEFAULT_BASE_URL,
  };
}

/** Appelle un fournisseur compatible OpenAI pour répondre à une question. */
export async function askAI(question) {
  if (!process.env.LLM_API_KEY) {
    const error = new Error(
      "L'assistant IA n'est pas configuré. Ajoutez LLM_API_KEY (et éventuellement LLM_MODEL, LLM_BASE_URL) dans Settings → Environment variables.",
    );
    error.status = 503;
    error.code = 'ai_not_configured';
    throw error;
  }

  const base = (process.env.LLM_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, '');
  const model = process.env.LLM_MODEL || DEFAULT_MODEL;

  let response;
  try {
    response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 500,
        messages: [
          {
            role: 'system',
            content:
              "Tu es l'assistant de l'application ALLINONE. Réponds en français, de façon claire, utile et concise.",
          },
          { role: 'user', content: question },
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });
  } catch (cause) {
    const error = new Error("Impossible de joindre le service d'IA pour le moment.");
    error.status = 502;
    error.code = 'ai_unreachable';
    error.cause = cause;
    throw error;
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = payload?.error?.message || `HTTP ${response.status}`;
    const error = new Error(`Le service d'IA a refusé la requête : ${detail}`);
    error.status = 502;
    error.code = 'ai_provider_error';
    throw error;
  }

  const answer = payload?.choices?.[0]?.message?.content?.trim();
  if (!answer) {
    const error = new Error("Le service d'IA n'a renvoyé aucune réponse.");
    error.status = 502;
    error.code = 'ai_empty_response';
    throw error;
  }

  return { answer, model, provider: new URL(base).host };
}
