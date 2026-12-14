# Page d'accueil : références et principes

Note d'exploration du 2026-12-14, préalable aux trois directions de `docs/design/homepage-directions/`. Elle ne change rien au site en ligne. Ce qui est décidé reste dans `docs/decisions/`.

## Ce qu'on a regardé

Captures à 1440 px, prises le 2026-12-14, dans `docs/design/homepage-references/` :

| Site               | Capture                   | Section 21st                                                                                                                                                                                                                                                                      |
| ------------------ | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Resend             | `resend-hero.jpg`         | [hero](https://21st.dev/community/sites?site=resend.com&section=01-section), [Everything in your control](https://21st.dev/community/sites?site=resend.com&section=10-section), [Develop emails using React](https://21st.dev/community/sites?site=resend.com&section=07-section) |
| AgentMail          | `agentmail-hero.jpg`      | absent de 21st, capture directe de agentmail.to                                                                                                                                                                                                                                   |
| Browser Use        | `browser-use-hero.jpg`    | absent de 21st, capture directe de browser-use.com                                                                                                                                                                                                                                |
| Linear             | `linear-hero.jpg`         | [hero](https://21st.dev/community/sites?site=linear.app&section=02-section)                                                                                                                                                                                                       |
| Raycast, Vercel    |                           | [Raycast](https://21st.dev/community/sites?site=www.raycast.com&section=01-section), [Vercel](https://21st.dev/community/sites?site=vercel.com&section=02-section)                                                                                                                |
| answel aujourd'hui | `answel-current-hero.jpg` |                                                                                                                                                                                                                                                                                   |

## Pourquoi answel.com fait amateur à côté

En regardant les captures côte à côte, l'écart ne vient pas des couleurs (la direction Terminal est la bonne) mais de la mise en scène :

- Tout est au même niveau. Le titre, l'étiquette, le sous-titre, la ligne de prix, les deux maquettes et la frise ont la même importance visuelle. Rien ne domine.
- Le titre est trop long et trop petit pour son rôle (68 px, deux lignes de liste). Resend tient en trois mots à 96 px, Browser Use en six mots à 88 px.
- Le visuel du hero est une maquette dessinée en HTML, plate, coupée par le bas de l'écran, sans lumière ni profondeur. Linear et Resend montrent un vrai écran, cadré, éclairé, qui déborde volontairement.
- Trop de texte par écran, beaucoup de capitales mono et de pointillés : la signature Terminal devient du bruit quand elle est partout.
- Onze sections au même rythme : étiquette, titre, intro, grille. Les références alternent les respirations (section vide de 160 px, puis une image pleine largeur, puis une grille dense).

## Principes retenus

1. Une seule idée par écran. Le hero porte un titre court (3 à 7 mots), une phrase, deux boutons, et rien d'autre au-dessus de la ligne de flottaison. Les chiffres (prix, sièges, réponses IA) descendent plus bas.
2. Contraste de taille et de graisse fort. Titre d'affiche de 88 à 112 px en desktop (Geist 500, interlettrage -0,05 em), texte courant à 17-18 px en gris secondaire. L'écart d'échelle fait le luxe, pas les effets.
3. Le produit réel comme image principale. Une vraie capture de l'app, grande, cadrée dans une fenêtre sobre, inclinée ou superposée à une deuxième capture (widget, mobile), avec une lumière douce derrière. Jamais une maquette redessinée.
4. Lumière plutôt que couleur. Un halo radial très bas en contraste, un dégradé vertical sur le titre (blanc vers gris, comme Resend), un grain léger. Le cyan reste rare : bouton principal, curseur, statut "AI".
5. Le code comme preuve, montré proprement. Un seul bloc de code par section, coloration discrète, onglets de langage, bouton copier. Pour les agents : une vraie conversation MCP plutôt qu'une liste de fonctionnalités.
6. Rythme de sections varié. Alterner une section très aérée (une phrase, beaucoup de vide), une section image pleine largeur et une section dense (grille de 6 à 8 cartes). Espacement vertical de 120 à 200 px entre sections en desktop.
7. Mouvement discret et utile. Entrée du hero en fondu de 0,8 à 1,5 s, curseur qui clignote, réponse de l'agent qui s'écrit, légère parallaxe des captures. Respect de `prefers-reduced-motion`.
8. Navigation fine et collante. 56 à 64 px, liens en gris, un seul bouton plein, fond flouté au défilement.
9. Preuve sociale sans logos inventés. answel n'a pas encore de clients à afficher : on montre ce qui est vrai (code ouvert AGPL, prix public, API documentée, MCP, apps iOS et Android) plutôt qu'une rangée de logos.
10. Mobile pensé à part. Titre à 44-52 px, capture recadrée sur la partie utile (le fil de conversation), boutons pleine largeur, pas de grille à quatre colonnes compressée.

## Limites

- Les trois prototypes sont en HTML et CSS statiques, pour aller vite et pouvoir les montrer par un lien. La direction choisie sera reprise dans `apps/site` (Next.js et Tailwind), avec les vrais composants.
- Les captures du produit viennent de answel-test, sur un espace de démonstration ("Lumen", données fictives).
