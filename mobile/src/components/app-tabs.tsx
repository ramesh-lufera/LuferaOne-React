import { usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useTheme } from '@/hooks/use-theme';
import { useAppColors } from '@/hooks/use-app-colors';

export default function AppTabs() {
  const pathname = usePathname();
  const colors = useTheme();
  const theme = useAppColors();

  return (
    <NativeTabs
      hidden={pathname === '/dashboard'}
      backgroundColor={colors.background}
      tintColor={theme.accent}
      indicatorColor={theme.focus ?? colors.backgroundElement}
      labelStyle={{ default: { color: theme.buttonText }, selected: { color: theme.buttonText ?? colors.text } }}>
      <NativeTabs.Trigger name="dashboard" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Label>Dashboard</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="explore">
        <NativeTabs.Trigger.Label>Explore</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/explore.png')}
          renderingMode="template"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
