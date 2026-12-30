# ALLINONE 🌍

Application web mobile-first en français : réseau social, assistant IA, traducteur, notes d'organisation, profil et abonnement Premium (Airtel Money).

## Stack

- Node.js (ESM) + Express : un seul serveur sert le client et l'API sur `0.0.0.0:$PORT`.
- Stockage : fichier JSON (`data/db.json`, chemin surchargeable via `DATA_FILE`), écritures atomiques et sérialisées.
- Client : HTML/CSS/JS statiques dans `public/`, copiés dans `dist/` par `npm run build`.

## Scripts

| Commande | Rôle |
| --- | --- |
| `npm run build` | Copie `public/` vers `dist/` |
| `npm start` | Démarre le serveur (port `PORT`, défaut 3000) |
| `npm test` | Tests API avec `node --test` |

## API

| Méthode | Route | Description |
| --- | --- | --- |
| GET | `/api/health` | État des intégrations (IA, traduction, paiement) |
| GET | `/api/posts` | Fil du réseau social (plus récent d'abord) |
| POST | `/api/posts` | Publier `{ author, text }` |
| POST | `/api/posts/:id/like` | Liker une publication |
| GET | `/api/notes?owner=` | Notes d'un utilisateur |
| POST | `/api/notes` | Créer `{ owner, text }` |
| PATCH | `/api/notes/:id` | Cocher/décocher `{ owner, done }` |
| DELETE | `/api/notes/:id?owner=` | Supprimer une note |
| GET | `/api/messages?user=&with=` | Conversation entre deux utilisateurs |
| POST | `/api/messages` | Envoyer `{ from, to, text }` |
| GET / POST | `/api/profile` | Lire / enregistrer `{ name }` |
| POST | `/api/ai/ask` | Question à l'assistant `{ question }` |
| POST | `/api/translate` | Traduire `{ text, from, to }` (fr, en, mg, es) |
| POST | `/api/payments/airtel` | Initier un paiement Premium `{ name, msisdn }` |

## Variables d'environnement

| Variable | Requise | Rôle |
| --- | --- | --- |
| `LLM_API_KEY` | Non | Clé du fournisseur compatible OpenAI pour l'assistant IA |
| `LLM_MODEL` | Non | Modèle utilisé (défaut `gpt-4o-mini`) |
| `LLM_BASE_URL` | Non | URL de base compatible OpenAI (défaut `https://api.openai.com/v1`) |
| `AIRTEL_MONEY_CLIENT_ID` | Non | Identifiant OAuth2 Airtel Africa |
| `AIRTEL_MONEY_CLIENT_SECRET` | Non | Secret OAuth2 Airtel Africa |
| `AIRTEL_MONEY_COUNTRY` | Non | Pays Airtel (défaut `MG`) |
| `AIRTEL_MONEY_CURRENCY` | Non | Devise (défaut `MGA`) |
| `AIRTEL_MONEY_BASE_URL` | Non | URL de l'API Airtel (défaut `https://openapi.airtel.africa`) |
| `DATA_FILE` | Non | Chemin du fichier de données (défaut `data/db.json`) |
| `PORT` | Non | Port d'écoute (défaut `3000`) |

Ajoutez ces variables dans **Settings → Environment variables** de l'application déployée.

Comportement sans clés :

- Assistant IA → `503` avec `code: "ai_not_configured"` (aucune réponse simulée).
- Paiement Airtel Money → `503` avec `code: "payments_not_configured"` (aucun faux succès).
- Traduction → API publique MyMemory, aucune clé requise (quota gratuit limité).

## Limites connues

- Les identités sont des noms d'affichage choisis par l'utilisateur (pas de comptes ni de mots de passe) : la messagerie et le profil sont donc ouverts à toute personne connaissant un nom.
- L'activation Premium après paiement confirmé n'est pas branchée (nécessite un callback Airtel signé) ; le profil reste « Gratuit ».
- Le stockage JSON suppose un système de fichiers persistant ; sur une offre sans disque persistant, les données sont perdues au redéploiement.
