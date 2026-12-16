import { useAppColors } from './use-app-colors';
/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

export function useTheme() {
  const scheme = useColorScheme();
  const theme = scheme === 'dark' ? 'dark' : 'light';

  const base = Colors[theme];
  const colors = useAppColors();
  if (!colors.focus) return base;
  return {
    ...base,
    backgroundSelected: colors.focus,
  };
}
