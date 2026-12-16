# Annonces du lancement : X, Product Hunt, Show HN

Textes préparés pour l'issue #65. Rien n'est publié par l'agent : Gauthier relit, corrige et publie lui-même. answel est ouvert au public depuis le 2026-12-16, sans annonce (`docs/decisions/2026-12-16-lancement-silencieux.md`). X et Show HN partent le 2026-12-17 entre 10h et 11h (Paris). Product Hunt est décalé au 2027-01-06 (décision de Gauthier du 2026-12-16).

Avant de publier, relire la section "Faits à vérifier par Gauthier" en fin de document : chaque chiffre, prix ou affirmation repris y est listé avec son fichier source. Deux points demandent une décision avant publication :

- l'offre fondateur s'arrête le 31/12/2026 : X et Show HN la mentionnent, la fiche Product Hunt (06/01) non ;
- l'app d'administration iOS et Android : si Apple ou Google l'ont acceptée entre-temps, mettre à jour les passages "pas encore là".

Règles suivies : aucun chiffre, client ni résultat inventé ; le nom du projet amont n'apparaît pas (voir la note de la partie Show HN) ; pas de tiret cadratin, guillemets droits, pas d'emoji.

## 1. X, compte LePLOUTOS

Le post principal part avec le film de lancement de 80 s validé le 2026-12-16 (#435, fichier `answel-launch-X.mp4`). Le fil se publie en réponses au post principal. Le deuxième paragraphe du post principal décrit le film tel qu'il est monté.

### 1.1 Post principal, anglais (avec le film)

```
I launched answel: customer support you can run from Claude Code.

In the video, a customer asks a question in the chat widget and the AI agent answers from the help center. When it can't, the conversation lands in a shared inbox, next to email. Then Claude Code goes through the open conversations over answel's MCP server: it answers what the docs cover, tags the rest for review and turns a recurring question into a help article.

answel is a chat widget, a shared inbox for chat and email, tickets, a help center, product tours, surveys, email campaigns and an AI agent. One tool.

$29/month per workspace, 3 seats included. If you subscribe before December 31, it's $19/month, and you keep that price as long as you stay subscribed.

The code is AGPL. The exact version running in production is on GitHub.

answel.com
```

### 1.2 Fil, anglais

```
1/ Why I built it.

Intercom charges per seat, then $0.99 per AI agent outcome, then from $99/month for the add-on with product tours, checklists and surveys. That's their own pricing page, read on December 16.

For a solo founder or a team of 3, that adds up fast. answel is one flat price per workspace.
```

```
2/ The MCP server is the part I use the most.

36 tools: list and search conversations, reply, leave internal notes, tag, handle tickets, write and publish help center articles, look up contacts.

OAuth for claude.ai and ChatGPT, a scoped API key for Claude Code, Cursor, VS Code or Codex. Read-only or read-write, limited to one workspace.
```

```
3/ Setup in Claude Code is one command:

claude mcp add --transport http answel https://mcp.answel.com/mcp --header "Authorization: Bearer $ANSWEL_API_KEY"

Each MCP tool is an operation of the REST API, with the same permissions, the same rate limits and the same audit log. An agent can't do more than a teammate with the same key.
```

```
4/ How it's built.

answel is a fork of an AGPL project. Since the fork I added billing, the public REST API, the MCP server, webhooks, AI translation of conversations and an agent for visitors who aren't customers yet.

Backend on Convex, admin app in Next.js 15 and React 19, widget built with Vite. The AI agent runs on Claude Haiku 5.5.
```

```
5/ For your users:

One script tag on any site, React, Vue or Next.js app. Native SDKs for iOS, Android and React Native.

The widget speaks English, French, Spanish and German. The AI agent answers from your help center and hands over to a human when it can't.

500 AI replies and 10,000 campaign emails a month are included.
```

```
6/ What's not there yet: the iOS and Android admin app. It's waiting for App Store and Google Play review.

I opened answel to the public on December 16 without announcing it, to fix issues under real use before posting this. Kirako's own site runs on it.
```

```
7/ 14-day free trial, no card.

answel.com
Source: github.com/kirako-ai/answel-source
Docs for the MCP server: answel.com/docs/mcp

Questions or bugs: the chat on answel.com, or reply here.
```

### 1.3 Post principal, français (avec le film)

```
J'ai lancé answel : le support client que tu pilotes depuis Claude Code.

Dans la vidéo, un client pose une question dans le widget et l'agent IA répond à partir du centre d'aide. Quand il ne sait pas, la conversation arrive dans une boîte de réception partagée, à côté des e-mails. Ensuite, Claude Code passe en revue les conversations ouvertes via le serveur MCP d'answel : il répond à ce que la doc couvre, tague le reste pour relecture et transforme une question récurrente en article d'aide.

answel, c'est un widget de chat, une boîte de réception partagée chat et e-mail, des tickets, un centre d'aide, des visites guidées, des sondages, des campagnes e-mail et un agent IA. Dans un seul outil.

29 € par mois et par espace, 3 sièges inclus. Si tu t'abonnes avant le 31 décembre, c'est 19 € par mois, et tu gardes ce prix tant que tu restes abonné.

Le code est sous AGPL. La version exacte qui tourne en production est sur GitHub.

answel.com
```

### 1.4 Fil, français

```
1/ Pourquoi je l'ai fait.

Intercom facture au siège, puis 0,99 $ par résultat de son agent IA, puis à partir de 99 $ par mois pour le module avec visites guidées, checklists et sondages. C'est leur page de prix, relevée le 16 décembre.

Pour un fondateur seul ou une équipe de 3, ça monte vite. answel, c'est un prix fixe par espace.
```

```
2/ Le serveur MCP, c'est la partie que j'utilise le plus.

36 outils : lister et chercher les conversations, répondre, laisser une note interne, taguer, gérer les tickets, écrire et publier les articles du centre d'aide, retrouver un contact.

OAuth pour claude.ai et ChatGPT, une clé API limitée pour Claude Code, Cursor, VS Code ou Codex. Lecture seule ou lecture-écriture, sur un seul espace.
```

```
3/ Dans Claude Code, une commande suffit :

claude mcp add --transport http answel https://mcp.answel.com/mcp --header "Authorization: Bearer $ANSWEL_API_KEY"

Chaque outil MCP est une opération de l'API REST : mêmes droits, mêmes limites de débit, même journal d'audit. Un agent ne peut pas faire plus qu'un collègue avec la même clé.
```

```
4/ Comment c'est construit.

answel est un fork d'un projet sous AGPL. Depuis le fork, j'ai ajouté la facturation, l'API REST publique, le serveur MCP, les webhooks, la traduction des conversations par l'IA et un agent pour les visiteurs qui ne sont pas encore clients.

Backend sur Convex, app d'admin en Next.js 15 et React 19, widget en Vite. L'agent IA tourne sur Claude Haiku 5.5.
```

```
5/ Côté utilisateurs :

Une balise script, sur un site ou dans une app React, Vue ou Next.js. Des SDK natifs iOS, Android et React Native.

Le widget parle anglais, français, espagnol et allemand. L'agent IA répond à partir de ton centre d'aide et passe la main à un humain quand il ne sait pas.

500 réponses IA et 10 000 e-mails de campagne par mois sont inclus.
```

```
6/ Ce qui manque encore : l'app d'admin iOS et Android. Elle attend la revue de l'App Store et de Google Play.

J'ai ouvert answel au public le 16 décembre sans rien annoncer, pour corriger sur un usage réel avant ce post. Le site de Kirako tourne déjà dessus.
```

```
7/ Essai gratuit de 14 jours, sans carte.

answel.com
Le code : github.com/kirako-ai/answel-source
La doc du serveur MCP : answel.com/docs/mcp

Le site et l'app sont en anglais. Une question, un bug : le chat sur answel.com, ou en réponse ici.
```

## 2. Product Hunt

Fiche en anglais. Les comptes et les limites de caractères ont été comptés au moment de la rédaction (entre parenthèses).

### Nom

answel

### Tagline (60 caractères max)

Proposition retenue :

```
Customer support you can run from Claude Code
```

(45 caractères)

Variante, si Product Hunt refuse un nom de produit tiers dans la tagline :

```
Customer messaging for devs, with an MCP server
```

(47 caractères)

### Description (260 caractères max)

```
Chat widget, shared inbox, tickets, help center, product tours, surveys, email campaigns and an AI agent. $29/month per workspace, 3 seats included. An MCP server lets Claude Code or Cursor work your inbox. AGPL code on GitHub.
```

(227 caractères)

### Points clés

- One flat price: $29/month per workspace with 3 seats, 500 AI replies and 10,000 campaign emails a month.
- MCP server with 36 tools at mcp.answel.com: conversations, replies, internal notes, tickets, help center articles, contacts. OAuth or scoped API key, read-only or read-write.
- Install with one script tag. Native SDKs for iOS, Android and React Native.
- AI agent that answers from your help center and hands over to a human, plus automatic translation of conversations.
- AGPL-3.0: the exact code running in production is published on GitHub.

### Visuels à fournir

Formats à vérifier sur Product Hunt au moment de créer la fiche (relevés de mémoire, non vérifiés : vignette 240 x 240, galerie 1270 x 760).

1. Vignette : le logo answel sur fond noir (`brand/`).
2. Vidéo : le film de lancement (80 s, #435), en lien YouTube.
3. Galerie, dans cet ordre :
   - Claude Code qui trie les conversations via le serveur MCP (capture tirée du film) ;
   - la boîte de réception partagée dans l'app web ;
   - le widget ouvert sur un site, avec une réponse de l'agent IA ;
   - le centre d'aide publié ;
   - une visite guidée ou un sondage dans le widget ;
   - la page des prix (29).
4. Image Open Graph existante (`brand/social/answel-og-1200x630.png`) en secours.

Aucune capture ne doit montrer de donnée d'un client ou d'un visiteur réel : utiliser un espace de démonstration.

### Premier commentaire du créateur

```
Hi Product Hunt, I'm Gauthier. I run Kirako, a small company in Paris that builds AI agents for businesses.

answel started from a simple need: talk to the users of a product without paying per seat for chat, then again for an AI agent, then again for tours and surveys. It's one tool at $29/month per workspace, 3 seats included.

What I'd like you to try is the MCP server. Connect Claude Code, Cursor or claude.ai to your workspace and ask it to go through the open conversations, draft replies from your help center, or turn a recurring question into an article. Each MCP tool is a REST API operation, with the same permissions and rate limits, so you decide what the agent can read or write.

The code is AGPL-3.0. answel is a fork of an AGPL project, and the exact code we run in production is public: github.com/kirako-ai/answel-source

Not there yet: the iOS and Android admin app, which is waiting for App Store and Google Play review.

The trial is 14 days, no card.

I'll be here all day for questions, bugs and feature requests.
```

Note : la fiche part le 06/01/2027, après la fin de l'offre fondateur, qui n'y figure donc plus. La dernière phrase engage Gauthier à répondre dans la journée : la retirer si ce n'est pas tenable.

## 3. Show HN

### Titre (80 caractères max)

```
Show HN: answel, AGPL customer messaging with an MCP server for coding agents
```

(77 caractères)

Variante plus courte :

```
Show HN: answel, an AGPL alternative to Intercom with an MCP server
```

(67 caractères)

### Texte

Hacker News n'affiche pas le Markdown : texte brut, paragraphes séparés par une ligne vide, liens en clair.

```
Hi HN, I'm Gauthier. answel is a hosted customer messaging tool for developers and small SaaS teams: chat widget, shared inbox (chat and email), tickets, help center, product tours, tooltips, checklists, surveys, email campaigns and an AI agent.

Code: https://github.com/kirako-ai/answel-source (AGPL-3.0)
Site: https://answel.com

Where it comes from: answel is a fork of an AGPL project. The repo above is a filtered mirror of our working repo and contains the exact code deployed in production, with a "Source" link in the app and in the widget, as the AGPL requires for a network service.

What I added since the fork: Stripe billing, per-workspace AI quotas and usage metering, a public REST API (OpenAPI 3.1), signed webhooks (Standard Webhooks), an MCP server, AI translation of conversations, and an agent that talks to visitors who aren't customers yet.

Stack:
- Backend: Convex (database, functions, realtime), on Convex Cloud, US region.
- Admin app: Next.js 15, React 19.
- Widget: React, built with Vite, served from a CDN. It only opens a realtime connection when the visitor opens the chat or has a conversation running, so pages that just load the widget don't hold a websocket.
- AI: Claude Haiku 5.5 for agent replies and translation, OpenAI embeddings for help center search.
- Native SDKs for iOS (Swift), Android (Kotlin) and React Native.

The MCP server is at https://mcp.answel.com/mcp (streamable HTTP, stateless). It exposes 36 tools: list and search conversations, reply, internal notes, tags, tickets, help center articles and translations, contacts. Each tool maps to a REST API operation and goes through the same permission checks, rate limits (600 requests a minute per workspace) and audit log. Auth is OAuth for claude.ai and ChatGPT, or an API key scoped to one workspace with read or read_write access for Claude Code, Cursor, VS Code or your own agents. Docs: https://answel.com/docs/mcp

Pricing: $29/month per workspace (29 EUR in Europe), 3 seats, 500 AI replies and 10,000 campaign emails a month included, extra seats $9/month. 14-day trial without a card, no permanent free plan. Workspaces that subscribe before December 31, 2026 pay $19/month for as long as they stay subscribed.

Not there yet: the iOS and Android admin app is waiting for App Store and Google Play review. The site, docs and admin app are in English only; the widget speaks English, French, Spanish and German. There is no self-hosting guide yet: the code is there, but running it yourself means setting up your own Convex deployment and the other services without a written path.

I'd especially like feedback on the MCP tool design and on what's missing for you to switch from what you use today.
```

### Note sur le projet amont

Le texte écrit "a fork of an AGPL project" sans le nommer, comme le veut la règle du dépôt (le nom ne doit pas apparaître dans le produit, décision du 2026-12-05). Sur Hacker News, la première question sera probablement "fork de quoi ?", et la réponse se lit dans les en-têtes de copyright et le `LICENSE` du miroir public. Deux options pour Gauthier :

- garder la formule et, si quelqu'un demande, répondre en commentaire en nommant le projet et en renvoyant au miroir ;
- nommer le projet dès le texte, par transparence : à décider par Gauthier, puisque cela déroge à la règle du 2026-12-05.

Recommandation de l'agent : la première option. Ne pas contacter l'auteur du projet amont ni commenter sur son dépôt (règle du dépôt).

## 4. Faits à vérifier par Gauthier

Chaque affirmation reprise dans les textes ci-dessus, avec sa source dans le dépôt. Les lignes marquées "à confirmer" ne sont pas établies par un fichier du dépôt ou présentent un écart entre deux sources.

| Affirmation | Où elle apparaît | Source | Etat |
|---|---|---|---|
| 29 $ ou 29 € par mois et par espace, hors taxes, 3 sièges inclus | X, PH, HN | `apps/site/lib/pricing.ts`, `docs/produit.md` | |
| Siège en plus : 9 par mois | HN | `apps/site/lib/pricing.ts` | |
| 500 réponses IA par mois incluses | X, PH, HN | `apps/site/lib/pricing.ts`, `docs/produit.md` | |
| 10 000 e-mails de campagne par mois inclus | X, PH, HN | `apps/site/lib/pricing.ts` | |
| Prix fondateur 19 par mois pour un abonnement souscrit au plus tard le 31/12/2026, conservé tant que l'abonnement reste actif | X, HN | `docs/decisions/2026-12-14-prix-fondateur-date-limite.md`, `docs/decisions/2026-12-13-prix-fondateur-et-role-agent.md` | A retirer si les annonces partent après le 31/12 |
| Essai de 14 jours sans carte, pas de plan gratuit permanent | X, PH, HN | `apps/site/lib/pricing.ts`, `docs/produit.md` | |
| Code sous AGPL-3.0, code exact de production publié dans `kirako-ai/answel-source`, lien "Source" dans l'app et le widget | X, PH, HN | `docs/decisions/2026-12-14-levee-embargo.md`, `docs/produit.md`, `docs/decisions.md` (2026-12-06, conformité AGPL) | |
| answel est un fork d'un projet sous AGPL | X, PH, HN | `AGENTS.md`, `docs/etat-initial.md` | |
| Ajouts depuis le fork : facturation, quotas IA, API REST, webhooks, serveur MCP, traduction IA, agent visiteurs | X, HN | `docs/etat-initial.md` (ligne "Facturation, clé IA par espace..., API REST publique, serveur MCP, traductions, agent pour visiteurs non clients", liste de ce qui manquait au fork) | Webhooks absents de cette liste : à confirmer qu'ils n'existaient pas au fork |
| Intercom : prix au siège, Fin à 0,99 $ par résultat, module Proactive Support Plus à partir de 99 $ par mois (visites, checklists, sondages), relevé le 13/12/2026 | X (fil 1/) | `apps/site/lib/competitors.ts` | Revérifié sur intercom.com/pricing le 2026-12-16 : 0,99 $ par "outcome", Proactive Support Plus à partir de 99 $ par espace et par mois |
| Serveur MCP à `https://mcp.answel.com/mcp`, HTTP streamable sans session, OAuth ou clé API, lecture ou lecture-écriture, limité à un espace | X, PH, HN | `apps/site/content/docs/mcp.mdx` | |
| 36 outils MCP | X, PH, HN | `packages/convex/convex/mcp/tools.ts` (36 noms d'outils distincts comptés le 2026-12-16) | Recompter si des outils sont ajoutés |
| Chaque outil MCP est une opération de l'API REST : mêmes droits, limites (600 requêtes par minute et par espace) et journal d'audit | X, PH, HN | `apps/site/content/docs/mcp.mdx` | |
| Commande `claude mcp add ...` | X (fil 3/) | `apps/site/content/docs/mcp.mdx` | |
| Clients compatibles cités : Claude Code, claude.ai, ChatGPT, Cursor, VS Code, Codex | X, PH, HN | `apps/site/content/docs/mcp.mdx` | |
| API REST décrite en OpenAPI 3.1, webhooks signés au format Standard Webhooks | HN | `apps/site/app/(home)/page.tsx` (rangée "Works with") | |
| Backend Convex sur Convex Cloud, région Etats-Unis | X, HN | `docs/decisions.md` (2026-12-06, hébergement de production) | |
| App d'admin Next.js 15 et React 19, widget React et Vite | X, HN | `apps/web/package.json`, `apps/widget/package.json` | |
| Widget servi par un CDN, connexion temps réel ouverte seulement à l'ouverture du chat ou pendant une conversation | HN | `docs/decisions.md` (2026-12-06, hébergement de production) | Décision : confirmer que le code le fait bien en production |
| Agent IA et traduction sur Claude Haiku 5.5, embeddings OpenAI | X, HN | `docs/decisions.md` (2026-12-08), `packages/convex/convex` (`claude-haiku-5-5`, `text-embedding-3-small`) | |
| Agent IA qui répond depuis le centre d'aide et passe la main à un humain | X, PH | `docs/produit.md`, `apps/site/app/(home)/page.tsx` | |
| Widget en anglais, français, espagnol et allemand | X, HN | `docs/produit.md`, `apps/widget/src/i18n/messages/` (de, en, es, fr) | |
| Site, documentation et app en anglais seulement | X (FR), HN | `docs/produit.md` | |
| Installation par une balise script, y compris dans une app React, Vue ou Next.js | X, PH | `apps/site/content/docs/quickstart.mdx` | La doc précise qu'il n'y a pas de paquet npm pour le widget web, alors que `docs/produit.md` parle d'un paquet npm : les textes ne citent pas npm |
| SDK natifs iOS (Swift), Android (Kotlin), React Native | X, PH, HN | `docs/decisions/2026-12-15-lancement-sans-stores.md` ("Les SDK mobiles, déjà publiés"), `apps/site/app/(home)/page.tsx` | A confirmer : `2026-12-16-lancement-silencieux.md` dit que l'app et les SDK mobiles (#20, #36) sont traités la semaine prochaine. Si les SDK ne sont pas publiés sur Maven Central, npm et `answel-ios`, retirer ou écrire "coming soon" |
| App d'admin iOS et Android en attente de la revue des stores | X, PH, HN | `docs/decisions/2026-12-15-lancement-sans-stores.md`, issue #36 (ouverte le 2026-12-16) | Vérifier l'état des revues le jour de la publication |
| Ouvert au public le 16/12/2026 sans annonce | X | `docs/decisions/2026-12-16-lancement-silencieux.md` | |
| Le site de Kirako (kirako.ai) tourne sur answel | X | `docs/decisions/2026-12-16-lancement-silencieux.md`, issue #426 (fermée) | Vérifier que le widget est bien en ligne sur kirako.ai |
| Le chat sur answel.com sert au support | X | `docs/produit.md` (partie Support) | |
| Kirako : petite société à Paris qui construit des agents IA pour les entreprises | PH | Instructions de Gauthier (`CLAUDE.md` personnel) | |
| Le serveur MCP est "la partie que j'utilise le plus" | X (fil 2/) | Aucune : avis attribué à Gauthier | A confirmer ou reformuler par Gauthier |
| Description du film (l'agent IA répond depuis le centre d'aide, la conversation arrive dans la boîte partagée, Claude Code trie via MCP, répond, tague et publie un article) | X (post principal) | Film validé le 2026-12-16 (#435) | Conforme au montage final |
| Formats des visuels Product Hunt (240 x 240, 1270 x 760) | PH | Aucune : relevés de mémoire | A vérifier sur Product Hunt |

Ecart relevé entre deux sources, sans effet sur les textes : `docs/produit.md` donne l'IA au-delà du quota à "1 € les 100", alors que le site (`apps/site/lib/pricing.ts`) vend des packs prépayés (9 pour 1 000 réponses, valables 12 mois). Les textes ne citent pas le prix du dépassement. Mettre `docs/produit.md` à jour si les packs sont la règle en vigueur.
