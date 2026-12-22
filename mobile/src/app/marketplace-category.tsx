import { router, useLocalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MarketCategorySection } from '@/components/marketplace/category-section';
import { useMarketTheme, MarketButton, MarketHeader, MarketImage } from '@/components/marketplace/ui';
import { enquireMarket, useMarketData, useMarketPurchase } from '@/hooks/use-marketplace';
import { type CategoryDetail } from '../../services/marketplace';

export default function MarketplaceCategoryScreen() {
  const { m } = useMarketTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  if (!/^[a-z0-9-]+$/.test(slug || '')) return <View style={m.screen}><MarketHeader /><View style={m.state}><Text style={m.error}>Invalid category.</Text><MarketButton label="Explore marketplace" onPress={() => router.replace('/marketplace')} /></View></View>;
  return <CategoryContent key={slug} slug={slug} />;
}
function CategoryContent({ slug }: { slug: string }) {
  const { m, teal, theme } = useMarketTheme();
  const insets = useSafeAreaInsets();
  const { data, loading, error, auth, currency, currencyError, retry } = useMarketData<{ category: CategoryDetail }>(`/external/categories/${slug}?include=products,packages`);
  const { busy, buy } = useMarketPurchase();
  const category = data?.category;
  return <View style={m.screen}><StatusBar style={theme.accent ? theme.status : "dark"} /><MarketHeader title={category?.name || 'Explore category'} />
    <ScrollView refreshControl={<RefreshControl refreshing={loading} onRefresh={retry} tintColor={teal} />} contentContainerStyle={{ paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom + 28, gap: 26 }}>
      {loading ? <ActivityIndicator color={teal} /> : error || !category ? <View style={m.state}><Text accessibilityRole="alert" style={m.error}>{error || 'Category unavailable.'}</Text><MarketButton label={auth ? 'Sign in to explore' : 'Try again'} onPress={auth ? () => router.push({ pathname: '/sign-in', params: { returnTo: 'marketplace' } }) : retry} /></View> : <>
        <View style={{ paddingHorizontal: 22, gap: 20 }}>
          <MarketImage uri={category.featured_image_url} style={{ height: 210 }} />
          <Text style={m.eyebrow}>CURATED FOR YOUR BUSINESS</Text>
          {!!currencyError && <><Text style={m.error}>{currencyError}</Text><MarketButton secondary label="Retry pricing" onPress={retry} /></>}
        </View>
        <MarketCategorySection fullWidth category={{ id: 0, category_name: category.name, type: category.type, description: category.description, page_path: `/external/categories/${slug}`, items: category.type === 'package' ? category.packages || [] : category.products || [] }} currency={currency} busy={busy} onBuy={(item, term) => void buy(item, category.type === 'package' ? 'packages' : 'products', term)} onEnquire={name => void enquireMarket(name)} />
        <View style={{ paddingHorizontal: 22, gap: 18 }}>{[['Included', category.inclusions], ['Not included', category.exclusions]].map(([label, entries]) => (entries as string[]).length > 0 && <View key={label as string} style={m.card}><Text style={m.heading}>{label as string}</Text>{(entries as string[]).map((text, index) => <Text key={index} style={m.copy}>{label === 'Included' ? '✓' : '×'}  {text}</Text>)}</View>)}<MarketButton secondary label="Ask about this category" onPress={() => void enquireMarket(category.name)} /></View>
      </>}
    </ScrollView>
  </View>;
}
