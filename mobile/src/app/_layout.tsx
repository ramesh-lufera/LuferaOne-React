import { MorePageLayout } from '@/components/more-page-layout';
import { AppColorsProvider, useAppColors } from '@/hooks/use-app-colors';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme } from 'react-native';

SplashScreen.setOptions({ duration: 600, fade: true });

// Pages with their own bottom bar or busy state handle their tabs locally.
const morePages = new Set([
  'billing', 'invoice-create', 'marketplace', 'marketplace-category', 'marketplace-item',
  'sheet-editor', 'form-builder', 'activity-log', 'activity-log-details', 'roles-permissions',
  'theme-colors', 'currencies', 'legal-policy', 'legal-policy-edit',
]);

export default function RootLayout() {
  return <AppColorsProvider><Navigation /></AppColorsProvider>;
}

function Navigation() {
  const colors = useAppColors();
  const colorScheme = useColorScheme();
  const base = colorScheme === 'dark' ? DarkTheme : DefaultTheme;
  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: colors.accent ?? base.colors.primary } }}>
      <Stack
        screenOptions={{ headerShown: false }}
        screenLayout={({ route, children }) => morePages.has(route.name)
          ? <MorePageLayout>{children}</MorePageLayout>
          : children}
      />
    </ThemeProvider>
  );
}
