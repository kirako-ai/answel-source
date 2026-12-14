import { createContext, useContext } from "react";
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from "react-native";
import { fontForWeight, useTheme } from "../theme";

// Text and TextInput of the app: Geist by weight (React Native has one family per weight)
// and the theme's text color. Screens keep using `fontWeight` in their styles.

const NestedTextContext = createContext(false);

export function Text({ style, ...props }: TextProps) {
  const theme = useTheme();
  const nested = useContext(NestedTextContext);
  const flat = StyleSheet.flatten(style) ?? {};
  // A nested Text keeps the font and color of its parent unless it sets its own.
  const setsFont = flat.fontFamily !== undefined || flat.fontWeight !== undefined;
  const fontFamily =
    flat.fontFamily ??
    (nested && !setsFont ? undefined : fontForWeight(theme.fonts, flat.fontWeight));

  const text = (
    <RNText
      {...props}
      style={[
        nested ? null : { color: theme.colors.text },
        style,
        { fontFamily, fontWeight: undefined },
      ]}
    />
  );
  return nested ? text : <NestedTextContext.Provider value>{text}</NestedTextContext.Provider>;
}

export function TextInput({ style, placeholderTextColor, ...props }: TextInputProps) {
  const theme = useTheme();
  const flat = StyleSheet.flatten(style) ?? {};

  return (
    <RNTextInput
      placeholderTextColor={placeholderTextColor ?? theme.colors.textMuted}
      selectionColor={theme.colors.accent}
      keyboardAppearance={theme.scheme}
      {...props}
      style={[
        { color: theme.colors.text },
        style,
        {
          fontFamily: flat.fontFamily ?? fontForWeight(theme.fonts, flat.fontWeight),
          fontWeight: undefined,
        },
      ]}
    />
  );
}
