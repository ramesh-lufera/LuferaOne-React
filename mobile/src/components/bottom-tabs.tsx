import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppColors } from '@/hooks/use-app-colors';

const home = { label: 'Home', href: '/dashboard', icon: { ios: 'house.fill', android: 'home', web: 'home' } } as const;
const customers = { label: 'Customers', href: '/customers', icon: { ios: 'person', android: 'person', web: 'person' } } as const;
const products = { label: 'Products', href: '/products', icon: { ios: 'shippingbox', android: 'inventory_2', web: 'inventory_2' } } as const;
const subscriptions = { label: 'Subscriptions', href: '/subscriptions', icon: { ios: 'calendar', android: 'event', web: 'event' } } as const;
const more = { label: 'More', href: '/more', icon: { ios: 'ellipsis', android: 'more_horiz', web: 'more_horiz' } } as const;
const adminTabs = [home, customers, subscriptions, more];
const userTabs = [home, products, subscriptions, more];

export function isAdminRole(role?: string) {
  return role === 'super_admin' || role === 'admin';
}

type Props = {
  role: string;
  active: (typeof adminTabs | typeof userTabs)[number]['label'];
  nested?: boolean;
  disabled?: boolean;
};

export function BottomTabs({ role, active, nested = false, disabled = false }: Props) {
  const tabs = isAdminRole(role) ? adminTabs : userTabs;
  const theme = useAppColors();
  const insets = useSafeAreaInsets();

  return (
    <View accessibilityRole="tablist" style={[styles.bar, {
      paddingBottom: insets.bottom + 7, paddingLeft: insets.left, paddingRight: insets.right,
    }]}>
      {tabs.map(({ label, href, icon }) => {
        const selected = active === label;
        function openTab() {
          if (disabled || (selected && !nested)) return;
          if (active === 'Home' || (label === 'More' && !selected)) router.push(href);
          else router.dismissTo(href);
        }

        return (
          <Pressable key={label} accessibilityRole="tab" accessibilityLabel={label}
            accessibilityState={{ selected, disabled }} disabled={disabled} onPress={openTab} style={styles.tab}>
            <SymbolView name={icon} size={24} tintColor={selected ? theme.main : '#5d6872'} />
            <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.label, selected && {
              color: theme.link ?? '#007b80', fontWeight: '700',
            }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row', backgroundColor: '#fff', borderTopColor: '#e6eef1', borderTopWidth: 1,
    paddingTop: 8, marginTop: 'auto',
  },
  tab: { flex: 1, minWidth: 0, minHeight: 48, alignItems: 'center', justifyContent: 'center', gap: 4 },
  label: { fontSize: 12, color: '#52616c', textAlign: 'center' },
});
