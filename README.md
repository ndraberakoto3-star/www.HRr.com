# ALLINONE GLOBAL

Application full-stack en français : réseau social, assistant IA, traduction, notes,
calculatrice, conversion de devise et abonnement Premium (MVola).

- **Serveur** : Node.js + Express 5, stockage JSON (`data/db.json`, chemin surchargeable par `DATA_FILE`).
- **Client** : HTML/CSS/JS léger servi par le serveur ; `npm run build` copie `public/` vers `dist/`.

## Pages

- `/` : application principale (réseau social, assistant IA, traduction, notes, Premium MVola).
- `/espace.html` : ALLINONE GLOBAL v5.0 — espace personnel hors-ligne (recherche, historique,
  tâches, notes, agenda, budget, calculatrice, conversion de longueur, dictionnaire, paramètres
  FR/MG/EN), données conservées en `localStorage`.

## Lancer localement

```bash
npm install
npm run build
npm start          # http://localhost:3000
npm test           # tests API (node --test)
```

## API

| Méthode | Route | Rôle |
| --- | --- | --- |
| GET | `/api/health` |État du serveur, de l'IA, de la traduction, des devises et de MVola |
| GET/POST | `/api/posts` | Fil partagé, publications |
| POST | `/api/posts/:id/like` | Like persistant |
| GET/POST | `/api/notes` | Notes personnelles (`owner`) |
| PATCH/DELETE | `/api/notes/:id` | Cocher / supprimer une note (`owner`) |
| GET/POST | `/api/messages` | Messagerie entre utilisateurs |
| GET/POST | `/api/profile` | Profil, statut Premium et statistiques |
| POST | `/api/ai/ask` | Assistant IA réel (compatible OpenAI) : `{ question, language?, history? }`, langues `fr`, `mg`, `en` ou `auto` |
| POST | `/api/translate` | Traduction réelle MyMemory (10 langues, source `auto`) |
| POST | `/api/calc` | Calculatrice arithmétique sécurisée (sans `eval`) |
| GET | `/api/rates?currency=EUR` | Conversion du prix de référence 10 000 MGA (open.er-api.com) |
| GET | `/api/payments/mvola?name=` | Configuration MVola + paiements déclarés |
| POST | `/api/payments/mvola/declare` | Déclare un paiement (référence de transaction) — n'active rien |
| POST | `/api/payments/mvola/confirm` | Confirmation administrateur (`x-admin-token`) — active 30 jours Premium |

## Configuration (Settings → Environment variables)

| Variable | Rôle |
| --- | --- |
| `LLM_API_KEY` | Clé du fournisseur compatible OpenAI — active l'assistant IA (sinon 503 explicite `ai_not_configured`) |
| `LLM_MODEL` | Optionnel, modèle appelé (défaut `gpt-4o-mini`) |
| `LLM_BASE_URL` | Optionnel, endpoint compatible OpenAI (défaut `https://api.openai.com/v1`) |
| `PAYMENT_ADMIN_TOKEN` | Jeton pour confirmer un paiement MVola (`/api/payments/mvola/confirm`) |
| `MVOLA_RECEIVING_NUMBER` | Optionnel, numéro de réception MVola (défaut `0344072030`) |

La traduction (MyMemory) et la conversion de devise (open.er-api.com) fonctionnent sans clé.

## Assistant IA

Le serveur appelle `${LLM_BASE_URL}/chat/completions` avec `Authorization: Bearer $LLM_API_KEY`
et le modèle `LLM_MODEL` : toute réponse affichée vient du fournisseur, sans simulation.

- Langues : français (`fr`), malgache (`mg`), anglais (`en`). Le client envoie la langue
  de l'interface (`language`), sinon `auto` détecte la langue de la question ; la réponse
  est toujours produite dans cette langue.
- Contexte : le client transmet les 6 derniers échanges (`history`), le serveur ignore
  tout rôle autre que `user`/`assistant`.
- Erreurs explicites : 401/403 → `ai_provider_auth` (vérifier `LLM_API_KEY`),
  404 → `ai_provider_model` (vérifier `LLM_MODEL` / `LLM_BASE_URL`),
  429 → `ai_provider_quota` (limite ou crédit fournisseur).
- Compatibilité : si le modèle refuse `max_tokens`, le serveur réessaie avec
  `max_completion_tokens`.


## Paiement MVola

1. L'utilisateur paie 10 000 MGA au numéro de réception affiché, puis déclare la référence
   de sa transaction (`POST /api/payments/mvola/declare`).
2. Le paiement est enregistré en `pending_confirmation` ; **aucun Premium n'est activé**.
3. Un administrateur confirme la transaction avec `POST /api/payments/mvola/confirm`
   et l'en-tête `x-admin-token`. L'abonnement Premium est alors activé pour 30 jours.

Aucune transaction inventée : sans jeton administrateur configuré, la confirmation répond
503 `payments_confirmation_not_configured`. Le service MVola n'étant pas connecté par API
(identifiants marchands), la confirmation reste manuelle et tracée.
