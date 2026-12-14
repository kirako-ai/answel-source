import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ConfigContext, ExpoConfig } from "expo/config";

function resolveGoogleServicesFile(): string | undefined {
  const envPath = process.env.ANSWEL_GOOGLE_SERVICES_JSON?.trim();
  if (envPath) {
    const resolvedPath = resolve(envPath);
    if (!existsSync(resolvedPath)) {
      throw new Error(
        `ANSWEL_GOOGLE_SERVICES_JSON points to a file that does not exist: ${resolvedPath}`
      );
    }
    return resolvedPath;
  }

  const localPath = join(__dirname, "google-services.json");
  return existsSync(localPath) ? "./google-services.json" : undefined;
}

function resolveAndroidVersionCode(fallback: number | undefined): number | undefined {
  const raw = process.env.ANSWEL_ANDROID_VERSION_CODE?.trim();
  if (!raw) {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`ANSWEL_ANDROID_VERSION_CODE must be a positive integer (got "${raw}")`);
  }
  return parsed;
}

/**
 * Dynamic Expo app config; static defaults live in app.json (#36).
 *
 * Local builds use Continuous Native Generation (`npx expo prebuild`) without EAS or an Expo
 * account (decision of 2026-12-14):
 * - Android push (FCM): provide the path to the git-ignored `google-services.json` via
 *   `ANSWEL_GOOGLE_SERVICES_JSON` (or place a local git-ignored copy next to this file).
 * - Build numbers: override `ios.buildNumber` with `ANSWEL_IOS_BUILD_NUMBER` and
 *   `android.versionCode` with `ANSWEL_ANDROID_VERSION_CODE`.
 * - Android release signing: configured during prebuild by `./plugins/withAndroidReleaseSigning`.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const googleServicesFile = resolveGoogleServicesFile();
  const iosBuildNumber = process.env.ANSWEL_IOS_BUILD_NUMBER?.trim() || config.ios?.buildNumber;
  const androidVersionCode = resolveAndroidVersionCode(config.android?.versionCode);
  const existingPlugins = config.plugins ?? [];
  const hasSigningPlugin = existingPlugins.some((plugin) =>
    Array.isArray(plugin)
      ? plugin[0] === "./plugins/withAndroidReleaseSigning"
      : plugin === "./plugins/withAndroidReleaseSigning"
  );

  return {
    ...config,
    name: config.name ?? "answel",
    slug: config.slug ?? "answel",
    ios: {
      ...config.ios,
      ...(iosBuildNumber ? { buildNumber: iosBuildNumber } : {}),
    },
    android: {
      ...config.android,
      ...(androidVersionCode !== undefined ? { versionCode: androidVersionCode } : {}),
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    plugins: hasSigningPlugin
      ? existingPlugins
      : [...existingPlugins, "./plugins/withAndroidReleaseSigning"],
  };
};
