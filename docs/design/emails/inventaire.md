# Inventaire des e-mails envoyés par answel

Etat du code au 2026-12-15 (issue #391, phase 1). Chemins relatifs à `packages/convex/convex/`.

answel envoie 16 e-mails différents : 12 à l'équipe d'un espace (les membres, nos clients), 4 aux visiteurs d'un client (ses propres utilisateurs). Tous sont écrits en HTML à la main, en anglais, sans mise en page commune : chaque fichier recopie la même carte blanche de 480 px avec ombre, ou n'a aucune mise en page.

## E-mails aux membres d'un espace

Envoyés par Resend depuis `EMAIL_FROM` (par défaut `answel <noreply@answel.com>`), via `sendEmail()` de `email.ts`, sauf le code de connexion qui appelle Resend directement.

| # | E-mail | Déclencheur | Destinataire | Objet actuel | Contenu | Fichier |
|---|---|---|---|---|---|---|
| 1 | Code de connexion | Inscription ou connexion par e-mail (Convex Auth, fournisseur `ResendOTP`) | La personne qui se connecte | `Your answel verification code` | Titre, phrase "expire dans 10 minutes", code à 6 chiffres dans un encadré gris, mention "si vous n'avez rien demandé" | `authConvex.ts` (`sendVerificationRequest`) |
| 2 | Invitation à un espace | Un admin invite une adresse qui n'a pas encore de compte | L'invité | `You've been invited to {espace} on answel` | Titre "You're invited!", qui invite et dans quel espace, bouton "Accept Invitation" (lien avec jeton), mention de sécurité | `email.ts` (`invitation`), appelé par `workspaceMembers.ts` (`inviteToWorkspace`) |
| 3 | Ajout à un espace | Un admin invite une adresse qui a déjà un compte : elle est ajoutée directement | Le membre ajouté | `You've been added to {espace} on answel` | Titre, qui l'a ajouté, "Log in to answel" sans lien ni bouton | `email.ts` (`workspaceAdded`), même appel |
| 4 | Nouveau message d'un visiteur | Message d'un visiteur (chat ou e-mail), regroupé : envoi 60 s après le dernier message, 8 messages au plus | Les membres dont la préférence "e-mail" est active pour cet événement | `New message from {visiteur}` ou `{n} new messages from {visiteur}` | Phrase "You have new visitor message activity", lien texte vers la boîte de réception, liste brute de métadonnées (expéditeur, e-mail, ID visiteur, date UTC, ID de conversation, nombre de messages, canal), fil des 12 derniers messages en bulles (violet clair / noir) | `notifications/emitters/chat.ts` (`notifyNewMessage`, mode `send_member_email`), rendu dans `notifications/helpers.ts` |
| 5 | Mention dans une note interne | Un membre en mentionne un autre (`@`) dans une note de conversation ou de ticket | Le membre mentionné, si sa préférence e-mail l'autorise | `{auteur} mentioned you` | Une phrase, la note en citation (bordure orange), lien texte "Open the conversation/ticket in answel" | `notifications/emitters/mention.ts` |
| 6 | Espace passé en lecture seule (1er rappel) | Fin de l'essai ou impayé non régularisé : l'espace devient en lecture seule | Propriétaire et admins | `Your answel workspace "{espace}" is now read-only` | Lecture seule et widget masqué, date de suppression des données, bouton "Subscribe" | `billing/reminders.ts` (`buildReminderEmail`, `first`), planifié par `billing/subscriptions.ts` |
| 7 | Suppression dans 30 jours (2e rappel) | 30 jours avant la suppression des données d'un espace toujours en lecture seule | Propriétaire et admins | `Your answel workspace "{espace}" will be deleted in 30 days` | Même gabarit que le n°6 | `billing/reminders.ts` (`second`) |
| 8 | Réponses IA bientôt épuisées | Le compteur de réponses IA passe sous le seuil d'alerte | Propriétaire et admins | `{n} AI replies left for "{espace}"` | Réponses restantes, 500 incluses par mois, packs prépayés, bouton "Buy AI replies" | `billing/reminders.ts` (`buildAIUsageAlertEmail`), appelé par `aiUsage.ts` |
| 9 | Réponses IA épuisées | Plus aucune réponse IA | Propriétaire et admins | `The AI agent of "{espace}" has no replies left` | Même gabarit que le n°8 | idem |
| 10 | E-mails de campagne bientôt épuisés | Il reste moins de 1 000 e-mails de campagne et de série | Propriétaire et admins | `1,000 e-mails left for "{espace}"` | E-mails restants, 10 000 inclus par mois, bouton "Buy e-mails" | `billing/reminders.ts` (`buildEmailUsageAlertEmail`), appelé par `billing/emailUsage.ts` |
| 11 | E-mails de campagne épuisés | Plus aucun e-mail de campagne ou de série | Propriétaire et admins | `"{espace}" has no e-mails left` | Même gabarit que le n°10 | idem |
| 12 | Webhook désactivé | Toutes les livraisons vers un point de terminaison échouent depuis 3 jours | Propriétaire et admins | `A webhook of "{espace}" was disabled` | URL concernée, explication, journal des événements (30 jours), bouton "Open webhook settings" | `webhooks/delivery.ts` (`buildEndpointDisabledEmail`) |

Les textes des n°6 à 12 portent encore le commentaire "Draft texts, to be validated by Gauthier".

## E-mails aux visiteurs, au nom d'un client

| # | E-mail | Déclencheur | Expéditeur | Objet actuel | Contenu | Fichier |
|---|---|---|---|---|---|---|
| 13 | Notification de réponse du support | Réponse d'un membre ou de l'agent IA dans une conversation de chat, quand le visiteur a laissé son e-mail (regroupée comme le n°4) | `answel <noreply@answel.com>` (Resend) | `New message from support` ou `{n} new messages from support` | Phrase "You have new messages from support", lien vers le site, métadonnées (expéditeur, date UTC, ID de conversation, nombre de messages), fil des 12 derniers messages | `notifications/emitters/chat.ts` (mode `send_visitor_email`) |
| 14 | Réponse par e-mail (canal e-mail) | Un membre ou l'agent IA répond à une conversation ouverte par e-mail | Adresse du client (domaine vérifié, SES) ou adresse de transfert answel (Resend), nom affiché du client | `Re: {objet du visiteur}` | Le texte de la réponse en paragraphes (Markdown rendu pour l'IA), pièces jointes en liens, signature après `--`. Aucune mise en page, ce qui est voulu : c'est un e-mail de personne à personne | `lib/emailReply.ts`, envoi par `emailChannel.ts` (`sendEmailViaProvider`) |
| 15 | Campagne e-mail | Envoi d'une campagne par un admin | Adresse du client (SES) | Choisi par le client | Corps écrit par le client, texte d'aperçu caché, pied "You received this e-mail from {espace}. Unsubscribe", en-têtes de désabonnement en un clic | `emailDelivery.ts`, gabarit `lib/emailDelivery.ts` (`buildEmailHtml`) |
| 16 | E-mail d'une série | Étape "e-mail" d'une série automatisée | Adresse du client (SES) | Choisi par le client | Même gabarit que le n°15 | `series/runtimeExecution.ts`, puis `emailDelivery.ts` |

## Code mort et pages liées

- `email.ts` contient deux modèles jamais appelés : `otpCode` (doublon du n°1, qui vit dans `authConvex.ts`) et `passwordReset` (la connexion par mot de passe a été retirée le 2026-12-11). A supprimer au moment de la refonte.
- La page de désabonnement (`renderUnsubscribePage` dans `lib/emailDelivery.ts`) n'est pas un e-mail, mais le visiteur y arrive depuis les n°15 et 16 : elle devra suivre le même habillage neutre.
- Pas d'e-mail "fin d'essai dans 3 jours" aujourd'hui : l'espace passe directement en lecture seule (n°6). Les aperçus en proposent un, à décider. Les factures et reçus de paiement sont envoyés par Stripe, pas par answel.

## Constats

- Aucune mise en page commune : le même bloc de styles est recopié dans 4 fichiers, et les notifications (n°4, 5, 13) n'ont pas de mise en page du tout (paragraphes et liste à puces bruts).
- Pas de logo, pas de version texte (`text`) sauf pour le n°14, pas de texte d'aperçu (preheader) pour les e-mails de l'équipe, pas de mode sombre géré.
- Les notifications de nouveau message exposent des identifiants techniques (ID de conversation, ID visiteur) et des dates UTC brutes, et le fil reprend le violet hérité.
- Le n°13 part de `noreply@answel.com` sous le nom "answel" alors qu'il est envoyé au visiteur d'un client : c'est le seul e-mail visiteur qui porte la marque answel au lieu de celle du client. A corriger dans la refonte (nom affiché et habillage du client).
- Tout est en anglais, y compris pour les visiteurs (le n°13 traduit le fil mais pas le texte autour).
