import type { ConfigPlugin } from "expo/config-plugins";

declare const withAndroidReleaseSigning: ConfigPlugin & {
  applyAndroidReleaseSigning(buildGradle: string): string;
};

export const applyAndroidReleaseSigning: (buildGradle: string) => string;
export default withAndroidReleaseSigning;
