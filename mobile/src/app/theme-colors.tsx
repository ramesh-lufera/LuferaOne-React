import { type AppColors, useAppStyles, useAppColors, useApplyColors } from '@/hooks/use-app-colors';
import { uuid } from 'expo-modules-core';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiRequest } from '../../services/api';
import { getAuthToken } from '../../services/authStorage';

const icon = (ios: string, material: string) => ({ ios, android: material, web: material } as SymbolViewProps['name']);
type Colors = { color: string; focus: string; text: string };
type Palette = Colors & { id: string; label: string };
type Settings = Colors & { palette_id: string };
type Data = { palettes: Palette[]; settings: Settings | null };

const presets: Palette[] = [
  { id: 'lufera-infotech', label: 'Lufera Infotech', color: '#1d8b8d', focus: '#d8e6e7', text: '#0b1d1f' },
  { id: 'blue', label: 'Blue', color: '#487fff', focus: '#bfdcff', text: '#000000' },
  { id: 'magenta', label: 'Magenta', color: '#8252e9', focus: '#ebd7ff', text: '#000000' },
  { id: 'orange', label: 'Orange', color: '#ff9f29', focus: '#fef9c3', text: '#000000' },
  { id: 'green', label: 'Green', color: '#16a34a', focus: '#dcfce7', text: '#000000' },
  { id: 'red', label: 'Red', color: '#dc2626', focus: '#fee2e2', text: '#000000' },
  { id: 'blue-dark', label: 'Blue Dark', color: '#2563eb', focus: '#dbeafe', text: '#000000' },
];


const defaults = { color: '#487fff', focus: '#dbe9ff', text: '#000000' };
const fields = [['color', 'Main'], ['focus', 'Focus'], ['text', 'Text']] as const;
const valid = (value: string) => /^#[0-9a-f]{6}$/i.test(value);
const validColors = (colors: Colors) => fields.every(([key]) => valid(colors[key]));

async function request<T>(path = '', method = 'GET', body?: object, signal?: AbortSignal) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to manage theme colors.');
  return apiRequest<T>('/theme-color-palettes' + path, {
    token, method, signal, body: JSON.stringify(body),
  });
}

function Swatches({ colors }: { colors: Colors }) {
  const styles = useAppStyles(createStyles);
  return (
    <View style={styles.strip}>
      {fields.map(([key]) => (
        <View key={key} style={{ flex: key === 'color' ? 3 : 1, backgroundColor: valid(colors[key]) ? colors[key] : '#eee' }} />
      ))}
    </View>
  );
}

export default function ThemeColorsScreen() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const applyColors = useApplyColors();
  const [data, setData] = useState<Data | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState('blue');
  const [custom, setCustom] = useState(defaults);
  const [draft, setDraft] = useState<Palette | null>(null);
  const [remove, setRemove] = useState<Palette | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const saved = data?.palettes ?? [];
  const editing = saved.some(item => item.id === draft?.id);
  const choice = [...presets, ...saved].find(item => item.id === selected);
  const colors = draft ?? choice ?? custom;

  useEffect(() => {
    const controller = new AbortController();
    request<Data>('', 'GET', undefined, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setData(result);
      applyColors(result.settings);
      setSelected(result.settings?.palette_id ?? 'blue');
      if (result.settings?.palette_id === 'custom') setCustom(result.settings);
    }).catch(reason => {
      if (!controller.signal.aborted) setError(reason.message);
    });
    return () => controller.abort();
  }, [attempt, applyColors]);

  function clearFeedback() {
    setError('');
    setNotice('');
  }

  async function submit() {
    if (!data || busy) return;
    clearFeedback();
    if (draft && !draft.label.trim()) return setError('Enter a color name.');
    if (!remove && !validColors(colors)) return setError('Use six hexadecimal digits for each color.');
    setBusy(true);
    try {
      if (remove) {
        const { settings } = await request<Pick<Data, 'settings'>>('/' + remove.id, 'DELETE');
        applyColors(settings);
        setData({ settings, palettes: saved.filter(item => item.id !== remove.id) });
        if (selected === remove.id) setSelected(settings?.palette_id ?? 'blue');
        if (settings?.palette_id === 'custom') setCustom(settings);
        setRemove(null);
        setNotice('Palette deleted.');
      } else if (draft) {
        const { palette } = await request<{ palette: Palette }>(
          editing ? '/' + draft.id : '', editing ? 'PUT' : 'POST',
          { ...draft, label: draft.label.trim() }
        );
        setData({ ...data, palettes: editing ? saved.map(item => item.id === palette.id ? palette : item) : [...saved, palette] });
        setSelected(palette.id);
        setDraft(null);
        setNotice('Palette saved. Tap Save changes to apply it.');
      } else {
        const { color, focus, text } = colors;
        const { settings } = await request<{ settings: Settings }>('/settings', 'PUT', { palette_id: selected, color, focus, text });
        applyColors(settings);
        setData({ ...data, settings });
        setNotice('Theme colors saved and applied.');
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to save changes. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function action(label: string, run: () => void, danger = false) {
    return (
      <Pressable accessibilityRole="button" disabled={busy} onPress={run} style={styles.action}>
        <Text style={[styles.link, danger && styles.red, theme.buttonText && { color: theme.buttonText }]}>{label}</Text>
      </Pressable>
    );
  }

  function option(item: Palette) {
    const active = selected === item.id;
    return (
      <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ checked: active }}
        disabled={busy} onPress={() => { clearFeedback(); setSelected(item.id); }}
        style={[styles.tile, active && styles.active]}>
        <Swatches colors={item} />
        <View style={styles.row}>
          <Text style={[styles.name, theme.buttonText && { color: theme.buttonText }]}>{item.label}</Text>
          <View style={[styles.radio, active && styles.checked]} />
        </View>
      </Pressable>
    );
  }

  return (
    <View style={styles.screen}>
      <StatusBar style={theme.status} />
      <View style={[styles.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.canGoBack() ? router.back() : router.replace('/more')} style={styles.iconButton}>
          <SymbolView name={icon('arrow.left', 'arrow_back')} size={26} tintColor={theme.onMain} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.title}>Theme Colors</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Open my profile" onPress={() => router.push('/profile')} style={styles.iconButton}>
          <SymbolView name={icon('person.crop.circle', 'account_circle')} size={28} tintColor={theme.onMain} />
        </Pressable>
      </View>
      <ScrollView key={draft?.id ?? remove?.id ?? 'main'} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 18, gap: 16, paddingBottom: insets.bottom + 28, paddingHorizontal: 18 + Math.max(insets.left, insets.right) }}>
        {!data ? error ? (
          <View style={styles.card}>
            <Text style={styles.red}>{error}</Text>
            {action('Retry', () => { clearFeedback(); setAttempt(value => value + 1); })}
          </View>
        ) : <ActivityIndicator color={theme.main} /> : (
          <>
            {!draft && !remove && (
              <>
                <View style={styles.row}>
                  <Text style={styles.heading}>Color palettes</Text>
                  {action('+ Add color', () => {
                    clearFeedback();
                    setDraft({ ...defaults, id: uuid.v4(), label: '' });
                  })}
                </View>
                <View style={styles.grid}>
                  {presets.map(option)}
                  {option({ ...custom, id: 'custom', label: 'Custom' })}
                </View>
                {saved.length > 0 && <Text style={styles.heading}>Saved palettes</Text>}
                {saved.map(item => (
                  <View key={item.id} style={styles.row}>
                    {option(item)}
                    {action('Edit', () => { clearFeedback(); setDraft(item); })}
                    {action('Delete', () => { clearFeedback(); setRemove(item); }, true)}
                  </View>
                ))}
              </>
            )}
            <View style={styles.card}>
              {remove ? (
                <>
                  <Text style={styles.heading}>Delete “{remove.label}”?</Text>
                  <Swatches colors={remove} />
                  <Text style={styles.note}>This removes the shared palette. Applied colors will be kept as custom colors.</Text>
                </>
              ) : (
                <>
                  <Text style={styles.heading}>{draft ? editing ? 'Edit palette' : 'Add palette' : choice?.label ?? 'Custom colors'}</Text>
                  {draft && (
                    <TextInput style={styles.input} accessibilityLabel="Color name" placeholder="Color name" placeholderTextColor="#647580"
                      editable={!busy} maxLength={100} value={draft.label}
                      onChangeText={label => { clearFeedback(); setDraft({ ...draft, label }); }} />
                  )}
                  <View style={[styles.preview, { backgroundColor: valid(colors.focus) ? colors.focus : '#eee' }]}>
                    <View style={[styles.dot, { backgroundColor: valid(colors.color) ? colors.color : '#fff' }]} />
                    <Text style={{ color: valid(colors.text) ? colors.text : '#000', fontWeight: '600' }}>Theme preview</Text>
                  </View>
                  {fields.map(([key, label]) => (
                    <View key={key} style={styles.row}>
                      <View style={[styles.dot, { backgroundColor: valid(colors[key]) ? colors[key] : '#fff' }]} />
                      <Text style={styles.name}>{label}</Text>
                      <TextInput accessibilityLabel={label + ' hex color'} editable={!busy} autoCorrect={false} autoCapitalize="characters"
                        style={[styles.input, { width: 116 }, !valid(colors[key]) && { borderColor: '#bc3041' }]}
                        value={colors[key]} maxLength={7} selectTextOnFocus
                        onChangeText={value => {
                          clearFeedback();
                          const next = { ...colors, [key]: '#' + value.replace(/^#/, '').slice(0, 6) };
                          if (draft) setDraft({ ...draft, ...next });
                          else { setCustom(next); setSelected('custom'); }
                        }} />
                    </View>
                  ))}
                  <Text style={styles.note}>{draft ? 'Save this palette for reuse. You can apply it separately.' : 'Editing a hex value creates a custom selection. Saving changes updates the mobile app and shared web theme.'}</Text>
                </>
              )}
              {!!error && <Text accessibilityRole="alert" style={styles.red}>{error}</Text>}
              {!!notice && <Text accessibilityLiveRegion="polite" style={styles.link}>{notice}</Text>}
              <Pressable accessibilityRole="button" disabled={busy} onPress={submit}
                style={({ pressed }) => [styles.primary, remove && { backgroundColor: '#b5283b' }, (pressed || busy) && { opacity: 0.7 }]}>
                {busy ? <ActivityIndicator color={theme.onMain} /> :
                  <Text style={styles.buttonText}>{remove ? 'Delete palette' : draft ? 'Save palette' : 'Save changes'}</Text>}
              </Pressable>
              {(draft || remove) && action('Cancel', () => { clearFeedback(); setDraft(null); setRemove(null); })}
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f6fafb' },
  header: { backgroundColor: theme.main, flexDirection: 'row', alignItems: 'center', paddingBottom: 18, gap: 8 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: theme.onMain, fontSize: 24, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heading: { flex: 1, fontSize: 19, fontWeight: '700', color: '#163444' },
  name: { flex: 1, fontSize: 14, fontWeight: '600', color: '#234151' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '46%', padding: 12, borderRadius: 16, backgroundColor: '#fff', gap: 11, borderWidth: 1.5, borderColor: '#e1ebed' },
  active: { borderColor: theme.main, backgroundColor: theme.focus ?? '#eafafa' },
  strip: { height: 34, borderRadius: 9, overflow: 'hidden', flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderColor: '#ccdadd' },
  radio: { width: 17, height: 17, borderRadius: 9, borderWidth: 1, borderColor: '#acbfc5', backgroundColor: '#fff' },
  checked: { borderColor: theme.accent ?? '#008489', borderWidth: 5 },
  action: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4 },
  link: { color: theme.link ?? '#00747a', fontWeight: '600' },
  red: { color: '#b5283b' },
  card: { backgroundColor: '#fff', borderRadius: 18, padding: 16, gap: 12, borderColor: '#e1ebed', borderWidth: 1 },
  preview: { padding: 16, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { height: 26, width: 26, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: '#bcced2' },
  input: { color: '#163444', borderRadius: 10, borderWidth: 1, borderColor: '#cddce0', paddingHorizontal: 12, minHeight: 46, fontSize: 16 },
  note: { fontSize: 14, lineHeight: 21, color: '#556e79' },
  primary: { backgroundColor: theme.accent ?? '#007d83', minHeight: 50, alignItems: 'center', justifyContent: 'center', borderRadius: 12 },
  buttonText: { color: theme.buttonText ?? theme.onMain, fontSize: 16, fontWeight: '700' },
});
