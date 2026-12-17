# Identité answel

L'identité visuelle d'answel : logo, couleurs, typographie et règles d'usage. Les fichiers sont dans `brand/`. La décision et ses raisons sont dans `docs/decisions.md` (2026-12-08).

Validé par Gauthier le 2026-12-08 : la direction "Terminal", le pictogramme, la couleur d'accent et l'écriture du nom. Validés le 2026-12-13 : les écrans maquettés de #51 (site, prix, documentation, boîte de réception, réglages, widget sur un site client), rangée "Écrans maquettés (#51)" du canvas.

Canvas de travail (recherche, trois directions, variantes) : https://claude.ai/artifact/JCPH2kcAVadobFHbJp97Dv

## Principes

Même famille que Resend, Browser Use et AgentMail : fond noir, une seule famille de polices, le code et le produit comme illustration, presque pas de couleur.

- Sombre par défaut, thème clair disponible.
- Une seule couleur d'accent, le cyan, utilisée rarement : bouton principal, pictogramme, statut "AI answered", liens dans le texte.
- Geist pour tout, Geist Mono pour le code, les étiquettes et les badges.
- Etiquettes en capitales mono, schémas en pointillés, captures du produit plutôt qu'illustrations.
- Titres courts et littéraux ("Customer messaging for developers.").
- Le widget ne porte pas la marque answel (ni logo ni cyan) et prend les couleurs du client, mais suit la grammaire answel : neutres, rayons, bordures fines, mono, sans dégradé ni emoji (décision du 2026-12-17, maquette `docs/design/widget-maquette-v1.html`).

## Logo

Le logo associe le pictogramme et le nom.

- Pictogramme : une bulle de dialogue avec un curseur de saisie, une réponse en train de s'écrire. La queue de la bulle part en bas à gauche, du côté de celui qui répond.
- Nom : "answel", toujours en minuscules, Geist SemiBold (600), interlettrage -0,05 em. Le nom est vectorisé dans les fichiers : il ne dépend d'aucune police installée.

Construction du logo complet, en prenant pour unité la hauteur du "l" :

- le corps de la bulle fait 0,85 fois la hauteur du "l", son bas est posé sur la ligne de base, la queue descend en dessous comme un jambage ;
- l'espace entre la bulle et le nom vaut 0,3 fois la hauteur du "l".

Zone de protection : autour du logo, laisser au moins la hauteur du corps de la bulle. Taille minimale : 80 px de large pour le logo complet, 16 px pour le pictogramme seul.

### Variantes

| Fichier                                        | Usage                                                   |
| ---------------------------------------------- | ------------------------------------------------------- |
| `logo/answel-logo-on-dark.svg`                 | Version principale, sur fond sombre                     |
| `logo/answel-logo-on-light.svg`                | Sur fond clair : bulle noire, curseur cyan              |
| `logo/answel-logo-white.svg`, `-black.svg`     | Une seule couleur (impression, fond photo, partenaires) |
| `logo/answel-mark-*.svg`                       | Pictogramme seul, mêmes déclinaisons                    |
| `logo/answel-wordmark-white.svg`, `-black.svg` | Nom seul, quand le pictogramme est déjà visible à côté  |
| `icon/answel-app-icon.svg` et PNG              | Icône d'app (fond noir plein, bulle cyan), avatar       |
| `icon/favicon.svg`, `favicon.ico`, PNG         | Favicon (bulle cyan, fond transparent)                  |
| `icon/apple-touch-icon.png`                    | Icône iOS, 180 px                                       |
| `png/`                                         | Exports PNG du logo (1200 et 2400 px) et du pictogramme |
| `social/`                                      | Avatar 400 px, image Open Graph 1200 × 630, bannière X  |

### A ne pas faire

- Changer les couleurs du pictogramme en dehors des variantes fournies, ou mettre le cyan sur un fond clair (contraste trop faible).
- Ecrire le nom avec une majuscule, dans une autre police, ou l'étirer.
- Ajouter une ombre, un dégradé ou un contour.
- Mettre le curseur dans le nom (variante écartée) ou retourner la bulle.

## Couleurs

Valeurs dans `brand/tokens.css` et `brand/tokens.json`. Contrastes calculés selon WCAG, tous au moins à 4,5:1 pour le texte.

| Rôle                   | Sombre    | Clair     |
| ---------------------- | --------- | --------- |
| Fond                   | `#0A0A0A` | `#FFFFFF` |
| Surface                | `#111111` | `#FAFAFA` |
| Surface 2              | `#171717` | `#F4F4F5` |
| Bordure                | `#262626` | `#E5E5E5` |
| Bordure forte          | `#3D3D3D` | `#D4D4D4` |
| Texte                  | `#EDEDED` | `#0A0A0A` |
| Texte secondaire       | `#A1A1A1` | `#6B6B6B` |
| Accent                 | `#5CE1E6` | `#077A82` |
| Texte sur l'accent     | `#0A0A0A` | `#FFFFFF` |
| Statut ouvert          | `#4ADE80` | `#15803D` |
| Statut en pause        | `#FBBF24` | `#A16207` |
| Statut erreur          | `#F87171` | `#DC2626` |
| Statut réponse de l'IA | accent    | accent    |

Le cyan vif `#5CE1E6` ne sert que sur fond sombre. Sur fond clair, l'accent devient `#077A82`, et le pictogramme passe en noir avec le curseur cyan.

## Typographie

Geist et Geist Mono, de Vercel, sous licence SIL Open Font License : libres de publier dans le dépôt, sur Google Fonts et dans le paquet npm `geist`.

| Niveau    | Taille                       | Graisse | Interlettrage | Interligne |
| --------- | ---------------------------- | ------- | ------------- | ---------- |
| Affiche   | 76 px                        | 500     | -0,045 em     | 1          |
| Titre 1   | 56 px                        | 500     | -0,04 em      | 1,05       |
| Titre 2   | 40 px                        | 500     | -0,035 em     | 1,1        |
| Titre 3   | 24 px                        | 500     | -0,02 em      | 1,25       |
| Texte     | 16 px                        | 400     | 0             | 1,5        |
| Petit     | 14 px                        | 400     | 0             | 1,45       |
| Etiquette | 12 px, Geist Mono, capitales | 500     | 0,08 em       |            |

## Formes

- Rayons : 6 px pour les badges, 10 px pour les champs et blocs de code, 16 px pour les cartes, boutons en pilule.
- Bordures fines (1 px) plutôt qu'ombres. Pas de dégradé de couleur, pas d'emoji dans l'interface.
- Badges de statut en Geist Mono capitales, précédés d'un point : "● OPEN".

## Ecrans de l'app

Maquettes validées le 2026-12-13 (#51), dessinées en sombre. Le thème clair applique les mêmes écrans avec les couleurs claires du tableau ci-dessus.

Ce qu'elles fixent pour l'app d'administration :

- Mise en page à plat : des panneaux pleine hauteur séparés par des bordures de 1 px, sans ombre ni carte flottante. Les cartes (réglages, listes) ont une bordure fine et un rayon de 16 px, sur le même fond que la page.
- Barre latérale : logo en haut, sélecteur d'espace dans un bouton bordé, entrées en texte secondaire avec une icône au trait ; l'entrée active prend la surface 2 et le texte principal, sans accent. Réglages et utilisateur en pied, séparés par une bordure. Compteurs en Geist Mono gris.
- Boîte de réception, trois colonnes : liste des conversations (filtres en pilules Geist Mono capitales, la sélection active cerclée de blanc ; statut de chaque conversation en Geist Mono capitales précédé d'un point, couleur du statut), fil de la conversation, panneaux annexes.
- Fil : nom et badge de statut à gauche, actions en pilules bordées à droite, l'action principale (Resolve) en pilule pleine neutre (texte sur fond inversé). Messages du contact à gauche sur la surface 2, réponses de l'équipe et de l'agent à droite, bordées, sur le fond ; mention de l'auteur et de l'heure en Geist Mono 11 px, en cyan pour l'agent IA. Notes internes en bordure pointillée, texte secondaire.
- Compositeur : un bloc bordé (bordure forte, rayon 16 px, surface), onglets Reply et Note soulignés, champ sans bordure, bouton d'envoi cyan : la seule action en accent de l'écran. En mode note, la bordure du bloc passe en pointillés.
- Réglages : une navigation secondaire à gauche, sections regroupées sous des titres en Geist Mono capitales ; à droite, titre de page de 24 px et sections en cartes bordées, badges de statut en Geist Mono capitales.
- Accent cyan réservé : bouton principal de l'écran, envoi, statut "AI", liens dans le texte, anneau de focus. Les autres boutons sont bordés ou neutres.

## Mise en oeuvre dans l'app web

- Tokens : `packages/ui/src/globals.css` (variables CSS, sombre sur `:root`, clair sous `[data-theme="light"]`) et `packages/ui/tailwind.config.ts`. Les couleurs de Tailwind (`gray`, `red`, `green`...) lisent aussi ces variables : les gris suivent l'échelle neutre de la marque, les autres couleurs gardent les valeurs de Tailwind en clair et sont inversées en sombre (50 devient 950, 100 devient 900...), ce qui garde le contraste des paires comme `bg-red-50 text-red-700`. Ne pas ajouter de variantes `dark:`.
- Thème : sombre par défaut, au premier lancement aussi. L'utilisateur choisit sombre, clair ou système en bas de la barre latérale ; le choix est gardé dans le navigateur (`localStorage`) et appliqué avant le premier affichage.
- Polices : Geist et Geist Mono par `next/font`, servies par l'app elle-même.
- Le centre d'aide public, la page de démonstration du widget et l'aperçu du widget dans les réglages restent en thème clair neutre : ils montrent le site du client, pas answel.
- Le widget garde ses propres réglages (couleur principale, couleur de fond, thème clair, sombre ou système). Sur une couleur principale claire, son texte passe en noir.

## Mise en oeuvre dans l'app mobile

- Tokens : `apps/mobile/src/theme/tokens.ts`, mêmes valeurs que `brand/tokens.css` (sombre et clair), rayons et polices. Les écrans lisent le thème par `createUseStyles((t) => ({ ... }))`, jamais de couleur écrite en dur. Test des contrastes dans `src/theme/__tests__/theme.test.ts`.
- Thème : sombre par défaut, y compris au premier lancement. L'utilisateur choisit sombre, clair ou système dans Réglages, section Appearance ; le choix est gardé sur l'appareil (`AsyncStorage`, clé `answel.mobile.theme`). L'app applique aussi le choix aux éléments natifs (alertes, clavier, interrupteurs, barre d'état).
- Polices : Geist (400, 500, 600, 700) et Geist Mono (500) par `@expo-google-fonts/geist` et `@expo-google-fonts/geist-mono`, chargées avec `expo-font`. React Native n'a pas de police variable : une famille par graisse. `Text` et `TextInput` de `src/components/Themed.tsx` choisissent la famille d'après `fontWeight` et appliquent la couleur du thème ; les écrans les importent à la place de ceux de `react-native`.
- Logo : PNG de `brand/png/` (`assets/images/logo-on-dark.png` et `logo-on-light.png`), selon le thème, sur la connexion, l'inscription et l'écran de service indisponible. Icône d'app, icône adaptative et écran de lancement : fichiers de `brand/icon/` et `brand/png/`.
- Mêmes conventions que le web : mise en page à plat (bordures de 1 px, pas d'ombre), étiquettes et statuts en Geist Mono capitales (statut précédé d'un point, couleur du statut), filtres en pilules dont l'active est cerclée du texte, messages du contact sur la surface 2 et réponses de l'équipe bordées, notes internes en pointillés, compositeur en bloc bordé avec envoi cyan. Le cyan reste réservé à l'action principale de l'écran, aux liens et au focus. Pas d'emoji dans l'interface.
- Contrastes AA vérifiés dans les deux thèmes : texte, secondaire et accent sur le fond, la surface et la surface 2 ; statuts sur le fond et la surface seulement (en clair, le vert, l'ambre et le rouge de la marque tombent à 4,4:1 sur la surface 2 : ne pas y poser de texte de statut).

## Points ouverts

- Statut juridique des fichiers de marque dans un dépôt sous AGPL : à faire préciser par le juriste (#61). Question : un fork peut-il réutiliser le logo ?
- Le nom vectorisé applique l'interlettrage de -0,05 em, sans le crénage de la police. Contrôlé à l'oeil, sans écart visible pour "answel".
