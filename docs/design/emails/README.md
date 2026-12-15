# Refonte des e-mails answel (#391)

Phase 1 : inventaire et directions visuelles. Aucun e-mail de production n'est modifié ici.

- `inventaire.md` : les 16 e-mails envoyés aujourd'hui (déclencheur, destinataire, objet, contenu, fichier).
- `directions/index.html` : les trois directions côte à côte, en clair et en sombre. Ouvrir le fichier dans un navigateur.
- `directions/a`, `b`, `c` : pour chaque direction, le code de connexion, la notification de nouveau message et la fin d'essai, en HTML compatible e-mail, avec captures (`-light`, `-dark`, et `-mobile` pour la notification).
- `directions/visiteur` : la réponse envoyée à un visiteur au nom d'un client, commune aux trois directions.
- `assets` : logos PNG (les clients e-mail n'affichent pas le SVG). En production, ils seront servis depuis answel.com.

## Les trois directions

- A. Console : sombre d'abord (noir `#050506`, carte `#0D0E10` en relief, bordure fine), étiquettes en Geist Mono, bouton cyan. Repli clair automatique dans Apple Mail.
- B. Editorial : clair, sans carte, grand titre serré, filets fins, bouton noir, cyan réservé aux liens. Mode sombre géré (Apple Mail, Outlook.com, iOS).
- C. Texte : un e-mail qui ressemble à un message écrit à la main, sans boîte ni bouton, lien souligné, signé.

Le texte des e-mails reste en anglais, comme aujourd'hui. Les aperçus utilisent des données fictives.

## Choix techniques communs

Tableaux et styles en ligne, 600 px au plus, boutons "bulletproof" avec repli VML pour Outlook sous Windows, texte d'aperçu (preheader) caché, `color-scheme` déclaré, logo clair et logo sombre échangés par media query, polices Geist chargées quand le client le permet (Apple Mail, iOS) avec repli sur les polices système (Gmail, Outlook).

## Recommandation de l'agent

Direction B pour tous les e-mails envoyés aux membres. C'est le format de Linear, Vercel, Stripe et Resend pour leurs e-mails transactionnels : clair, il s'affiche proprement dans Gmail et Outlook, qui ignorent souvent les réglages sombres, et le mode sombre suit ailleurs. L'identité Terminal passe par le logo, Geist Mono et le cyan des liens, sans plaquer un bloc noir dans une boîte de réception claire. La direction A est la plus fidèle à l'app, mais un e-mail sombre se comporte mal dans Outlook et dans la version web de Gmail. La direction C reste une bonne option pour les e-mails de facturation signés par une personne, à condition de répondre depuis une vraie adresse (aujourd'hui `noreply@answel.com`).

Pour les visiteurs, un seul gabarit neutre aux couleurs du client, quelle que soit la direction choisie.

## Phase 2 (livrée, décision du 2026-12-15 : direction A, pas de "via answel")

- Mise en page commune : `packages/convex/convex/lib/emailLayout.ts`. `renderMemberEmail` (direction A, sombre d'abord, repli clair) et `renderVisitorEmail` (gabarit neutre aux couleurs du client, aucune mention d'answel). Chaque e-mail est décrit par des blocs (paragraphe, code, faits, bouton, citation, fil de messages) qui donnent à la fois le HTML et la version texte.
- Le logo est le pictogramme `https://answel.com/email/mark.png` (`apps/site/public/email/`) suivi du mot "answel" en texte : il reste lisible quand Gmail ou Outlook forcent le clair ou inversent les couleurs. Chaque cellule sombre porte son `bgcolor`, chaque texte sa couleur.
- E-mails migrés : code de connexion, invitation, ajout à un espace, nouveau message d'un visiteur, mention, lecture seule (2 rappels), réponses IA (2), e-mails de campagne (2), webhook désactivé, notification de réponse au visiteur, plus le nouvel e-mail de fin d'essai. Les modèles morts `otpCode` et `passwordReset` sont supprimés.
- La notification de réponse au visiteur part sous le nom de l'espace du client (`"Lumen" <noreply@answel.com>`), avec sa couleur et son logo du widget, et l'objet "New message from Lumen".
- Les réponses par e-mail (n°14) et les campagnes (n°15 et 16) gardent leur gabarit : ce sont des e-mails écrits par le client, sans mention d'answel.
- Aperçus : `phase2/` (clair, sombre, mobile).

## Reste à faire

Tester les e-mails réels dans Gmail (web, iOS, Android), Apple Mail et Outlook (Windows, web), en clair et en sombre. Les aperçus de `phase2/` sont rendus par Chromium, pas par ces clients.
