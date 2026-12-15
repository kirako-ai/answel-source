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

## Suite (phase 2, après le choix de Gauthier)

Une mise en page commune dans `packages/convex/convex` (un seul module de rendu HTML et texte), appliquée aux 16 e-mails, suppression des modèles morts, version texte pour chaque e-mail, tests dans Gmail (web, iOS, Android), Apple Mail et Outlook (Windows, web), en clair et en sombre.
