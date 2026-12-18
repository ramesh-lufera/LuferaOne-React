import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { catalogSlug, marketDurations, marketMoney, termLabel, type MarketCategory, type MarketCurrency, type MarketItem } from '../../../services/marketplace';
import { m, MarketButton, MarketIcon, MarketImage, teal } from './ui';

export function openMarketItem(item: MarketItem, kind: 'products' | 'packages') {
  router.push({ pathname: '/marketplace-item', params: { kind, slug: catalogSlug(item.page_path) } });
}
export function MarketCategorySection({ category, currency, onBuy, busy, onEnquire, fullWidth = false }: {
  category: MarketCategory; currency: MarketCurrency | null; onBuy: (item: MarketItem, term: number) => void;
  busy: boolean; onEnquire: (name: string) => void; fullWidth?: boolean;
}) {
  const { width } = useWindowDimensions();
  const durations = marketDurations(category.items);
  const [duration, setDuration] = useState('');
  const selected = durations.includes(duration) ? duration : durations[0];
  const isPackage = category.type === 'package';
  const items = category.items.filter(item => !isPackage || item.pricing_locked || item.durations?.some(term => termLabel(term) === selected));
  const cardWidth = Math.min(width - (fullWidth ? 40 : 62), 380);
  return <View style={{ gap: 18 }}>
    <View style={{ paddingHorizontal: 22, gap: 7 }}>
      <Text style={m.eyebrow}>{isPackage ? 'PLANS THAT GROW WITH YOU' : 'BUILT FOR YOUR EVERYDAY'}</Text>
      <View style={[m.row, { justifyContent: 'space-between' }]}><Text accessibilityRole="header" style={[m.heading, { flex: 1 }]}>{category.category_name}</Text>
        {!fullWidth && <Pressable accessibilityRole="button" accessibilityLabel={`View all ${category.category_name}`} style={m.iconButton} onPress={() => router.push({ pathname: '/marketplace-category', params: { slug: catalogSlug(category.page_path) } })}><MarketIcon name="arrow" /></Pressable>}
      </View>
      {!!category.description && <Text numberOfLines={fullWidth ? undefined : 3} style={m.copy}>{category.description}</Text>}
    </View>
    {isPackage && durations.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 22, gap: 8 }}>{durations.map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: selected === value }} onPress={() => setDuration(value)} style={[m.chip, selected === value && m.chipActive]}><Text style={[m.chipText, selected === value && m.chipTextActive]}>{value}</Text></Pressable>)}</ScrollView>}
    <ScrollView horizontal={!fullWidth} showsHorizontalScrollIndicator={false} snapToInterval={cardWidth + 14} decelerationRate="fast" contentContainerStyle={{ paddingHorizontal: 22, gap: 14 }}>
      {items.map((item, index) => <MarketCard key={item.id} item={item} isPackage={isPackage} selected={selected} currency={currency} width={cardWidth} index={index} busy={busy} onBuy={term => onBuy(item, term)} onEnquire={onEnquire} />)}
      {!items.length && <Text style={m.copy}>No items available in this category yet.</Text>}
    </ScrollView>
  </View>;
}
function MarketCard({ item, isPackage, selected, currency, width, index, busy, onBuy, onEnquire }: {
  item: MarketItem; isPackage: boolean; selected?: string; currency: MarketCurrency | null; width: number; index: number; busy: boolean;
  onBuy: (term: number) => void; onEnquire: (name: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const termIndex = isPackage ? (item.durations || []).findIndex(term => termLabel(term) === selected) : 0;
  const variant = item.durations?.[termIndex];
  const price = isPackage ? variant?.price : item.price;
  const previous = isPackage ? variant?.preview_price : item.preview_price;
  const features = [...(item.inclusions || []).map(text => ({ text, included: true })), ...(item.exclusions || []).map(text => ({ text, included: false }))];
  return <View style={[m.card, { width, ...(isPackage && index % 2 === 1 ? { backgroundColor: '#edf5e9', borderColor: '#b9cdb0' } : {}) }]}>
    {!isPackage && <MarketImage uri={item.image_url || item.product_image_url || item.banner_url} style={{ height: 174, margin: -8, marginBottom: 4 }} />}
    {isPackage && <View style={[m.row, { justifyContent: 'space-between' }]}><View style={{ width: 42, height: 42, borderRadius: 15, backgroundColor: '#dfebd6', alignItems: 'center', justifyContent: 'center' }}><MarketIcon name="spark" color={teal} /></View><Text style={m.eyebrow}>PACKAGE / {String(index + 1).padStart(2, '0')}</Text></View>}
    <Pressable accessibilityRole="button" onPress={() => openMarketItem(item, isPackage ? 'packages' : 'products')}><Text style={m.heading}>{item.title || item.name}</Text></Pressable>
    {!!(item.subtitle || item.short_description) && <Text style={m.copy} numberOfLines={3}>{item.subtitle || item.short_description}</Text>}
    <View style={{ gap: 3 }}>
      {!item.pricing_locked && previous != null && Number(previous) > Number(price) && <Text style={m.oldPrice}>{marketMoney(previous, currency)}</Text>}
      <View style={[m.row, { flexWrap: 'wrap', alignItems: 'baseline' }]}><Text style={m.price}>{item.pricing_locked ? 'Sign in for pricing' : marketMoney(price, currency)}</Text>{isPackage && variant && <Text style={m.copy}>/ {termLabel(variant)}</Text>}</View>
    </View>
    <MarketButton disabled={busy || !currency || !!item.pricing_locked || (isPackage && !variant) || price == null} label={isPackage ? 'Choose package' : 'Buy now'} onPress={() => onBuy(termIndex)} />
    {isPackage && features.length > 0 && <><View style={m.divider} />{(expanded ? features : features.slice(0, 5)).map((feature, i) => <View key={i} style={[m.row, { alignItems: 'flex-start' }]}><Text style={{ color: feature.included ? teal : '#8a675e', fontWeight: '700' }}>{feature.included ? '✓' : '×'}</Text><Text style={[m.copy, { flex: 1 }]}>{feature.text}</Text></View>)}{features.length > 5 && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[m.chipText, { color: teal }]}>{expanded ? 'Show less −' : 'Show all features +'}</Text></Pressable>}</>}
    <View style={[m.row, { justifyContent: 'space-between' }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`View ${item.name}`} onPress={() => openMarketItem(item, isPackage ? 'packages' : 'products')} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={[m.chipText, { color: teal }]}>View details ↗</Text></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={`Enquire about ${item.name}`} onPress={() => onEnquire(item.name)} style={{ minHeight: 44, justifyContent: 'center' }}><Text style={m.copy}>Enquire</Text></Pressable>
    </View>
  </View>;
}
