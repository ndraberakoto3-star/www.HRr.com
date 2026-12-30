import { timingSafeEqual } from 'node:crypto';

const PREMIUM_PRICE_MGA = 10000;
const PREMIUM_DAYS = 30;
const DEFAULT_RECEIVING_NUMBER = '0344072030';

export function paymentStatus() {
  return {
    provider: 'mvola',
    receiving_number: process.env.MVOLA_RECEIVING_NUMBER || DEFAULT_RECEIVING_NUMBER,
    amount: PREMIUM_PRICE_MGA,
    currency: 'MGA',
    duration_days: PREMIUM_DAYS,
    confirmation: {
      automatic: false,
      admin_token_configured: Boolean(process.env.PAYMENT_ADMIN_TOKEN),
    },
  };
}

/** Valide la référence de transaction MVola saisie par le payeur. */
export function normalizeTransactionRef(value) {
  const ref = typeof value === 'string' ? value.trim() : '';
  if (!/^[A-Za-z0-9._-]{4,64}$/.test(ref)) {
    const error = new Error('Référence de transaction invalide (4 à 64 caractères : lettres, chiffres, . _ -).');
    error.status = 400;
    error.code = 'payments_bad_reference';
    throw error;
  }
  return ref;
}

export function isPremiumActive(user, now = new Date()) {
  if (!user) return false;
  if (user.premiumUntil) return new Date(user.premiumUntil).getTime() > now.getTime();
  return Boolean(user.premium);
}

/** Confirme un paiement : prolonge l'abonnement Premium de 30 jours. */
export function confirmPremium(user, now = new Date()) {
  const currentUntil = user?.premiumUntil ? new Date(user.premiumUntil) : null;
  const start = currentUntil && currentUntil.getTime() > now.getTime() ? currentUntil : now;
  const until = new Date(start.getTime() + PREMIUM_DAYS * 86400000);
  return { ...user, premium: true, premiumUntil: until.toISOString() };
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Contrôle le jeton d'administration avant toute confirmation de paiement. */
export function assertAdminToken(provided) {
  const expected = process.env.PAYMENT_ADMIN_TOKEN;
  if (!expected) {
    const error = new Error(
      "La confirmation de paiement n'est pas configurée. Ajoutez PAYMENT_ADMIN_TOKEN dans Settings → Environment variables.",
    );
    error.status = 503;
    error.code = 'payments_confirmation_not_configured';
    throw error;
  }
  if (!provided || !safeEqual(provided, expected)) {
    const error = new Error('Jeton de confirmation invalide.');
    error.status = 401;
    error.code = 'payments_bad_token';
    throw error;
  }
}
