const { withAppBuildGradle } = require("expo/config-plugins");

const RELEASE_SIGNING_MARKER = "ANSWEL_UPLOAD_STORE_FILE";

const RELEASE_SIGNING_CONFIG_BLOCK = `        release {
            def uploadStoreFile = System.getenv('ANSWEL_UPLOAD_STORE_FILE')
            if (uploadStoreFile) {
                storeFile file(uploadStoreFile)
                storePassword System.getenv('ANSWEL_UPLOAD_STORE_PASSWORD')
                keyAlias System.getenv('ANSWEL_UPLOAD_KEY_ALIAS')
                keyPassword System.getenv('ANSWEL_UPLOAD_KEY_PASSWORD') ?: System.getenv('ANSWEL_UPLOAD_STORE_PASSWORD')
            }
        }`;

/**
 * Patches the generated `android/app/build.gradle` so release builds sign with the upload
 * keystore provided via environment variables (`ANSWEL_UPLOAD_*`), while keeping debug signing
 * intact for local development when those variables are unset.
 */
function applyAndroidReleaseSigning(buildGradle) {
  if (buildGradle.includes(RELEASE_SIGNING_MARKER)) {
    return buildGradle;
  }

  const signingConfigsPattern =
    /(signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\n\s*\})(\n\s*\})/;
  if (!signingConfigsPattern.test(buildGradle)) {
    throw new Error(
      "withAndroidReleaseSigning: could not locate signingConfigs.debug block in android/app/build.gradle"
    );
  }

  let updated = buildGradle.replace(
    signingConfigsPattern,
    `$1\n${RELEASE_SIGNING_CONFIG_BLOCK}$2`
  );

  const releaseSigningConfigPattern =
    /(buildTypes\s*\{[\s\S]*?\brelease\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/;
  if (!releaseSigningConfigPattern.test(updated)) {
    throw new Error(
      "withAndroidReleaseSigning: could not locate buildTypes.release signingConfig in android/app/build.gradle"
    );
  }

  updated = updated.replace(
    releaseSigningConfigPattern,
    "$1signingConfig System.getenv('ANSWEL_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug"
  );

  return updated;
}

function withAndroidReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    if (modConfig.modResults.language !== "groovy") {
      throw new Error(
        `withAndroidReleaseSigning: expected Groovy android/app/build.gradle, got "${modConfig.modResults.language}"`
      );
    }
    modConfig.modResults.contents = applyAndroidReleaseSigning(modConfig.modResults.contents);
    return modConfig;
  });
}

module.exports = withAndroidReleaseSigning;
module.exports.applyAndroidReleaseSigning = applyAndroidReleaseSigning;
