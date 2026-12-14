# Worker de géolocalisation (geo.answel.com)

Remplace l'appel à ip-api.com (#109). Le widget appelle `https://geo.answel.com/` au chargement. Le Worker renvoie la ville, la région, le pays et son code, lus dans `request.cf`, que Cloudflare calcule déjà pour chaque requête. Aucune adresse IP ne part chez un tiers : Cloudflare, déjà sous-traitant pour le CDN du widget, la voit de toute façon. Le Worker n'enregistre rien et ses journaux sont désactivés.

Réponse : `{ "city": "Paris", "region": "Île-de-France", "country": "France", "countryCode": "FR" }`, chaque champ pouvant valoir `null`.

## Déploiement

Déployé le 2026-12-09 par l'API Cloudflare (connecteur Cloudflare de l'agent, compte Kirako), avec le même code et les mêmes réglages que `wrangler.jsonc` : journaux désactivés, pas d'adresse workers.dev, domaine personnalisé `geo.answel.com`. Pour une mise à jour, à faire à la main, avec l'accord de Gauthier, depuis ce dossier, connecté au compte Cloudflare de Kirako (zone answel.com) :

```bash
npx wrangler deploy
```

Le domaine personnalisé `geo.answel.com` est créé par Wrangler (enregistrement DNS et certificat). Contrôle : `curl https://geo.answel.com/` renvoie le JSON ci-dessus pour sa propre connexion.

Coût : plan Workers gratuit, 100 000 requêtes par jour (une par chargement de widget). Au-delà, Workers Paid à 5 $ par mois, 10 millions de requêtes incluses (relevé du 2026-12-09).
