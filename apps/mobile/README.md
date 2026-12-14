# App mobile

App d'administration Expo (React Native), publiée sur l'App Store et Google Play (`com.answel.app`, #36), construite en local sur macOS sans compte Expo ni EAS.

- Construction locale et envoi sur les stores : `docs/mobile-build-local.md`
- Fiches des stores, questionnaires de confidentialité et compte de démonstration : `docs/mobile-store-listings.md`
- Décisions : `docs/decisions/2026-12-13-mobile-store-readiness.md`, `docs/decisions/2026-12-13-app-mobile-decisions-gauthier.md`, `docs/decisions/2026-12-14-app-mobile-build-local-sans-eas.md`

## Projets natifs (CNG)

Les dossiers `android/` et `ios/` ne sont pas dans le dépôt (ignorés par git) : `npx expo prebuild` les génère depuis `app.json` et `app.config.ts`. En local, `pnpm --filter @answel/mobile ios` ou `android` les génère pour le développement, et `scripts/build-ios.sh` / `scripts/build-android.sh` les régénèrent proprement pour les builds de production. Ne jamais les committer.

## Configuration

- Backend : `EXPO_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL` (voir `.env.example`). Les scripts de build de production pointent par défaut sur le backend de production (`https://colorless-pigeon-374.convex.cloud`).
- Versions : `version`, `ios.buildNumber` et `android.versionCode` dans `app.json` (surchargeables via `ANSWEL_IOS_BUILD_NUMBER` et `ANSWEL_ANDROID_VERSION_CODE`).
- Notifications push : jetons natifs de l'appareil (`getDevicePushTokenAsync`, APNs sur iOS et FCM sur Android), sans dépendance au service push d'Expo.

## Firebase (notifications push Android uniquement)

`google-services.json` n'est pas dans le dépôt (ignoré par git). Pour un build Android de production, passer son chemin local hors du dépôt via `ANSWEL_GOOGLE_SERVICES_JSON` (`app.config.ts` le renseigne dans `android.googleServicesFile`). Sur iOS, les notifications passent directement par APNs (pas de fichier Firebase).

## Builds locaux

Rien ne se construit ni ne s'envoie sans l'accord de Gauthier. Prérequis complets (Xcode, JDK 17, Android SDK, keystore dans le trousseau macOS) dans `docs/mobile-build-local.md`.

- iOS : `APPLE_TEAM_ID=<TEAM_ID> pnpm build:mobile:ios` (`apps/mobile/scripts/build-ios.sh`)
- Android : `ANSWEL_GOOGLE_SERVICES_JSON=<chemin> ANSWEL_UPLOAD_STORE_FILE=<chemin> pnpm build:mobile:android` (`apps/mobile/scripts/build-android.sh`)
