import { router, useFocusEffect, usePreventRemove } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SheetButton, SheetHeader, SheetIcon, useSheetTheme } from '@/components/sheets/ui';
import { Canvas, Settings } from '@/components/form-builder/editor';
import { Response } from '@/components/form-builder/response';
import { SharePanel } from '@/components/form-builder/share';
import { Icon, Notice, Panel, Tabs, Toggle, ui, useAction, useContentStyle } from '@/components/form-builder/ui';
import { errorText, formTitle, getForm, listForms, saveForm, setActive, type BuilderForm, type Draft } from '../../services/formBuilder';

type Workspace = { form?: BuilderForm; mode: 'edit' | 'view' };
const groups = ['My forms', 'Wizard forms'] as const;
const tabs = ['Form', 'Wizard', 'Settings'] as const;

export default function FormBuilderScreen() {
  const { s, main, focus, focusIcon } = useSheetTheme();
  const padding = useContentStyle();
  const [forms, setForms] = useState<BuilderForm[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [group, setGroup] = useState<typeof groups[number]>('My forms');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const pending = useRef<AbortController | null>(null);
  const [failure, setFailure] = useState('');
  const [opening, setOpening] = useState<number | null>(null);
  const action = useAction();

  const refresh = useCallback(() => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const { signal } = controller;
    setLoading(true);
    setFailure('');
    listForms(signal)
      .then(result => { if (!signal.aborted) setForms(result.forms); })
      .catch(error => { if (!signal.aborted) { setForms([]); setFailure(errorText(error)); } })
      .finally(() => { if (!signal.aborted) setLoading(false); });
  }, []);

  useFocusEffect(useCallback(() => {
    if (workspace) return;
    refresh();
    return () => pending.current?.abort();
  }, [workspace, refresh]));

  function open(id: number, mode: Workspace['mode']) {
    void action.run(async () => {
      setOpening(id);
      try {
        const { form } = await getForm(id);
        setWorkspace({ form, mode });
      } finally { setOpening(null); }
    });
  }
  if (workspace) return <FormWorkspace initial={workspace} wizard={workspace.form?.draft.savedFromWizard ?? group === 'Wizard forms'} close={saved => {
    if (saved) setGroup(saved.draft.savedFromWizard ? 'Wizard forms' : 'My forms');
    setWorkspace(null);
  }} />;

  const search = query.trim().toLowerCase();
  const visible = forms.filter(({ draft, id }) => !!draft.savedFromWizard === (group === 'Wizard forms') &&
    [formTitle(draft), draft.description, `#${id}`].some(value => value.toLowerCase().includes(search)));
  const signIn = /sign in/i.test(failure || action.error);
  return <View style={s.screen}>
    <SheetHeader title="Form Builder" />
    <Tabs items={groups} current={group} onChange={value => { setGroup(value); setQuery(''); }} />
    <FlatList data={visible} keyExtractor={item => String(item.id)} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[s.content, padding]}
      refreshControl={<RefreshControl refreshing={loading && forms.length > 0} onRefresh={refresh} tintColor={main} colors={[main]} />}
      ListHeaderComponent={<View style={ui.section}>
        <View style={[s.row, ui.search]}>
          <SheetIcon name="search" color="#627783" size={21} />
          <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Search forms" placeholder="Search forms"
            placeholderTextColor="#627783" style={[s.grow, s.text, { minHeight: 48 }]} />
          {!!query && <Pressable accessibilityRole="button" accessibilityLabel="Clear search" style={s.iconButton} onPress={() => setQuery('')}>
            <SheetIcon name="close" size={18} />
          </Pressable>}
        </View>
        {failure || action.error ? <View style={ui.section}>
          <Text style={s.error} accessibilityRole="alert">{failure || action.error}</Text>
          <SheetButton secondary title={signIn ? 'Sign in' : 'Try again'} onPress={() => {
            action.setError('');
            if (signIn) router.push('/sign-in');
            else refresh();
          }} />
        </View> : <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Text style={[s.title, s.grow]}>{loading && !forms.length ? 'Forms' : `${visible.length} form${visible.length === 1 ? '' : 's'}`}</Text>
          <SheetButton title="+ Create form" disabled={action.busy || loading} onPress={() => setWorkspace({ mode: 'edit' })} />
        </View>}
      </View>}
      ListEmptyComponent={loading ? <ActivityIndicator color={main} /> : failure || action.error ? undefined :
        <View style={[s.card, s.empty]}>
          <View style={[ui.tile, focus && { backgroundColor: focus }]}><Icon name="form" size={26} color={focusIcon} /></View>
          <Text style={s.title}>{search ? 'No matches' : 'No forms yet'}</Text>
          <Text style={[s.muted, ui.center]}>{search ? 'Try another title or form number.' : 'Create your first form to start collecting responses in a linked sheet.'}</Text>
        </View>}
      renderItem={({ item }) => {
        const { id, draft, createdAt } = item;
        const title = formTitle(draft);
        return <View style={[s.card, { paddingBottom: 6 }]}>
          <View style={s.row}>
            <View style={[ui.tile, focus && { backgroundColor: focus }]}><Icon name="form" color={focusIcon} size={24} /></View>
            <View style={[s.grow, { gap: 4 }]}>
              <Text numberOfLines={2} style={[s.text, { fontWeight: '700', fontSize: 17 }]}>{title}</Text>
              <Text style={s.muted}>#{id} · {draft.fields.length} field{draft.fields.length === 1 ? '' : 's'}</Text>
            </View>
            <View style={[s.badge, { backgroundColor: draft.active ? '#e1f6ef' : '#edf1f4' }]}>
              <Text style={[s.muted, { color: draft.active ? '#14684e' : '#536875' }]}>{draft.active ? 'Active' : 'Inactive'}</Text>
            </View>
          </View>
          {!!draft.description.trim() && <Text style={s.text} numberOfLines={2}>{draft.description}</Text>}
          <Text style={s.muted}>Created {new Date(createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
          <View style={[s.row, ui.divider]}>
            {opening === id ? <ActivityIndicator color={main} style={{ flex: 1, minHeight: 44 }} /> :
              (['view', 'edit'] as const).map(mode =>
                <Pressable key={mode} accessibilityRole="button" accessibilityLabel={`${mode} ${title}`} disabled={action.busy}
                  style={ui.action} onPress={() => open(id, mode)}>
                  <Icon name={mode} size={19} /><Text style={ui.label}>{mode === 'view' ? 'View' : 'Edit'}</Text>
                </Pressable>)}
          </View>
        </View>;
      }} />
  </View>;
}

function FormWorkspace({ initial, wizard, close }: {
  initial: Workspace; wizard: boolean; close: (saved?: BuilderForm) => void;
}) {
  const { s, main, onMain } = useSheetTheme();
  const padding = useContentStyle();
  const insets = useSafeAreaInsets();
  const [saved, setSaved] = useState(initial.form);
  const [draft, setDraft] = useState<Draft>(initial.form?.draft ?? { title: '', description: '', active: true, fields: [] });
  const [mode, setMode] = useState<'edit' | 'view' | 'preview'>(initial.mode);
  const [tab, setTab] = useState<typeof tabs[number]>(wizard ? 'Wizard' : 'Form');
  const [wizardMode, setWizardMode] = useState(wizard);
  const [dirty, setDirty] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [responding, setResponding] = useState(false);
  const action = useAction();

  function back() {
    if (action.busy || responding) return;
    if (mode === 'preview' || (mode === 'view' && initial.mode === 'edit')) setMode('edit');
    else if (dirty) setDiscard(true);
    else close(saved);
  }
  usePreventRemove(true, back);

  function update(changes: Partial<Draft>) {
    setDraft(current => ({ ...current, ...changes }));
    setDirty(true);
    action.setNotice('');
    action.setError('');
  }
  function save() {
    void action.run(async () => {
      const { form } = await saveForm(saved?.id, wizardMode ? { ...draft, savedFromWizard: true } : draft);
      setSaved(form);
      setDraft(form.draft);
      setDirty(false);
      action.setNotice('Form saved.');
    });
  }
  function toggle(active: boolean) {
    if (!saved) { update({ active }); return; }
    void action.run(async () => {
      await setActive(saved.id, active);
      setDraft(current => ({ ...current, active }));
      setSaved({ ...saved, draft: { ...saved.draft, active } });
      action.setNotice(active ? 'Form activated.' : 'Form deactivated.');
    });
  }
  function preview() {
    if (!saved || dirty) { setMode('preview'); return; }
    // The active switch also changes the revision required for submissions.
    void action.run(async () => {
      const { form } = await getForm(saved.id);
      setSaved(form);
      setDraft(form.draft);
      setMode('view');
    });
  }
  const isPreview = mode === 'preview';
  return <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <SheetHeader title={mode === 'edit' ? 'Form Builder' : isPreview ? 'Preview' : 'View form'} onBack={back}
      right={mode === 'edit' && <Pressable accessibilityRole="button" accessibilityLabel="Share form" disabled={!draft.active || action.busy}
        style={[s.iconButton, !draft.active && { opacity: 0.4 }]} onPress={() => setSharing(true)}>
        <Icon name="share" color={onMain} size={24} />
      </Pressable>} />
    {mode !== 'edit' ? <Response draft={draft} form={isPreview ? undefined : saved} setBusy={setResponding}
      edit={() => setMode('edit')} reviewed={form => { setSaved(form); setDraft(form.draft); }} /> :
      <>
        <Tabs items={tabs} current={tab} onChange={value => {
          if (action.busy) return;
          setTab(value);
          if (value !== 'Settings') setWizardMode(value === 'Wizard');
        }} />
        <ScrollView key={tab} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, padding, { paddingBottom: 18 }]}
          pointerEvents={action.busy ? 'none' : 'auto'}>
          <View style={s.card}>
            {wizardMode && !draft.savedFromWizard && <Text style={s.muted}>Saving will move this form to Wizard forms.</Text>}
            <Toggle label="Active" value={draft.active} disabled={action.busy} onChange={toggle} />
            {saved?.sheetId != null && <Pressable accessibilityRole="button" style={[s.row, ui.divider, { minHeight: 48 }]}
              onPress={() => router.push({ pathname: '/sheet-editor', params: { id: saved.sheetId! } })}>
              <SheetIcon name="table_chart" size={22} />
              <View style={s.grow}>
                <Text style={s.muted}>Linked sheet #{saved.sheetId}</Text>
                {!!saved.sheetName && <Text style={ui.label}>{saved.sheetName}</Text>}
              </View>
              <SheetIcon name="chevron_right" />
            </Pressable>}
          </View>
          {tab === 'Settings' ? <Settings draft={draft} update={update} /> :
            <Canvas draft={draft} update={update} wizard={tab === 'Wizard'} />}
        </ScrollView>
        <View style={[ui.divider, { padding: 14, paddingBottom: insets.bottom + 12, marginTop: 0, gap: 9, backgroundColor: '#fff' }]}>
          <Notice {...action} />
          <View style={s.row}>
            <View style={s.grow}><SheetButton title={saved && !dirty ? 'Open form' : 'Preview'} secondary disabled={action.busy} onPress={preview} /></View>
            <View style={s.grow}>{action.busy ? <ActivityIndicator color={main} /> : <SheetButton title="Save" onPress={save} />}</View>
          </View>
        </View>
      </>}
    {sharing && <SharePanel draft={draft} close={() => setSharing(false)} />}
    {discard && <Panel title="Discard unsaved changes?" close={() => setDiscard(false)}>
      <SheetButton title="Keep editing" onPress={() => setDiscard(false)} />
      <SheetButton title="Discard changes" secondary onPress={() => close(saved)} />
    </Panel>}
  </KeyboardAvoidingView>;
}
