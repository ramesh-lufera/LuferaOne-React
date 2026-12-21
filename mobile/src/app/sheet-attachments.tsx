import { MorePageLayout } from '@/components/more-page-layout';
import { router, useLocalSearchParams } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Modal, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetButton, SheetIcon, useSheetTheme } from '@/components/sheets/ui';
import { sheetContent, sheetDate, sheetRequest, type SheetAttachment, type SheetDetail } from '../../services/sheets';
import { downloadSheetAttachment, uploadSheetAttachment } from '../../services/sheetFiles';

type Pending = DocumentPicker.DocumentPickerAsset & { link?: string };
export default function SheetAttachmentsPage() {
  const { id, rowId = ':sheet' } = useLocalSearchParams<{ id: string; rowId?: string }>();
  const theme = useSheetTheme(); const { s } = theme; const insets = useSafeAreaInsets();
  const [files, setFiles] = useState<SheetAttachment[]>([]);
  const [pending, setPending] = useState<Pending[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [ascending, setAscending] = useState(false);
  const [rowLabel, setRowLabel] = useState('Sheet');
  const [revision, setRevision] = useState(0);
  const operation = useRef(false);
  const request = useRef<AbortController | null>(null);
  const path = `/${id}${rowId === ':sheet' ? '' : `/rows/${encodeURIComponent(rowId)}`}/attachments`;
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    if (!/^[1-9]\d*$/.test(id || '')) { Promise.resolve().then(() => { setError('Invalid sheet.'); setLoading(false); }); return; }
    Promise.all([sheetRequest<{ attachments: SheetAttachment[] }>(path, { signal: controller.signal }), sheetRequest<SheetDetail>(`/${id}`, { signal: controller.signal })])
      .then(([result, detail]) => { if (!controller.signal.aborted) { setFiles(result.attachments); const index = sheetContent(detail.sheet).rows.findIndex(row => row[0].rowId === rowId); setRowLabel(rowId === ':sheet' ? 'Sheet' : `Row ${index + 1}`); } })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message || 'Unable to load attachments.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, rowId, path, revision]);
  const close = useCallback(() => {
    if (operation.current) return;
    if (pending.length) { Alert.alert('Discard selected attachments?', 'These items have not been uploaded.', [{ text: 'Keep', style: 'cancel' }, { text: 'Discard', style: 'destructive', onPress: () => setPending([]) }]); return; }
    if (router.canGoBack()) router.back(); else router.replace({ pathname: '/sheet-editor', params: { id } });
  }, [id, pending.length]);
  useEffect(() => {
    if (!busy && !pending.length) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { close(); return true; });
    return () => subscription.remove();
  }, [busy, pending.length, close]);
  async function pick(camera: boolean) {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError(''); setSuccess('');
    try {
      let assets: Pending[];
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) throw new Error('Allow camera access to take an attachment photo.');
        const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8, base64: true });
        if (result.canceled) return;
        assets = result.assets.map(asset => ({ uri: asset.uri, base64: asset.base64 ?? undefined, name: asset.fileName || `photo-${Date.now()}.jpg`, lastModified: Date.now(), mimeType: asset.mimeType || 'image/jpeg', size: asset.fileSize, file: asset.file }));
      } else {
        const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: Platform.OS !== 'android' });
        if (result.canceled) return;
        assets = result.assets;
      }
      if (assets.some(asset => (asset.size || 0) > 20 * 1024 * 1024)) throw new Error('Choose files smaller than 20 MB each.');
      setPending(current => [...current, ...assets]); setExpanded(false);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to select attachment.'); }
    finally { operation.current = false; setBusy(false); }
  }
  async function upload() {
    if (operation.current || !pending.length) return;
    operation.current = true; setBusy(true); setError(''); setSuccess('');
    const controller = new AbortController(); request.current = controller;
    let completed = 0;
    try {
      for (const selected of pending) {
        let asset: DocumentPicker.DocumentPickerAsset = selected; let temporary: string | undefined;
        try {
          if (selected.link) {
            const text = `[InternetShortcut]\nURL=${selected.link}\n`;
            if (Platform.OS === 'web') { const file = new File([text], selected.name, { type: 'text/plain' }); asset = { ...selected, file }; }
            else { if (!FileSystem.cacheDirectory) throw new Error('File storage is unavailable.'); temporary = `${FileSystem.cacheDirectory}sheet-link-${Date.now()}.url`; await FileSystem.writeAsStringAsync(temporary, text); asset = { ...selected, uri: temporary }; }
          }
          const uploaded = await uploadSheetAttachment(Number(id), rowId, asset, controller.signal);
          completed++;
          if (!controller.signal.aborted) setFiles(current => [uploaded, ...current]);
        } finally { if (temporary) await FileSystem.deleteAsync(temporary, { idempotent: true }).catch(() => {}); }
      }
      if (!controller.signal.aborted) setSuccess('Attachments successfully added');
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Upload failed.'); }
    finally { if (!controller.signal.aborted) { setPending(current => current.slice(completed)); setBusy(false); } operation.current = false; request.current = null; }
  }
  async function open(file: SheetAttachment) {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError('');
    try { await downloadSheetAttachment(Number(id), rowId, file); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Unable to open attachment.'); }
    finally { operation.current = false; setBusy(false); }
  }
  const iconButton = { minWidth: 48, minHeight: 48, alignItems: 'center' as const, justifyContent: 'center' as const };
  const ordered = [...files].sort((a, b) => ascending ? a.name.localeCompare(b.name) : b.id - a.id);
  return <MorePageLayout disabled={busy || pending.length > 0}>
    <View style={[s.screen, { paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <View style={{ paddingTop: insets.top + 8, paddingBottom: 12, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 16, backgroundColor: theme.main }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to sheet" disabled={busy} onPress={close} style={iconButton}><SheetIcon name="arrow_back" size={28} color={theme.onMain} /></Pressable>
      <Text accessibilityRole="header" style={{ flex: 1, fontSize: 24, color: theme.onMain }}>{pending.length ? `${pending.length} ${pending.length === 1 ? 'item' : 'items'}` : 'Attachments'}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={pending.length ? 'Add more files' : 'Sort attachments'} disabled={busy || loading} onPress={() => pending.length ? void pick(false) : setAscending(value => !value)} style={iconButton}><SheetIcon name={pending.length ? 'add' : 'swap_vert'} size={29} color={theme.onMain} /></Pressable>
    </View>
    {(loading || busy) && <ActivityIndicator color={theme.main} style={{ margin: 12 }} />}
    {!!error && <View style={s.content}><Text accessibilityRole="alert" style={s.error}>{error}</Text>{!loading && !files.length && !pending.length && <SheetButton title="Retry" secondary onPress={() => { setLoading(true); setError(''); setRevision(value => value + 1); }} />}</View>}
    <ScrollView contentContainerStyle={{ flexGrow: 1, paddingBottom: pending.length ? 15 : 260 }}>
      {!loading && !pending.length && !files.length && !error && <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 35, gap: 22, paddingTop: 90 }}><SheetIcon name="attach_file" size={88} color={s.muted.color} /><Text style={[s.title, { fontSize: 28, textAlign: 'center', color: s.muted.color }]}>Add an attachment</Text><Text style={[s.text, { textAlign: 'center', lineHeight: 26 }]}>Attach links, photos, and files to work items. Tap the plus icon to get started.</Text></View>}
      {pending.length ? pending.map((asset, index) => <View key={`${index}-${asset.uri}`} style={[s.row, { padding: 18, borderBottomWidth: 1, borderColor: s.input.borderColor }]}><SheetIcon name={asset.link ? 'link' : 'description'} size={28} /><Text style={[s.text, { flex: 1 }]}>{asset.name}</Text><Pressable accessibilityRole="button" accessibilityLabel={`Options for ${asset.name}`} disabled={busy} onPress={() => Alert.alert(asset.name, 'Selected attachment', [{ text: 'Remove', style: 'destructive', onPress: () => setPending(current => current.filter((_, item) => item !== index)) }, { text: 'Cancel', style: 'cancel' }])} style={iconButton}><SheetIcon name="more_vert" /></Pressable></View>) : ordered.map(file => <Pressable key={file.id} accessibilityRole="button" accessibilityLabel={`Open ${file.name}`} disabled={busy} onPress={() => void open(file)} style={[s.row, { padding: 20, borderBottomWidth: 1, borderColor: s.input.borderColor }]}><SheetIcon name="description" size={30} /><View style={{ flex: 1, gap: 6 }}><Text style={[s.text, { fontSize: 19 }]}>{file.name}</Text><Text style={s.muted}>{file.created_at ? `${sheetDate(file.created_at)} ` : ''}{file.user?.name ? `by ${file.user.name} ` : ''}on {rowLabel} ({(file.size / 1024).toFixed(2)} KB)</Text></View></Pressable>)}
    </ScrollView>
    {!!success && !pending.length && <Text accessibilityRole="alert" style={[s.text, { paddingHorizontal: 20, paddingBottom: 12 }]}>{success}</Text>}
    {pending.length ? <View style={{ padding: 24 }}><SheetButton title={busy ? 'Uploading…' : 'UPLOAD'} disabled={busy || loading} onPress={() => void upload()} /></View> : <View style={{ position: 'absolute', bottom: insets.bottom + 24, right: insets.right + 22, gap: 15, alignItems: 'center' }}>{expanded && [{ label: 'Camera', icon: 'photo_camera' }, { label: 'Choose files or photos', icon: 'attach_file' }, { label: 'Attach link', icon: 'link' }].map(action => <Pressable key={action.label} accessibilityRole="button" accessibilityLabel={action.label} disabled={busy || loading} onPress={() => { if (action.icon === 'link') { setLinkOpen(true); setLink(''); setError(''); } else void pick(action.icon === 'photo_camera'); }} style={[iconButton, { width: 54, height: 54, borderRadius: 27, backgroundColor: s.card.backgroundColor, borderWidth: 1, borderColor: s.input.borderColor, elevation: 3 }]}><SheetIcon name={action.icon} size={27} /></Pressable>)}<Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Close attachment menu' : 'Add attachment'} accessibilityState={{ expanded }} disabled={busy || loading} onPress={() => setExpanded(value => !value)} style={[iconButton, { width: 65, height: 65, borderRadius: 33, backgroundColor: theme.main }]}><SheetIcon name={expanded ? 'close' : 'add'} color={theme.onMain} size={34} /></Pressable></View>}
    <Modal visible={linkOpen} transparent animationType="fade" onRequestClose={() => setLinkOpen(false)}><View style={{ flex: 1, justifyContent: 'center', padding: 24, backgroundColor: `${s.text.color}77` }}><View style={[s.card, { gap: 16 }]}><Text style={s.title}>Attach link</Text><Text style={s.muted}>The link is saved as an Internet Shortcut (.url) attachment.</Text><TextInput accessibilityLabel="Attachment URL" autoCapitalize="none" keyboardType="url" value={link} onChangeText={setLink} placeholder="https://example.com" placeholderTextColor={s.muted.color} style={s.input} /><SheetButton title="Add" disabled={!link.trim()} onPress={() => { try { const url = new URL(link.trim()); if (!['https:', 'http:'].includes(url.protocol)) throw new Error(); setPending(current => [...current, { uri: url.href, link: url.href, name: `${url.hostname}.url`, lastModified: Date.now(), mimeType: 'text/plain' }]); setLinkOpen(false); setExpanded(false); } catch { Alert.alert('Invalid link', 'Enter a complete http or https URL.'); } }} /><SheetButton title="Cancel" secondary onPress={() => setLinkOpen(false)} /></View></View></Modal>
    </View>
  </MorePageLayout>;
}
