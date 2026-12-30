const DEFAULT_BASE_URL = 'https://openapi.airtel.africa';
const PREMIUM_PRICE = 10000;

export function airtelStatus() {
  const configured = Boolean(
    process.env.AIRTEL_MONEY_CLIENT_ID && process.env.AIRTEL_MONEY_CLIENT_SECRET,
  );
  return {
    configured,
    provider: 'airtel_money',
    amount: PREMIUM_PRICE,
    currency: process.env.AIRTEL_MONEY_CURRENCY || 'MGA',
    country: process.env.AIRTEL_MONEY_COUNTRY || 'MG',
  };
}

/**
 * Initie un paiement Airtel Money (collection) pour l'abonnement Premium.
 * Sans identifiants Airtel, l'appel est refusé explicitement : aucun faux succès.
 */
export async function initiateAirtelPayment({ name, msisdn }) {
  const status = airtelStatus();
  if (!status.configured) {
    const error = new Error(
      "Le paiement Airtel Money n'est pas encore connecté. Ajoutez AIRTEL_MONEY_CLIENT_ID et AIRTEL_MONEY_CLIENT_SECRET (plus AIRTEL_MONEY_COUNTRY et AIRTEL_MONEY_CURRENCY) dans Settings → Environment variables.",
    );
    error.status = 503;
    error.code = 'payments_not_configured';
    throw error;
  }

  const base = (process.env.AIRTEL_MONEY_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, '');
  const country = status.country;
  const currency = status.currency;
  const reference = `ALLINONE-${Date.now()}`;

  let tokenResponse;
  try {
    tokenResponse = await fetch(`${base}/auth/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: '*/*' },
      body: JSON.stringify({
        client_id: process.env.AIRTEL_MONEY_CLIENT_ID,
        client_secret: process.env.AIRTEL_MONEY_CLIENT_SECRET,
        grant_type: 'client_credentials',
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (cause) {
    const error = new Error('Airtel Money est injoignable pour le moment.');
    error.status = 502;
    error.code = 'payments_unreachable';
    error.cause = cause;
    throw error;
  }

  const tokenPayload = await tokenResponse.json().catch(() => null);
  const token = tokenPayload?.access_token;
  if (!tokenResponse.ok || !token) {
    const error = new Error("Authentification Airtel Money refusée : vérifiez les identifiants de l'API.");
    error.status = 502;
    error.code = 'payments_auth_failed';
    throw error;
  }

  const digits = msisdn.replace(/\D/g, '');
  const subscriber = digits.startsWith(country) ? digits : `${country}${digits}`;

  let paymentResponse;
  try {
    paymentResponse = await fetch(`${base}/merchant/v1/payments/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: '*/*',
        'X-Country': country,
        'X-Currency': currency,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        reference,
        subscriber: { country, currency, msisdn: subscriber },
        transaction: {
          amount: PREMIUM_PRICE,
          country,
          currency,
          id: reference,
        },
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (cause) {
    const error = new Error('Airtel Money est injoignable pour le moment.');
    error.status = 502;
    error.code = 'payments_unreachable';
    error.cause = cause;
    throw error;
  }

  const paymentPayload = await paymentResponse.json().catch(() => null);
  const accepted = paymentResponse.ok && paymentPayload?.status?.success === true;
  if (!accepted) {
    const detail = paymentPayload?.status?.message || paymentPayload?.status?.code || `HTTP ${paymentResponse.status}`;
    const error = new Error(`Airtel Money a refusé la demande de paiement : ${detail}`);
    error.status = 502;
    error.code = 'payments_rejected';
    throw error;
  }

  return {
    reference,
    provider: 'airtel_money',
    amount: PREMIUM_PRICE,
    currency,
    message: `Demande envoyée à ${name}. Confirmez le paiement de ${PREMIUM_PRICE} ${currency} depuis votre téléphone.`,
    transaction_id: paymentPayload?.status?.response_code || paymentPayload?.data?.transaction?.id || null,
  };
}
