import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  Appearance,
  StyleSheet,
  useColorScheme,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import {
  DEFAULT_THEME_PREFERENCE,
  THEME_STORAGE_KEY,
  parseThemePreference,
  resolveScheme,
  type ThemePreference,
} from "./preference";
import {
  fonts,
  palettes,
  radii,
  type ThemeColors,
  type ThemeFonts,
  type ThemeScheme,
} from "./tokens";

export interface Theme {
  scheme: ThemeScheme;
  colors: ThemeColors;
  fonts: ThemeFonts;
  radii: typeof radii;
}

interface ThemeContextValue {
  theme: Theme;
  preference: ThemePreference;
  // False until the stored choice is read, to avoid a flash of the wrong theme.
  isReady: boolean;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(DEFAULT_THEME_PREFERENCE);
  const [isReady, setIsReady] = useState(false);
  const systemScheme = useColorScheme();

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((stored) => {
        if (!cancelled) setPreferenceState(parseThemePreference(stored));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setIsReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Native parts (alerts, keyboard, switches, status bar) follow the app's choice.
  useEffect(() => {
    Appearance.setColorScheme(preference === "system" ? "unspecified" : preference);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const scheme = resolveScheme(preference, systemScheme);
  const value = useMemo<ThemeContextValue>(
    () => ({
      theme: { scheme, colors: palettes[scheme], fonts, radii },
      preference,
      isReady,
      setPreference,
    }),
    [scheme, preference, isReady, setPreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

function useThemeContext(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme must be used inside ThemeProvider");
  return value;
}

export function useTheme(): Theme {
  return useThemeContext().theme;
}

export function useThemePreference(): {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
  isReady: boolean;
} {
  const { preference, setPreference, isReady } = useThemeContext();
  return { preference, setPreference, isReady };
}

/** Named style objects, as `StyleSheet.create` accepts them (no longer exported by React Native). */
type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/** Styles that depend on the theme: `const useStyles = createUseStyles((t) => ({ ... }))`. */
export function createUseStyles<T extends NamedStyles<T>>(
  factory: (theme: Theme) => T
): () => T {
  return function useStyles() {
    const theme = useTheme();
    return useMemo(() => StyleSheet.create(factory(theme)), [theme]);
  };
}
