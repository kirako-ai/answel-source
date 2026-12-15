# Offre fondateur : deux directions de conversion (#406)

Phase 1 de l'issue #406 : propositions à valider par Gauthier avant toute mise en ligne. Rien n'est visible des visiteurs ni des clients : le site n'a qu'une route d'aperçu non liée, et l'app une page d'aperçu réservée aux propriétaires et administrateurs.

Rappel de l'offre (décisions du 2026-12-14 et du 2026-12-15) : 19 au lieu de 29 par mois (190 au lieu de 290 par an), même montant en euros et en dollars hors taxes, conservé tant que l'abonnement reste actif, ouvert à toute souscription jusqu'au 31/12/2026 23:59 UTC. Pendant l'essai, s'abonner verrouille le prix sans débit avant la fin de l'essai (s'il reste plus de 48 h).

## Où regarder

Une fois la PR fusionnée et le site redéployé :

- Site, direction A : https://answel.com/preview/founder?v=a
- Site, direction B : https://answel.com/preview/founder?v=b
- App (connecté comme propriétaire ou admin) : https://app.answel.com/design-preview/founder-offer?v=a et `?v=b`, avec les boutons pour ouvrir l'écran aux trois moments clés.

Paramètres utiles : `now=2026-12-30T22:00:00Z` fige l'horloge, `now=2027-01-01T00:00:00Z` montre l'état après la date limite (bandeau, barre et fenêtre disparaissent, la page passe à un bouton neutre). Dans l'app, `modal=daily|first_reply|trial_3_days` ouvre l'écran.

Les captures ci-dessous sont figées au 15/12/2026 12:00 UTC (16 j 12 h restants).

## Direction A, "Launch window"

L'urgence racontée à la manière Terminal : une ligne d'état, un relevé qui décompte comme un processus, un reçu de ce que le prix verrouille. Surfaces calmes, cyan seulement sur l'horloge et l'action principale.

- Bandeau sur tout le site : une ligne mono fine au-dessus de l'en-tête (`● FOUNDER PRICE  $19/mo instead of $29 · closes in 16d 12:00:00  Lock it →`).
- Page /founder : titre "Lock $19/mo. For as long as you stay.", fenêtre de terminal `answel founder --status` avec le compte à rebours en grand, reçu des inclusions avec le total barré, trois étapes, FAQ "fine print, upfront", rappel final.
- App : bandeau mono d'une ligne avec bouton "Lock $19/mo", et une fenêtre de terminal aux moments clés (compte à rebours, trois garanties, "Add card and lock $19/mo" ou "Not now").

| Site, ordinateur | Site, mobile |
| --- | --- |
| ![](site-a-desktop-hero.png) | ![](site-a-mobile-hero.png) |

Page entière : [ordinateur](site-a-desktop.png), [mobile](site-a-mobile.png). App : [bandeau](app-a-banner-desktop.png), [fenêtre](app-a-modal-desktop.png), [bandeau mobile](app-a-banner-mobile.png), [fenêtre mobile](app-a-modal-mobile.png).

## Direction B, "Big clock"

L'énergie des lancements de produits IA (Higgsfield, Kling, Hailuo) : chiffres géants, bande cyan pleine, cartes d'offre en relief, barre d'action qui suit le défilement. Bruyant, mais chaque chiffre affiché est vrai.

- Bandeau sur tout le site : bande cyan pleine avec pastilles `16d 12h 00m 00s`, prix et bouton "Lock it".
- Page /founder : "$19" en 184 px avec "$29" barré, quatre tuiles de compte à rebours, gros bouton lumineux, deux cartes Monthly et Yearly, grille des inclusions, FAQ, barre fixe en bas d'écran (prix, temps restant, "Lock my price").
- App : bandeau cyan avec pastilles et "Lock my price", écran de lancement aux moments clés (prix géant, tuiles, quatre garanties, bouton pleine largeur, "Not now").

| Site, ordinateur | Site, mobile |
| --- | --- |
| ![](site-b-desktop-hero.png) | ![](site-b-mobile-hero.png) |

Page entière : [ordinateur](site-b-desktop.png), [mobile](site-b-mobile.png). App : [bandeau](app-b-banner-desktop.png), [écran](app-b-modal-desktop.png), [bandeau mobile](app-b-banner-mobile.png), [écran mobile](app-b-modal-mobile.png).

## Comparaison

| | A "Launch window" | B "Big clock" |
| --- | --- | --- |
| Force de l'urgence | moyenne, lisible | forte, impossible à manquer |
| Cohérence avec le site et l'app Terminal | totale | bonne (tokens gardés, mais glow et cyan en aplat) |
| Cible dev / fondateur technique | très adaptée | peut sembler "growth hack" |
| Cible fondateur non technique | correcte | très adaptée |
| Risque de lassitude (bandeau vu tous les jours) | faible | réel, le cyan plein fatigue |
| Mobile | bandeau tient sur une ligne | bandeau sur deux lignes, barre fixe en plus |

## Recommandation

Un mélange, avec A comme base :

- Bandeau du site et de l'app : A (une ligne mono). Il est vu sur chaque page et chaque jour, il doit rester sobre pour ne pas user l'attention ni casser la cohérence Terminal.
- Page /founder : B. C'est la page où l'on vient pour l'offre, elle peut crier : prix géant, tuiles, cartes, barre fixe.
- Écran dans l'app aux moments clés : B, mais seulement trois fois au maximum par essai (voir plus bas). Rare et fort vaut mieux que fréquent et tiède.
- Sur la dernière journée (31/12), le bandeau A peut passer en version B (cyan plein) : c'est vrai, et c'est le moment où l'urgence est la plus légitime.

Si Gauthier préfère une seule direction, A pour tout est le choix le plus sûr pour la marque, B pour tout le plus agressif.

## Moments clés dans l'app (proposition)

L'écran s'ouvre seulement pour un propriétaire ou un admin en essai, offre ouverte, sans abonnement :

1. Première visite du jour, au plus une fois par jour, et pas les jours où un autre moment s'est déjà affiché.
2. Après la première conversation répondue (une seule fois).
3. Trois jours avant la fin de l'essai (une seule fois, en écho à l'e-mail J-3 de #391).

Jamais pendant la rédaction d'une réponse, jamais deux fois dans la même journée, fermeture par Echap, clic à côté ou "Not now". Le bandeau reste en haut de l'app, sans croix, comme le bandeau actuel. Tout disparaît dès qu'une carte est enregistrée ou que la date limite est passée.

## Garde-fous (pratiques commerciales)

- Le compte à rebours vise la vraie date limite, la même pour tous (`2027-01-01T00:00:00Z`, exclue). Il ne dépend pas du visiteur, ne se relance pas, et tout disparaît à zéro.
- Aucun compteur de places, aucun "X personnes regardent", aucune preuve sociale inventée.
- "Not now" est neutre : pas de formule culpabilisante, pas de case précochée.
- Les conditions sont sur la page (conservation, perte à la résiliation, inclusions, nuance des 48 h).

Point d'incertitude à trancher : afficher "$29" barré. 29 n'a encore jamais été facturé, puisque le prix fondateur existe depuis l'ouverture. Les règles françaises sur les annonces de réduction de prix (article L112-1-1 du Code de la consommation, prix de référence = prix le plus bas des 30 derniers jours) visent en principe les biens, et le texte n'est pas clair pour un abonnement logiciel. Les deux directions présentent donc 29 comme le prix à partir du 1er janvier 2027 ("from Jan 1, 2027: $29/mo"), ce qui est vrai, mais B l'affiche barré en très grand. Plus prudent : garder le barré petit (comme A et le site actuel), ou le remplacer par "$29 from Jan 1". A valider, éventuellement avec un juriste.

## Mise en oeuvre (phase 2, après validation)

- Site : remplacer la route `/preview/founder` par `/founder` (dans le sitemap), poser le bandeau dans `app/(home)/layout.tsx` au-dessus de l'en-tête, relier l'accueil et les tarifs à /founder.
- App : brancher le bandeau retenu à la place de la variante `trial_founder_promo` de `BillingBanner`, le bouton vers le passage au paiement existant, l'écran sur les trois moments avec un état "déjà vu" par membre (Convex), la devise de l'espace et la vraie date de fin d'essai.
- Retirer les routes d'aperçu.

## Références

- 21st.dev : [Banner with countdown](https://21st.dev/@serafimcloud/components/banner) (structure du bandeau à pastilles), [Countdown Timer](https://21st.dev/@anubra266/components/countdown-timer) et [Event Countdown Card](https://21st.dev/@isaiahbjork/components/event-countdown-card) (tuiles), [Billing Upgrade Prompt](https://21st.dev/@preetsuthar17/components/billing-upgrade-prompt) (fenêtre d'offre), [Screen Studio pricing](https://21st.dev/community/sites?site=screen.studio&section=20-section) et [Craft pricing](https://21st.dev/community/sites?site=www.craft.do&section=15-section) (prix barré, carte mise en avant).
- Produits IA agressifs (de mémoire, pas de capture) : Higgsfield (bande promo pleine largeur avec minuteur, prix géants, cartes lumineuses), Kling et Hailuo (fenêtre d'offre à la connexion, minuteur en pastilles, formule annuelle mise en avant). Repris : structure et énergie. Laissé : faux minuteurs, remises gonflées, compteurs de places.
