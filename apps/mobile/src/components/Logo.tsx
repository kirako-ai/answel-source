import { Image, type ImageStyle, type StyleProp } from "react-native";
import { useTheme } from "../theme";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const LOGO_ON_DARK = require("../../assets/images/logo-on-dark.png");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const LOGO_ON_LIGHT = require("../../assets/images/logo-on-light.png");

// Logo answel (brand/logo): bubble and name, bubble cyan on dark, black with a cyan cursor on light.
// Ratio of the files: 1200 x 253.
export function Logo({ width = 160, style }: { width?: number; style?: StyleProp<ImageStyle> }) {
  const theme = useTheme();
  return (
    <Image
      source={theme.scheme === "dark" ? LOGO_ON_DARK : LOGO_ON_LIGHT}
      style={[{ width, height: (width * 253) / 1200 }, style]}
      resizeMode="contain"
      accessibilityLabel="answel"
    />
  );
}
