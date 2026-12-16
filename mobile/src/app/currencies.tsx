import { useAppColors, useAppStyles, type AppColors } from '@/hooks/use-app-colors';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, RefreshControl,
  ScrollView, StyleSheet, Switch, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { apiRequest } from '../../services/api';
import { getAuthToken } from '../../services/authStorage';

type Fields = { name: string; code: string; symbol: string; type: 'Fiat' | 'Cryptocurrency'; active: boolean };
type Currency = Fields & { id: number; isDefault: boolean };
type Change = { id?: number; code: string; fields?: Fields | Pick<Fields, 'active'> };
const blank: Fields = { name: '', code: '', symbol: '', type: 'Fiat', active: false };

async function request(change?: Change, signal?: AbortSignal) {
  const token = await getAuthToken();
  if (!token) throw new Error('Please sign in to manage currencies.');
  const path = change?.id ? '/currencies/' + change.id : '/currencies';
  const method = !change ? 'GET' : !change.fields ? 'DELETE' : change.id ? 'PATCH' : 'POST';
  return apiRequest<{ data: Currency[] }>(path, {
    token, signal, method, body: JSON.stringify(change?.fields),
  });
}

export default function CurrenciesScreen() {
  const theme = useAppColors();
  const s = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [rows, setRows] = useState<Currency[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [draft, setDraft] = useState<(Fields & { id?: number }) | null>(null);
  const [confirm, setConfirm] = useState<Change | null>(null);

  function refresh() {
    if (busy) return;
    setLoading(true);
    setError('');
    setNotice('');
    load();
  }

  async function load(signal?: AbortSignal) {
    try {
      const result = await request(undefined, signal);
      if (!signal?.aborted) setRows(result.data);
    } catch (e) {
      if (!signal?.aborted) setError(e instanceof Error ? e.message : 'Unable to load currencies.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, []);

  const active = rows.find(row => row.active);
  const fallback = rows.find(row => row.isDefault);
  const filtered = rows.filter(row => [row.name, row.code, row.symbol, row.type]
    .some(value => value.toLowerCase().includes(query.trim().toLowerCase())));
  const last = Math.max(0, Math.ceil(filtered.length / limit) - 1);
  const current = Math.min(page, last);
  const busy = loading || saving;
  const open = !!(draft || confirm);

  function close() {
    if (saving) return;
    setError('');
    if (confirm) setConfirm(null);
    else setDraft(null);
  }

  async function persist(change: Change) {
    if (busy) return;
    setSaving(true);
    setNotice('');
    setError('');
    try {
      const { data } = await request(change);
      setRows(data);
      if (!change.id) {
        setQuery('');
        setPage(Math.max(0, Math.ceil(data.length / limit) - 1));
      }
      setDraft(null);
      setConfirm(null);
      setNotice(change.code + (change.fields ? ' saved.' : ' deleted.'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save changes.');
    } finally {
      setSaving(false);
    }
  }

  function submit() {
    if (!draft) return;
    const { id, type, active: enabled } = draft;
    const name = draft.name.trim();
    const symbol = draft.symbol.trim();
    const code = draft.code.trim().toUpperCase();
    if (!name || !symbol || !/^[A-Z0-9]{2,10}$/.test(code)) {
      return setError('Enter a name, a symbol and a code with 2 to 10 letters or digits.');
    }
    if (rows.some(row => row.code === code && row.id !== id)) {
      return setError(code + ' is already in use.');
    }
    const change = { id, code, fields: { name, symbol, code, type, active: enabled } };
    setError('');
    if (enabled && active && active.id !== id) setConfirm(change);
    else persist(change);
  }

  function button(label: string, action: () => void, kind: 'primary' | 'danger' | 'plain' = 'plain', disabled = false) {
    return (
      <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action}
        style={({ pressed }) => [s.button, kind === 'primary' && s.primary, (pressed || busy || disabled) && s.dim]}>
        <Text style={[s.link, kind === 'primary' && s.primaryText, kind === 'danger' && s.error]}>{label}</Text>
      </Pressable>
    );
  }

  return (
    <View style={s.screen}>
      <StatusBar style={theme.status} />
      <View style={[s.header, { paddingTop: insets.top + 12, paddingLeft: insets.left + 18, paddingRight: insets.right + 18 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Go back" style={s.icon}
          onPress={() => router.canGoBack() ? router.back() : router.replace('/more')}>
          <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={26} tintColor={theme.onMain} />
        </Pressable>
        <Text accessibilityRole="header" style={s.title}>Currencies</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Open my profile" style={s.icon} onPress={() => router.push('/profile')}>
          <SymbolView name={{ ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' }} size={28} tintColor={theme.onMain} />
        </Pressable>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingBottom: insets.bottom + 24, marginHorizontal: Math.max(insets.left, insets.right) }]}
        refreshControl={<RefreshControl refreshing={loading && !!rows.length} onRefresh={refresh} />}>
        {loading && !rows.length && <ActivityIndicator color={theme.main} />}
        {!!error && !open && <View style={s.card}><Text accessibilityRole="alert" style={s.error}>{error}</Text>{button('Retry', refresh)}</View>}
        {!!notice && <Text accessibilityLiveRegion="polite" style={s.success}>{notice}</Text>}
        {!!rows.length && <>
          <View style={[s.card, s.row]}>
            {[['Default', fallback?.code], ['Active', active?.code], ['Total', rows.length]].map(([label, value]) => (
              <View key={label} style={s.flex}><Text style={s.muted}>{label}</Text><Text style={s.heading}>{value ?? '—'}</Text></View>
            ))}
          </View>
          <View style={s.row}>
            <Text style={[s.heading, s.flex]}>All currencies</Text>
            {button('+ Add currency', () => { setDraft(blank); setError(''); setNotice(''); }, 'primary')}
          </View>
          <TextInput style={s.input} accessibilityLabel="Search currencies" placeholder="Search name, code, symbol or type"
            placeholderTextColor="#687882" value={query} onChangeText={value => { setQuery(value); setPage(0); }} />
          {!filtered.length && <Text style={s.muted}>No currencies match your search.</Text>}
          {filtered.slice(current * limit, (current + 1) * limit).map(row => (
            <View key={row.id} style={s.card}>
              <View style={s.row}>
                <View style={s.symbol}><Text adjustsFontSizeToFit numberOfLines={1} style={s.symbolText}>{row.symbol}</Text></View>
                <View style={s.flex}>
                  <Text style={s.heading}>{row.code}</Text>
                  <Text style={s.name}>{row.name}</Text>
                  <Text style={s.muted}>{row.type}{row.isDefault ? ' · Default' : ''}</Text>
                </View>
                <View style={s.status}>
                  {!row.isDefault && <Switch accessibilityLabel={row.code + ' active'} value={row.active} disabled={busy}
                    trackColor={{ true: theme.main }} onValueChange={enabled => {
                      setError(''); setNotice('');
                      const change = { id: row.id, code: row.code, fields: { active: enabled } };
                      if (enabled) setConfirm(change);
                      else persist(change);
                    }} />}
                  <Text style={row.active ? s.success : s.muted}>{row.active ? 'Active' : 'Inactive'}</Text>
                </View>
              </View>
              {!row.isDefault && <View style={s.actions}>
                {button('Edit', () => { setError(''); setNotice(''); setDraft(row); })}
                {button('Delete', () => { setError(''); setNotice(''); setConfirm({ id: row.id, code: row.code }); }, 'danger')}
              </View>}
            </View>
          ))}
          {filtered.length > 10 && <View style={s.row}>
            <Text style={[s.muted, s.flex]}>Per page</Text>
            {[10, 25, 50].map(n => <View key={n}>{button(String(n), () => { setLimit(n); setPage(0); }, limit === n ? 'primary' : 'plain')}</View>)}
          </View>}
          {last > 0 && <View style={s.row}>
            {button('Previous', () => setPage(current - 1), 'plain', !current)}
            <Text style={s.muted}>{current + 1} / {last + 1}</Text>
            {button('Next', () => setPage(current + 1), 'plain', current === last)}
          </View>}
        </>}
      </ScrollView>
      <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={s.scrim}>
          <ScrollView keyboardShouldPersistTaps="handled" style={s.dialog} contentContainerStyle={s.content}>
            {confirm ? <>
              <Text style={s.heading}>{confirm.fields ? 'Activate' : 'Delete'} {confirm.code}?</Text>
              <Text style={s.name}>{confirm.fields ? `This will replace ${active?.code} as the only active currency.` :
                'This action cannot be undone.' + (active?.id === confirm.id ? ` ${fallback?.code} will become active.` : '')}</Text>
            </> : draft && <>
              <Text style={s.heading}>{draft.id ? 'Edit currency' : 'Add currency'}</Text>
              {(['name', 'code', 'symbol'] as const).map(key => (
                <View key={key} style={s.field}>
                  <Text style={s.name}>{key[0].toUpperCase() + key.slice(1)}</Text>
                  <TextInput accessibilityLabel={'Currency ' + key} style={s.input} value={draft[key]} editable={!saving}
                    maxLength={{ name: 80, code: 10, symbol: 8 }[key]} autoCorrect={false}
                    autoCapitalize={key === 'code' ? 'characters' : 'none'}
                    onChangeText={value => setDraft({ ...draft, [key]: key === 'code' ? value.toUpperCase() : value })} />
                </View>
              ))}
              <Text style={s.name}>Type</Text>
              <View style={s.choices}>
                {(['Fiat', 'Cryptocurrency'] as const).map(type => <View key={type}>
                  {button(type, () => setDraft({ ...draft, type }), draft.type === type ? 'primary' : 'plain')}
                </View>)}
              </View>
              <View style={s.row}><Text style={s.name}>Active</Text>
                <Switch accessibilityLabel="Active" value={draft.active} disabled={saving} trackColor={{ true: theme.main }}
                  onValueChange={enabled => setDraft({ ...draft, active: enabled })} />
              </View>
            </>}
            {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
            {saving ? <ActivityIndicator color={theme.main} /> : <View style={s.actions}>
              {button('Cancel', close)}
              {confirm ? button(confirm.fields ? 'Activate' : 'Delete', () => persist(confirm), confirm.fields ? 'primary' : 'danger')
                : button('Save', submit, 'primary')}
            </View>}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f6fafb' },
  header: { backgroundColor: theme.main, flexDirection: 'row', alignItems: 'center', paddingBottom: 18, gap: 8 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: theme.onMain, fontSize: 24, fontWeight: '600' },
  content: { padding: 20, gap: 14 },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#e7edef', padding: 16, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  flex: { flex: 1, gap: 4 },
  status: { alignItems: 'center', gap: 4 },
  symbol: { backgroundColor: theme.focus ?? '#e8f7f7', width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', padding: 4 },
  symbolText: { fontSize: 22, fontWeight: '700', color: theme.focusIcon ?? '#007376' },
  heading: { color: '#14222c', fontSize: 18, fontWeight: '700' },
  name: { color: '#293944', fontSize: 15 },
  muted: { color: '#5d6e78', fontSize: 13 },
  success: { color: '#13734b', fontWeight: '600' },
  error: { color: '#b42338' },
  field: { gap: 6 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#d7e2e6', borderRadius: 12, paddingHorizontal: 14, minHeight: 48, fontSize: 15, color: '#14222c' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, borderTopWidth: 1, borderColor: '#edf1f3', paddingTop: 8 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', alignItems: 'center', borderRadius: 12, backgroundColor: '#f4f8fa' },
  link: { color: theme.link ?? '#006e72', fontWeight: '600', fontSize: 15 },
  primary: { backgroundColor: theme.main },
  primaryText: { color: theme.buttonText ?? theme.onMain },
  dim: { opacity: 0.5 },
  scrim: { flex: 1, backgroundColor: '#14222c66', justifyContent: 'center', alignItems: 'center', padding: 20 },
  dialog: { flexGrow: 0, width: '100%', maxWidth: 420, maxHeight: '90%', borderRadius: 20, backgroundColor: '#fff' },
});
