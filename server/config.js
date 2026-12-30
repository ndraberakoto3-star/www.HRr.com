import dotenv from 'dotenv';

dotenv.config();

function asBool(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(value).trim());
}

export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: (process.env.DATABASE_URL || '').trim(),
  caCert: (process.env.SUPABASE_DB_CA_CERT || '').trim(),
  sqlitePath: (process.env.SQLITE_PATH || 'data/app.sqlite').trim(),
  sessionDays: 30,
  premium: {
    planId: 'premium_monthly',
    name: 'ALLINONE GLOBAL Premium',
    priceMGA: 10000,
    currency: 'MGA',
    durationDays: 30,
  },
  paymentRequestTtlMinutes: 30,
};

/**
 * Normalize a Malagasy mobile number to local 10-digit form: 0341234567.
 * Accepts 0341234567, 034 12 345 67, +261341234567, 261341234567, 341234567.
 * Returns '' when the number is not a valid Malagasy mobile number.
 */
export function normalizeMsisdn(input) {
  if (input === undefined || input === null) return '';
  let digits = String(input).replace(/[^\d]/g, '');
  if (digits.startsWith('261')) digits = `0${digits.slice(3)}`;
  else if (digits.length === 9 && digits.startsWith('3')) digits = `0${digits}`;
  if (!/^0(32|33|34|37|38)\d{7}$/.test(digits)) return '';
  return digits;
}

/**
 * MVola payment gateway configuration. Read at call time so tests and runtime
 * environment changes are always honoured. Secrets are never sent to clients.
 */
export function getMvolaConfig() {
  const consumerKey = (process.env.MVOLA_CONSUMER_KEY || '').trim();
  const consumerSecret = (process.env.MVOLA_CONSUMER_SECRET || '').trim();
  const merchantMsisdn = normalizeMsisdn((process.env.MVOLA_MERCHANT_MSISDN || '').trim());
  const partnerName = (process.env.MVOLA_PARTNER_NAME || '').trim();
  const sandbox = asBool(process.env.MVOLA_SANDBOX, true);
  const baseUrl = ((process.env.MVOLA_API_BASE_URL || '').trim() || (sandbox ? 'https://devapi.mvola.mg' : 'https://api.mvola.mg')).replace(/\/+$/, '');
  const appUrl = (process.env.APP_PUBLIC_URL || '').trim().replace(/\/+$/, '');
  const callbackUrl = (process.env.MVOLA_CALLBACK_URL || '').trim() || (appUrl ? `${appUrl}/api/mvola/callback` : '');
  const currency = (process.env.MVOLA_CURRENCY || 'Ar').trim();
  const scope = (process.env.MVOLA_TOKEN_SCOPE || 'EXT_INT_MVOLA_SCOPE').trim();

  const missing = [];
  if (!consumerKey) missing.push('MVOLA_CONSUMER_KEY');
  if (!consumerSecret) missing.push('MVOLA_CONSUMER_SECRET');
  if (!merchantMsisdn) missing.push('MVOLA_MERCHANT_MSISDN');
  if (!partnerName) missing.push('MVOLA_PARTNER_NAME');

  return {
    consumerKey,
    consumerSecret,
    merchantMsisdn,
    partnerName,
    sandbox,
    baseUrl,
    callbackUrl,
    currency,
    scope,
    missing,
    configured: missing.length === 0,
  };
}

export function publicPaymentConfig() {
  const cfg = getMvolaConfig();
  return {
    provider: 'mvola',
    configured: cfg.configured,
    sandbox: cfg.sandbox,
    merchantNumber: cfg.merchantMsisdn || null,
    partnerName: cfg.partnerName || null,
    missing: cfg.missing,
    priceMGA: config.premium.priceMGA,
    currency: config.premium.currency,
    providerCurrency: cfg.currency,
    durationDays: config.premium.durationDays,
    requestTtlMinutes: config.paymentRequestTtlMinutes,
  };
}
