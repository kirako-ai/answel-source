# Captures produit answel (espace de démo "Lumen")

Captures réelles de l'application d'administration (`apps/web`) et du widget de chat (`apps/widget`) générées avec Playwright (Chromium, `deviceScaleFactor: 2`, PNG) sur le backend de test `answel-test` (`https://healthy-newt-437.convex.cloud`), destinées aux maquettes de la page d'accueil.

## Espace de démonstration

- **Workspace** : `Lumen` (SaaS fictif d'outils pour développeurs)
- **Agent** : `Gauthier` (compte de test en `@test.example.com`)
- **Contenu fictif** : 8 conversations de contacts fictifs (statuts `open`, `AI handled`, `AI handoff`, `snoozed`, `resolved`), 1 fil complet (question contact, réponse de l'agent IA citant deux articles du centre d'aide, suivi humain et note interne), 7 articles publiés répartis dans 3 collections (`SDK & Integration`, `Webhooks & API`, `Workspace & Domains`), 4 tickets, réglages de l'agent IA et du widget (`#111827`). Aucune donnée client réelle.

## Fichiers produits

| Fichier                    | Route capturée                  | Thème          | Viewport (export 2×)  | Contenu                                                                                                      |
| -------------------------- | ------------------------------- | -------------- | --------------------- | ------------------------------------------------------------------------------------------------------------ |
| `inbox-dark.png`           | `/inbox`                        | Sombre         | 1440×900 (2880×1800)  | Boîte de réception 3 colonnes, fil Mia Chen (IA + suivi humain + note interne) sélectionné. Visuel principal |
| `inbox-light.png`          | `/inbox`                        | Clair          | 1440×900 (2880×1800)  | Même écran en thème clair                                                                                    |
| `conversation-ai-dark.png` | `/inbox` (panneau fil)          | Sombre         | ~1080×760 (2160×1520) | Cadrage serré sur le fil de Mia Chen : question, réponse IA avec sources, suivi agent et note interne        |
| `help-center-dark.png`     | `/articles`                     | Sombre         | 1440×900 (2880×1800)  | Gestion des articles et import Markdown dans l'admin (7 articles, 3 collections)                             |
| `help-center-public.png`   | `/hc/gauthier-demo-s-workspace` | Clair (neutre) | 1440×900 (2880×1800)  | Centre d'aide public de Lumen (recherche, 3 collections, liste des articles)                                 |
| `tickets-dark.png`         | `/tickets`                      | Sombre         | 1440×900 (2880×1800)  | Liste des 4 tickets couvrant les statuts `Submitted`, `In Progress`, `Waiting` et `Resolved`                 |
| `settings-ai-dark.png`     | `/settings` (`#ai-agent`)       | Sombre         | 1440×900 (2880×1800)  | Réglages de l'agent IA (activé, sources de connaissances, seuil 72 %, personnalité, transfert)               |
| `widget-open.png`          | `/widget-demo`                  | Clair (neutre) | 1280×800 (2560×1600)  | Widget ouvert sur la page de démonstration affichant une conversation avec réponse IA et sources cliquables  |
| `widget-crop.png`          | `/widget-demo` (`.answel-chat`) | Clair (neutre) | 380×560 (760×1120)    | Capture isolée du panneau widget seul (fond transparent sur les coins arrondis)                              |
| `inbox-mobile-dark.png`    | `/inbox`                        | Sombre         | 390×844 (780×1688)    | Vue mobile responsive du fil de conversation Mia Chen                                                        |
