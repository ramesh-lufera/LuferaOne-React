import { useRef, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View, type TextInputProps } from 'react-native';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetIcon, useSheetTheme } from '@/components/sheets/ui';
import { errorText, type FieldType } from '../../../services/formBuilder';

const symbols = {
  form: ['list.clipboard', 'assignment'], edit: ['pencil', 'edit'], view: ['eye', 'visibility'],
  share: ['square.and.arrow.up', 'share'], up: ['arrow.up', 'arrow_upward'], down: ['arrow.down', 'arrow_downward'],
  trash: ['trash', 'delete_outline'], text: ['textformat', 'short_text'], textarea: ['text.alignleft', 'notes'],
  number: ['number', 'tag'], email: ['envelope', 'mail_outline'], tel: ['phone', 'phone'],
  select: ['chevron.down.circle', 'arrow_drop_down_circle'], radio: ['circle.inset.filled', 'radio_button_checked'],
  checkbox: ['checkmark.square', 'check_box'], file: ['paperclip', 'attach_file'], date: ['calendar', 'calendar_month'],
  'datetime-local': ['clock', 'schedule'], signature: ['signature', 'draw'],
} satisfies Record<FieldType | 'form' | 'edit' | 'view' | 'share' | 'up' | 'down' | 'trash', string[]>;

export function Icon({ name, size = 21, color }: { name: keyof typeof symbols; size?: number; color?: string | null }) {
  const theme = useSheetTheme();
  const [ios, material] = symbols[name];
  return <SymbolView name={{ ios, android: material, web: material } as SymbolViewProps['name']}
    size={size} tintColor={color ?? theme.link ?? '#007b78'} />;
}

export function useAction() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (failure) { setError(errorText(failure)); }
    finally { lock.current = false; setBusy(false); }
  }
  return { run, busy, error, setError, notice, setNotice };
}

export function Notice({ error, notice }: { error: string; notice: string }) {
  const { s } = useSheetTheme();
  if (!error && !notice) return null;
  return <Text accessibilityRole="alert" style={error ? s.error : ui.success}>{error || notice}</Text>;
}

export function Input({ label, ...props }: TextInputProps & { label?: string }) {
  const { s } = useSheetTheme();
  return <View style={{ gap: 7 }}>
    {label && <Text style={ui.label}>{label}</Text>}
    <TextInput accessibilityLabel={label} placeholderTextColor="#72848e" {...props}
      style={[s.input, props.multiline && ui.multiline, props.style]} />
  </View>;
}

export function Toggle({ label, value, onChange, disabled }: {
  label: string; value?: boolean; onChange: (value: boolean) => void; disabled?: boolean;
}) {
  const { s, main } = useSheetTheme();
  return <View style={[s.row, { minHeight: 42 }]}>
    <Text style={[s.grow, s.text]}>{label}</Text>
    <Switch accessibilityLabel={label} value={!!value} onValueChange={onChange} disabled={disabled}
      trackColor={{ true: main }} />
  </View>;
}

export function Choice({ label, checked, onPress, multiple = false }: {
  label: string; checked: boolean; onPress: () => void; multiple?: boolean;
}) {
  const { s, main, onMain } = useSheetTheme();
  return <Pressable accessibilityRole={multiple ? 'checkbox' : 'radio'} accessibilityState={{ checked }}
    onPress={onPress} style={[s.row, { minHeight: 44 }]}>
    <View style={[ui.check, multiple && { borderRadius: 5 }, checked && { backgroundColor: main, borderColor: main }]}>
      {checked && <Text style={{ color: onMain, fontWeight: '700', fontSize: 13 }}>{multiple ? '✓' : '●'}</Text>}
    </View>
    <Text style={[s.text, s.grow]}>{label}</Text>
  </Pressable>;
}

export function Tabs<T extends string>({ items, current, onChange }: {
  items: readonly T[]; current: T; onChange: (tab: T) => void;
}) {
  const { s } = useSheetTheme();
  return <View style={s.tabs}>{items.map(item =>
    <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: item === current }}
      onPress={() => onChange(item)} style={[s.tab, item === current && s.activeTab]}>
      <Text style={[s.tabText, item === current && s.activeText]}>{item}</Text>
    </Pressable>)}</View>;
}

export function Panel({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const { s } = useSheetTheme();
  const insets = useSafeAreaInsets();
  return <Modal transparent animationType="slide" onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={ui.overlay}>
      <View accessibilityViewIsModal style={[ui.panel, { paddingBottom: insets.bottom + 14, maxHeight: '91%' }]}>
        <View style={[s.row, { paddingHorizontal: 18, paddingVertical: 10 }]}>
          <Text accessibilityRole="header" style={[s.title, s.grow]}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" style={s.iconButton} onPress={close}>
            <SheetIcon name="close" color="#405966" />
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, { paddingTop: 0 }]}>{children}</ScrollView>
      </View>
    </KeyboardAvoidingView>
  </Modal>;
}

export function useContentStyle() {
  const insets = useSafeAreaInsets();
  return { paddingBottom: insets.bottom + 24, paddingLeft: insets.left + 18, paddingRight: insets.right + 18,
    width: '100%', maxWidth: 720, alignSelf: 'center' } as const;
}

export const ui = StyleSheet.create({
  label: { color: '#233e4b', fontSize: 14, fontWeight: '600' },
  multiline: { minHeight: 92, textAlignVertical: 'top' },
  check: { width: 21, height: 21, borderRadius: 11, borderColor: '#a3b5bd', borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: '#0a26345e' },
  panel: { backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, width: '100%', maxWidth: 680 },
  tile: { width: 44, height: 44, borderRadius: 13, justifyContent: 'center', alignItems: 'center', backgroundColor: '#e3f7f4' },
  action: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, flex: 1 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: '#cedde4', paddingTop: 5, marginTop: 5 },
  success: { color: '#12684e', backgroundColor: '#e2f7ef', padding: 12, borderRadius: 12 },
  wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  section: { gap: 14 },
  center: { textAlign: 'center', lineHeight: 20 },
  search: { backgroundColor: '#eaf0f5', borderRadius: 26, paddingHorizontal: 16 },
});
