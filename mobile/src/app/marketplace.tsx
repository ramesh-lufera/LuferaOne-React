import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { type ComponentRef, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MarketCategorySection } from '@/components/marketplace/category-section';
import { m, MarketButton, MarketHeader, MarketIcon, MarketImage, teal } from '@/components/marketplace/ui';
import { enquireMarket, useMarketData, useMarketPurchase } from '@/hooks/use-marketplace';
import { catalogSlug, type Marketplace } from '../../services/marketplace';

export default function MarketplaceScreen() {
  const insets = useSafeAreaInsets();
  const { data, loading, error, auth, currency, currencyError, retry } = useMarketData<Marketplace>('/external/marketplace');
  const { busy, buy } = useMarketPurchase();
  const [category, setCategory] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [slideIndex, setSlideIndex] = useState(0);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const productsY = useRef(0);
  const slides = data?.banners.flatMap(banner => banner.slides) || [];
  const slide = slides[slideIndex % (slides.length || 1)];
  const categories = (data?.sliders || []).filter(item => category === null || category === item.id).map(item => ({ ...item, items: item.items.filter(product => `${product.name} ${product.title || ''} ${product.short_description || ''} ${item.category_name}`.toLowerCase().includes(search.trim().toLowerCase())) })).filter(item => !search.trim() || item.items.length);
  async function bannerLink(link: string) {
    try {
      if (link.startsWith('#')) { scroll.current?.scrollTo({ y: productsY.current, animated: true }); return; }
      const absolute = /^https?:\/\//i.test(link);
      const parsed = new URL(link, 'https://marketplace.local');
      const path = parsed.pathname;
      const match = path.match(/^\/(?:external\/)?(products|packages|categories)\/([a-z0-9-]+)\/?$/);
      if (match) {
        const slug = catalogSlug(path);
        if (match[1] === 'categories') router.push({ pathname: '/marketplace-category', params: { slug } });
        else router.push({ pathname: '/marketplace-item', params: { kind: match[1], slug } });
      } else if (absolute) await Linking.openURL(link);
      else if (/^\/(external\/)?marketplace\/?$/.test(path)) scroll.current?.scrollTo({ y: productsY.current, animated: true });
      else if (path === '/' || path === '/dashboard') router.push('/dashboard');
      else if (path === '/cart') {
        const item = parsed.searchParams.get('item');
        if (item) {
          const kind = parsed.searchParams.get('type') === 'product' ? 'products' : 'packages';
          const term = Math.max(0, Math.floor(Number(parsed.searchParams.get('term')) || 0));
          await buy({ id: 0, name: item, page_path: `/external/${kind}/${catalogSlug(item)}` }, kind, term);
        } else router.push('/cart');
      }
      else Alert.alert('Link unavailable', 'This destination is not available in the mobile app. Contact us for help.');
    } catch (failure) { Alert.alert('Unable to open link', failure instanceof Error ? failure.message : 'Please try again.'); }
  }
  return <View style={m.screen}>
    <StatusBar style="dark" /><MarketHeader />
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading} onRefresh={retry} tintColor={teal} />} contentContainerStyle={{ paddingLeft: insets.left, paddingRight: insets.right, paddingBottom: insets.bottom + 24, gap: 28 }}>
      {loading ? <View style={m.state}><ActivityIndicator color={teal} /><Text style={m.copy}>Finding your next great tool…</Text></View> : error ? <View style={m.state}><Text style={m.heading}>{auth ? 'Your next chapter starts here.' : 'Let’s try that again.'}</Text><Text accessibilityRole="alert" style={m.error}>{error}</Text><MarketButton label={auth ? 'Sign in to explore' : 'Try again'} onPress={auth ? () => router.push({ pathname: '/sign-in', params: { returnTo: 'marketplace' } }) : retry} /></View> : data && <>
        <View style={{ paddingHorizontal: 22, gap: 18 }}>
          <View style={s.intro}><Text style={m.title}>Small tools.{'\n'}Big possibilities.</Text><View style={s.stamp}><MarketIcon name="spark" size={27} color={teal} /></View></View>
          <Text style={m.copy}>Discover products and plans for the way you work.</Text>
          <View style={s.search}><MarketIcon name="search" size={20} color="#62736c" /><TextInput value={search} onChangeText={setSearch} accessibilityLabel="Search marketplace" placeholder="Find your next business essential" placeholderTextColor="#6f7e76" style={s.input} maxLength={150} returnKeyType="search" />{!!search && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} style={m.iconButton}><Text style={m.copy}>✕</Text></Pressable>}</View>
          {slide && !search && <View style={s.hero}>
            <View style={s.heroOrb} /><Text style={s.heroTag}>THE LUFERA EDIT</Text>
            <Text style={s.heroTitle}>{slide.title}</Text><Text style={s.heroCopy}>{slide.description}</Text>
            <MarketImage uri={slide.image_url} style={s.heroImage} />
            <MarketButton label={slide.button_text || 'Explore'} onPress={() => void bannerLink(slide.button_link)} style={{ backgroundColor: '#194b40' }} />
            {slides.length > 1 && <View style={[m.row, { justifyContent: 'space-between' }]}><Pressable accessibilityRole="button" accessibilityLabel="Previous banner" style={m.iconButton} onPress={() => setSlideIndex(value => (value - 1 + slides.length) % slides.length)}><Text style={s.heroCopy}>←</Text></Pressable><Text style={s.heroTag}>{slideIndex % slides.length + 1} / {slides.length}</Text><Pressable accessibilityRole="button" accessibilityLabel="Next banner" style={m.iconButton} onPress={() => setSlideIndex(value => value + 1)}><Text style={s.heroCopy}>→</Text></Pressable></View>}
          </View>}
        </View>
        <View onLayout={event => { productsY.current = event.nativeEvent.layout.y; }} style={{ gap: 28 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 22, gap: 8 }}>
            {[{ id: null, category_name: 'Explore all' }, ...data.sliders].map(item => <Pressable accessibilityRole="button" accessibilityState={{ selected: category === item.id }} key={String(item.id)} onPress={() => setCategory(item.id)} style={[m.chip, category === item.id && m.chipActive]}><Text style={[m.chipText, category === item.id && m.chipTextActive]}>{item.category_name}</Text></Pressable>)}
          </ScrollView>
          {!!currencyError && <View style={{ paddingHorizontal: 22, gap: 10 }}><Text accessibilityRole="alert" style={m.error}>{currencyError}</Text><MarketButton secondary label="Retry pricing" onPress={retry} /></View>}
          {categories.map(item => <MarketCategorySection key={item.id} category={item} currency={currency} busy={busy} onBuy={(product, term) => void buy(product, item.type === 'package' ? 'packages' : 'products', term)} onEnquire={name => void enquireMarket(name)} />)}
          {!categories.length && <View style={m.state}><Text style={m.heading}>{search ? 'Nothing here just yet.' : 'New possibilities are on the way.'}</Text><Text style={m.copy}>{search ? 'Try another search or explore a different category.' : 'Check back soon for new products and plans.'}</Text>{!!search && <MarketButton secondary label="Clear search" onPress={() => { setSearch(''); setCategory(null); }} />}</View>}
        </View>
        <View style={s.help}><Text style={m.eyebrow}>A LITTLE GUIDANCE?</Text><Text style={m.heading}>Find your perfect fit.</Text><Text style={m.copy}>Tell us what you’re building. We’ll help you choose.</Text><MarketButton secondary label="Talk to our team" onPress={() => void enquireMarket('Help choosing a product or plan')} /></View>
        <View style={{ alignItems: 'center', gap: 12 }}><Text style={m.eyebrow}>LUFERA INFOTECH · {new Date().getFullYear()}</Text><View style={m.row}>{(['privacy-policy', 'terms-conditions'] as const).map(kind => <Pressable key={kind} accessibilityRole="button" onPress={() => router.push({ pathname: '/legal-policy', params: { kind } })} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 }}><Text style={m.copy}>{kind === 'privacy-policy' ? 'Privacy' : 'Terms & conditions'}</Text></Pressable>)}</View></View>
      </>}
    </ScrollView>
  </View>;
}
const s = StyleSheet.create({
  intro: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }, stamp: { width: 58, height: 58, borderRadius: 21, backgroundColor: '#e0ebd4', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '12deg' }] },
  search: { flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1, borderColor: '#dbe2d6', borderRadius: 18, backgroundColor: '#fff', paddingLeft: 16, paddingRight: 4 }, input: { flex: 1, minHeight: 54, color: '#142c30', fontSize: 14, paddingVertical: 12 },
  hero: { padding: 23, borderRadius: 30, backgroundColor: '#dceac9', gap: 14, overflow: 'hidden' }, heroOrb: { position: 'absolute', width: 230, height: 230, borderRadius: 115, backgroundColor: '#c8dcad', top: -105, right: -100 }, heroTag: { fontSize: 10, fontWeight: '700', letterSpacing: 2, color: '#33563d' }, heroTitle: { fontSize: 30, lineHeight: 36, letterSpacing: -1.2, fontWeight: '700', color: '#183e31' }, heroCopy: { fontSize: 14, lineHeight: 22, color: '#365b43' }, heroImage: { height: 165, backgroundColor: '#d0e2ba', borderRadius: 20 },
  help: { marginHorizontal: 22, backgroundColor: '#e6ede5', borderRadius: 26, padding: 24, gap: 14 },
});
