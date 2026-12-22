import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMarketTheme, MarketButton, MarketHeader, MarketImage } from '@/components/marketplace/ui';
import { enquireMarket, useMarketData, useMarketPurchase } from '@/hooks/use-marketplace';
import { marketMoney, termLabel, type MarketItem } from '../../services/marketplace';

export default function MarketplaceItemScreen() {
  const { m } = useMarketTheme();
  const { kind, slug } = useLocalSearchParams<{ kind: string; slug: string }>();
  const valid = (kind === 'packages' || kind === 'products') && /^[a-z0-9-]+$/.test(slug || '');
  return valid ? <ItemContent key={`${kind}/${slug}`} kind={kind as 'products' | 'packages'} slug={slug} /> : <View style={m.screen}><MarketHeader title="Item unavailable" /><View style={m.state}><Text style={m.error}>This catalogue link is invalid.</Text><MarketButton label="Explore marketplace" onPress={() => router.replace('/marketplace')} /></View></View>;
}
function ItemContent({ kind, slug }: { kind: 'products' | 'packages'; slug: string }) {
  const { m, teal, theme } = useMarketTheme();
  const insets = useSafeAreaInsets();
  const { data, loading, error, auth, currency, currencyError, retry } = useMarketData<{ package?: MarketItem; product?: MarketItem }>(`/external/${kind}/${slug}`);
  const item = kind === 'packages' ? data?.package : data?.product;
  const [selected, setSelected] = useState(0);
  const [imageIndex, setImageIndex] = useState(0);
  const [tab, setTab] = useState<'Overview' | 'Features'>('Overview');
  const [addons, setAddons] = useState<number[]>([]);
  const { busy, buy } = useMarketPurchase();
  const terms = item?.durations || [];
  const term = terms[selected];
  const images = [item?.product_image_url || item?.package_image_url || item?.breadcrumb_image_url, ...(item?.gallery_image_urls || [])].filter((uri): uri is string => !!uri);
  return <View style={m.screen}><StatusBar style={theme.accent ? theme.status : "dark"} /><MarketHeader title={item?.name || 'A closer look'} />
    <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={retry} tintColor={teal} />} contentContainerStyle={{ paddingTop: 8, paddingLeft: insets.left + 22, paddingRight: insets.right + 22, paddingBottom: 28, gap: 23 }}>
      {loading ? <ActivityIndicator color={teal} /> : error || !item ? <View style={m.state}><Text accessibilityRole="alert" style={m.error}>{error || 'This item is unavailable.'}</Text><MarketButton label={auth ? 'Sign in to explore' : 'Try again'} onPress={auth ? () => router.push({ pathname: '/sign-in', params: { returnTo: 'marketplace' } }) : retry} /></View> : <>
        <MarketImage uri={images[imageIndex] || images[0]} style={{ height: 245, borderRadius: 28 }} />
        {images.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>{images.map((image, index) => <Pressable key={image} accessibilityRole="button" accessibilityLabel={`View image ${index + 1}`} accessibilityState={{ selected: imageIndex === index }} onPress={() => setImageIndex(index)} style={{ borderWidth: 2, borderColor: imageIndex === index ? theme.accent ?? teal : 'transparent', borderRadius: 16, padding: 3 }}><MarketImage uri={image} style={{ width: 70, height: 64, borderRadius: 11 }} /></Pressable>)}</ScrollView>}
        <View style={{ gap: 10 }}><Text style={m.eyebrow}>{item.category_name || (kind === 'packages' ? 'YOUR NEXT CHAPTER' : 'A BETTER WAY TO WORK')}</Text><Text accessibilityRole="header" style={m.title}>{item.title || item.name}</Text>{!!item.subtitle && <Text style={m.copy}>{item.subtitle}</Text>}{!!item.short_description && <Text style={m.copy}>{item.short_description}</Text>}</View>
        <View style={m.card}>
          <Text style={m.eyebrow}>{kind === 'packages' ? 'MAKE IT YOUR PLAN' : 'YOUR INVESTMENT'}</Text>
          {!!currencyError && <><Text accessibilityRole="alert" style={m.error}>{currencyError}</Text><MarketButton secondary label="Retry pricing" onPress={retry} /></>}
          {item.pricing_locked ? <Text style={m.copy}>Sign in to view pricing.</Text> : <>
            {!!term && <View style={{ gap: 5 }}>{Number(term.preview_price) > Number(term.price) && <Text style={m.oldPrice}>{marketMoney(term.preview_price, currency)}</Text>}<Text style={m.price}>{marketMoney(term.price, currency)}</Text><Text style={m.copy}>for {termLabel(term)}</Text></View>}
            {terms.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{terms.map((value, index) => <Pressable key={index} accessibilityRole="button" accessibilityState={{ selected: selected === index }} disabled={busy} onPress={() => setSelected(index)} style={[m.chip, selected === index && m.chipActive]}><Text style={[m.chipText, selected === index && m.chipTextActive]}>{termLabel(value)}</Text></Pressable>)}</ScrollView>}
            {!terms.length && <Text style={m.copy}>No purchase options are currently available.</Text>}
          </>}
        </View>
        {!!item.addon_products?.length && <View style={{ gap: 13 }}><Text style={m.heading}>A little extra power.</Text><Text style={m.copy}>Optional add-ons for your setup.</Text>{item.addon_products.map(addon => <Pressable key={addon.id} accessibilityRole="checkbox" accessibilityState={{ checked: addons.includes(addon.id) }} disabled={busy || addon.pricing_locked} onPress={() => setAddons(ids => ids.includes(addon.id) ? ids.filter(id => id !== addon.id) : [...ids, addon.id])} style={[m.card, m.row, addons.includes(addon.id) && { borderColor: theme.accent ?? teal, backgroundColor: theme.focus ?? '#eaf3e5' }]}><Text style={{ color: teal, fontSize: 24 }}>{addons.includes(addon.id) ? '☑' : '□'}</Text><View style={{ flex: 1, gap: 4 }}><Text style={m.chipText}>{addon.name}</Text><Text style={m.copy}>{addon.duration_value} {addon.duration_unit}</Text><Text style={m.chipText}>{addon.pricing_locked ? 'Sign in for pricing' : marketMoney(addon.total_amount ?? addon.price, currency)}</Text></View></Pressable>)}</View>}
        <View accessibilityRole="tablist" style={[m.row, { borderBottomWidth: 1, borderColor: '#dbe3d5', gap: 24 }]}>{(['Overview', 'Features'] as const).map(value => <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected: value === tab }} onPress={() => setTab(value)} style={{ minHeight: 50, justifyContent: 'center', borderBottomWidth: 2, borderColor: tab === value ? theme.accent ?? teal : 'transparent' }}><Text style={[m.chipText, { color: tab === value ? teal : '#687a72' }]}>{value}</Text></Pressable>)}</View>
        {tab === 'Overview' ? <View style={{ gap: 14 }}><Text style={m.copy}>{item.description || 'Contact our team to learn more about this offering.'}</Text>{!!item.tags && <Text style={m.eyebrow}>{item.tags}</Text>}</View> : <View style={{ gap: 20 }}>{[['Included', item.inclusions || []], ['Not included', item.exclusions || []]].map(([label, entries]) => <View key={label as string} style={{ gap: 10 }}><Text style={m.heading}>{label as string}</Text>{(entries as string[]).length ? (entries as string[]).map((text, index) => <Text key={index} style={m.copy}>{label === 'Included' ? '✓' : '×'}  {text}</Text>) : <Text style={m.copy}>None listed.</Text>}</View>)}</View>}
        <MarketButton secondary label="Have a question? Enquire now" onPress={() => void enquireMarket(`${item.name}${term ? ` (${termLabel(term)})` : ''}`)} />
      </>}
    </ScrollView>
    {!!item && !error && <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderColor: '#dce4d7', paddingTop: 14, paddingBottom: insets.bottom + 14, paddingLeft: insets.left + 22, paddingRight: insets.right + 22, gap: 8 }}>
      <View style={[m.row, { justifyContent: 'space-between' }]}><View style={{ flex: 1 }}><Text style={m.eyebrow}>READY WHEN YOU ARE</Text><Text style={[m.price, { fontSize: 24 }]}>{marketMoney(term?.price, currency)}</Text></View><MarketButton label={busy ? 'Adding…' : 'Continue to cart'} disabled={busy || loading || !term || !currency || !!item.pricing_locked} onPress={() => void buy(item, kind, selected, addons)} /></View>
      {!!addons.length && <Text style={m.copy}>{addons.length} add-on{addons.length === 1 ? '' : 's'} selected · Final total shown in cart</Text>}
    </View>}
  </View>;
}
