import { AppColorsProvider, useAppColors } from '@/hooks/use-app-colors';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

SplashScreen.setOptions({ duration: 600, fade: true });

export default function RootLayout() {
  return <AppColorsProvider><Navigation /></AppColorsProvider>;
}

function Navigation() {
  const colors = useAppColors();
  const colorScheme = useColorScheme();
  const base = colorScheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: colors.accent ?? base.colors.primary } }}>
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}
