import { type AppColors, useAppStyles, useAppColors } from '@/hooks/use-app-colors';
import { useCurrentUser } from '@/hooks/use-current-user';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import * as Linking from 'expo-linking';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import LegalPolicyContent from './legal-policy-content';
import { ApiError } from '../../services/api';
import { loadPolicy, policyTitles, savePolicy, type LegalPolicy, type PolicyKind } from '../../services/legalPolicies';

export default function LegalPolicyScreen({ kind, editing = false }: { kind: PolicyKind; editing?: boolean }) {
  const { user } = useCurrentUser();
  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [policy, setPolicy] = useState<LegalPolicy | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const title = policyTitles[kind];
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    setLoading(true); setError('');
    loadPolicy(kind, controller.signal, editing).then(value => {
      if (!controller.signal.aborted) setPolicy(value);
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof ApiError && failure.status === 401 ? 'Please sign in to edit this page.' : failure instanceof ApiError && failure.status === 403 ? 'You do not have permission to edit this page.' : failure instanceof Error ? failure.message : 'Unable to load content.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [kind, editing, revision]));

  async function save(content: string) {
    try {
      const saved = await savePolicy(kind, content);
      return { content: saved.content };
    } catch (failure) {
      return { error: failure instanceof ApiError ? failure.errors?.content?.[0] || (failure.status === 403 ? 'You do not have permission to edit this page.' : failure.message) : failure instanceof Error ? failure.message : 'Unable to save. Please try again.' };
    }
  }
  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 14, paddingLeft: insets.left + 10, paddingRight: insets.right + 18 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={editing ? `Back to ${title}` : 'Back to More'} onPress={() => router.canGoBack() ? router.back() : router.replace(editing ? { pathname: '/legal-policy', params: { kind } } : '/more')} style={styles.back}><SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }} size={25} tintColor={theme.onMain} /></Pressable>
      <Text accessibilityRole="header" style={styles.title}>{editing ? `Edit ${title}` : title}</Text>
      {!editing && isAdmin && <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${title}`} onPress={() => router.push({ pathname: '/legal-policy-edit', params: { kind } })} style={[styles.edit, styles.headerEdit]}><SymbolView name={{ ios: 'pencil', android: 'edit', web: 'edit' }} size={18} tintColor={theme.onMain} /><Text style={[styles.editText, styles.headerEditText]}>Edit</Text></Pressable>}
    </View>
    <View style={styles.body}>
    {loading ? <View style={styles.state}><ActivityIndicator color={theme.main} /><Text style={styles.muted}>Loading {title}…</Text></View> : error ? <View style={styles.state}><Text accessibilityRole="alert" style={styles.error}>{error}</Text>{editing && error === 'Please sign in to edit this page.' && <Pressable accessibilityRole="button" onPress={() => router.push('/sign-in')} style={styles.edit}><Text style={styles.editText}>Sign In</Text></Pressable>}<Pressable accessibilityRole="button" onPress={() => setRevision(value => value + 1)} style={styles.edit}><Text style={styles.editText}>Try again</Text></Pressable></View> : policy && <>

      {!editing && !policy.content ? <View style={styles.state}><Text style={styles.muted}>{title} has not been published yet.</Text></View> : <View style={[styles.document, { paddingBottom: insets.bottom }]}><LegalPolicyContent theme={theme} key={`${kind}-${revision}`} title={title} content={policy.content} editing={editing} onSave={save} onOpenLink={async url => { if (/^(https?:\/\/|mailto:)/i.test(url)) await Linking.openURL(url); }} dom={{ style: { flex: 1 }, containerStyle: { flex: 1 } }} /></View>}
    </>}
    </View>
  </View>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.main }, header: { backgroundColor: theme.main, flexDirection: 'row', alignItems: 'center', paddingBottom: 31, gap: 6 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, title: { flex: 1, color: theme.onMain, fontSize: 20, fontWeight: '600' },
  edit: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 12, borderRadius: 10, backgroundColor: theme.focus ?? '#e4f4f4' }, editText: { color: theme.buttonText ?? '#007b80', fontSize: 15, fontWeight: '600' },
  body: { flex: 1, marginTop: -15, borderTopLeftRadius: 29, borderTopRightRadius: 29, backgroundColor: '#fff', overflow: 'hidden', paddingTop: 14 },
  headerEdit: { backgroundColor: 'transparent' }, headerEditText: { color: theme.onMain },
  document: { flex: 1 }, state: { flex: 1, padding: 24, alignItems: 'center', justifyContent: 'center', gap: 16 }, muted: { color: '#647681', fontSize: 15, textAlign: 'center', lineHeight: 23 }, error: { color: '#b63b35', fontSize: 15, textAlign: 'center' }, access: { padding: 12, gap: 8 },
});
