import { type AppColors, useAppColors, useAppStyles } from '@/hooks/use-app-colors';
import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const ink = '#142c30';
const teal = '#075e55';
const paper = '#f5f6f0';
export function MarketIcon({ name, size = 22, color }: { name: 'back' | 'cart' | 'search' | 'arrow' | 'spark' | 'box'; size?: number; color?: string }) {
  const theme = useAppColors();
  const icons = { back: ['arrow.left', 'arrow_back'], cart: ['bag', 'shopping_bag'], search: ['magnifyingglass', 'search'], arrow: ['arrow.up.right', 'north_east'], spark: ['sparkles', 'auto_awesome'], box: ['shippingbox', 'inventory_2'] } as const;
  return <SymbolView name={{ ios: icons[name][0], android: icons[name][1], web: icons[name][1] }} size={size} tintColor={color ?? theme.link ?? ink} />;
}
export function MarketHeader({ title = 'Marketplace' }: { title?: string }) {
  const { m, theme } = useMarketTheme();
  const insets = useSafeAreaInsets();
  return <View style={[m.header, { paddingTop: insets.top + 10, paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }]}>
    <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={m.iconButton} onPress={() => router.canGoBack() ? router.back() : router.replace('/more')}><MarketIcon name="back" color={theme.accent ? theme.onMain : ink} /></Pressable>
    <View style={{ flex: 1 }}><Text accessibilityRole="header" numberOfLines={1} style={[m.headerTitle, theme.accent ? { color: theme.onMain } : undefined]}>{title}</Text></View>
    <Pressable accessibilityRole="button" accessibilityLabel="Open cart" style={m.cartButton} onPress={() => router.push('/cart')}><MarketIcon name="cart" /></Pressable>
  </View>;
}
export function MarketButton({ label, onPress, secondary, disabled, style }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean; style?: ViewStyle }) {
  const { m, theme, teal } = useMarketTheme();
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [m.button, secondary && m.secondary, style, (disabled || pressed) && { opacity: 0.5 }]}><Text style={[m.buttonText, secondary && { color: theme.buttonText ?? teal }]}>{label}</Text>{!secondary && <MarketIcon name="arrow" size={17} color={theme.buttonText ?? theme.onMain} />}</Pressable>;
}
export function MarketImage({ uri, style, contentFit = 'cover' }: { uri?: string | null; style?: ViewStyle; contentFit?: 'cover' | 'contain' }) {
  const { m, teal } = useMarketTheme();
  return <View style={[m.image, style]}>{uri ? <Image source={{ uri }} contentFit={contentFit} transition={180} style={StyleSheet.absoluteFill} /> : <MarketIcon name="box" size={42} color={teal} />}</View>;
}
export function useMarketTheme() {
  const theme = useAppColors();
  const m = useAppStyles(createStyles);
  return { m, theme, teal: theme.link ?? teal, accent: theme.accent ?? teal };
}
const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: paper }, header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 16, backgroundColor: theme.accent ?? paper },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, cartButton: { width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#dce2d8', alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  eyebrow: { fontSize: 10, color: '#55716b', fontWeight: '700', letterSpacing: 2 }, headerTitle: { fontSize: 22, fontWeight: '700', letterSpacing: -0.8, color: ink },
  title: { fontSize: 29, lineHeight: 35, fontWeight: '700', letterSpacing: -1, color: ink }, heading: { fontSize: 23, lineHeight: 29, fontWeight: '700', letterSpacing: -0.6, color: ink }, copy: { fontSize: 14, lineHeight: 22, color: '#5d706c' },
  button: { minHeight: 49, paddingHorizontal: 18, paddingVertical: 13, borderRadius: 17, backgroundColor: theme.accent ?? teal, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }, buttonText: { color: theme.buttonText ?? theme.onMain, fontSize: 14, fontWeight: '700' }, secondary: { borderWidth: 1, borderColor: '#d2ded6', backgroundColor: '#fff' },
  image: { height: 180, borderRadius: 22, backgroundColor: '#e5ece2', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 44, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 24, backgroundColor: '#fff', borderWidth: 1, borderColor: '#dce3d9' }, chipActive: { backgroundColor: theme.accent ?? teal, borderColor: theme.accent ?? teal }, chipText: { color: ink, fontSize: 13, fontWeight: '600' }, chipTextActive: { color: theme.buttonText ?? theme.onMain },
  card: { borderRadius: 26, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e7dc', padding: 20, gap: 14 }, price: { fontSize: 29, fontWeight: '700', color: theme.link ?? teal, letterSpacing: -1 }, oldPrice: { color: '#7a8580', fontSize: 13, textDecorationLine: 'line-through' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 }, error: { color: '#a12b31', fontSize: 14, lineHeight: 22 }, state: { padding: 28, gap: 18 }, divider: { height: 1, backgroundColor: '#e4e9df' },
});
