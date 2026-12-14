import { describe, expect, it } from "vitest";
import { applyAndroidReleaseSigning } from "../../../plugins/withAndroidReleaseSigning.js";

const SAMPLE_EXPO_APP_BUILD_GRADLE = `
android {
    compileSdk rootProject.ext.compileSdkVersion

    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            minifyEnabled enableProguardInReleaseBuilds
        }
    }
}
`;

describe("withAndroidReleaseSigning", () => {
  it("adds release signingConfig reading ANSWEL_UPLOAD_* env vars and wires buildTypes.release", () => {
    const result = applyAndroidReleaseSigning(SAMPLE_EXPO_APP_BUILD_GRADLE);

    expect(result).toContain("def uploadStoreFile = System.getenv('ANSWEL_UPLOAD_STORE_FILE')");
    expect(result).toContain("storePassword System.getenv('ANSWEL_UPLOAD_STORE_PASSWORD')");
    expect(result).toContain("keyAlias System.getenv('ANSWEL_UPLOAD_KEY_ALIAS')");
    expect(result).toContain(
      "signingConfig System.getenv('ANSWEL_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug"
    );
    // Debug build type keeps debug signing.
    expect(result).toMatch(/buildTypes\s*\{\s*debug\s*\{\s*signingConfig signingConfigs\.debug/);
  });

  it("is idempotent when applied twice", () => {
    const once = applyAndroidReleaseSigning(SAMPLE_EXPO_APP_BUILD_GRADLE);
    const twice = applyAndroidReleaseSigning(once);
    expect(twice).toBe(once);
  });

  it("throws when the expected Gradle blocks are missing", () => {
    expect(() => applyAndroidReleaseSigning("android { }")).toThrow(
      /could not locate signingConfigs\.debug/
    );
  });
});
