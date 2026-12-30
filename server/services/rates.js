const ENDPOINT = 'https://open.er-api.com/v6/latest/MGA';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export const BASE_PRICE_MGA = 10000;
export const SUPPORTED_CURRENCIES = ['MGA', 'EUR', 'USD', 'GBP', 'CAD', 'CHF', 'JPY', 'CNY', 'ZAR', 'KES'];

let cache = null; // { rates, fetchedAt, updatedAt }

export function ratesStatus() {
  return {
    provider: 'open.er-api.com',
    base: 'MGA',
    amount: BASE_PRICE_MGA,
    currencies: SUPPORTED_CURRENCIES,
  };
}

function unavailable(cause) {
  const error = new Error('La conversion de devise est indisponible pour le moment.');
  error.status = 502;
  error.code = 'rates_unavailable';
  if (cause) error.cause = cause;
  return error;
}

async function loadRates() {
  const now = Date.now();
  if (cache && now - cache.fetchedAt < CACHE_TTL_MS) return cache;
  try {
    const response = await fetch(ENDPOINT, { signal: AbortSignal.timeout(8000) });
    const payload = await response.json().catch(() => null);
    if (!response.ok || payload?.result !== 'success' || !payload?.rates) throw new Error(`HTTP ${response.status}`);
    cache = {
      rates: payload.rates,
      fetchedAt: now,
      updatedAt: payload.time_last_update_utc || null,
    };
    return cache;
  } catch (cause) {
    if (cache) return { ...cache, stale: true };
    throw unavailable(cause);
  }
}

function formatMoney(amount, currency) {
  const digits = currency === 'MGA' ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : { minimumFractionDigits: 0, maximumFractionDigits: 2 };
  const number = new Intl.NumberFormat('fr-FR', digits).format(amount).replace(/[\u202f\u00a0]/g, ' ');
  return `${number} ${currency}`;
}

/** Convertit le prix de référence (10 000 MGA) dans la devise demandée. */
export async function convertPrice(currencyInput) {
  const currency = String(currencyInput || 'MGA').toUpperCase();
  if (!SUPPORTED_CURRENCIES.includes(currency)) {
    const error = new Error(`Devise non prise en charge (${SUPPORTED_CURRENCIES.join(', ')}).`);
    error.status = 400;
    error.code = 'rates_bad_currency';
    throw error;
  }

  if (currency === 'MGA') {
    return {
      currency,
      amount: BASE_PRICE_MGA,
      formatted: formatMoney(BASE_PRICE_MGA, 'MGA'),
      rate: 1,
      indicative: false,
      provider: 'fixed',
      base: { amount: BASE_PRICE_MGA, currency: 'MGA' },
      updatedAt: null,
      stale: false,
    };
  }

  const data = await loadRates();
  const rate = Number(data.rates[currency]);
  if (!Number.isFinite(rate) || rate <= 0) throw unavailable();

  const amount = Math.round(BASE_PRICE_MGA * rate * 100) / 100;
  return {
    currency,
    amount,
    formatted: formatMoney(amount, currency),
    rate,
    indicative: true,
    provider: 'open.er-api.com',
    base: { amount: BASE_PRICE_MGA, currency: 'MGA' },
    updatedAt: data.updatedAt || null,
    stale: Boolean(data.stale),
  };
}
