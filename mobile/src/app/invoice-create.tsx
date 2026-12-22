import { Image } from 'expo-image';
import { uuid } from 'expo-modules-core';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetHeader } from '@/components/sheets/ui';
import InvoicePreview from '@/components/invoice-preview';
import { type AppColors, useAppColors, useAppStyles } from '@/hooks/use-app-colors';
import { useCurrentUser } from '@/hooks/use-current-user';
import { ApiError } from '../../services/api';
import { billingMoney, billingRequest, invoiceHtml, type Currency, type Invoice } from '../../services/billing';
import { canCreateInvoice, createInvoice, invoiceLineCents, invoicePayload, validateInvoice, type InvoiceFields, type InvoiceLine } from '../../services/invoiceForm';

const newLine = (): InvoiceLine => ({ key: uuid.v4(), description: '', quantity: '1', unit: '', unit_price: '0.00' });
const initialFields = (): InvoiceFields => {
  const date = new Date();
  return { customer_name: '', customer_email: '', customer_phone: '', customer_address: '', notes: '', due_on: '',
    issued_on: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` };
};

export default function InvoiceCreateScreen() {
  const { user, error } = useCurrentUser();
  const styles = useAppStyles(createStyles);
  if (!user) return <View style={styles.screen}><SheetHeader title="Create Invoice" /><View style={styles.content}>{error ? <Text accessibilityRole="alert" style={styles.error}>Unable to verify your account. Return to billing and try again.</Text> : <ActivityIndicator />}</View></View>;
  if (!canCreateInvoice(user.role)) return <View style={styles.screen}><SheetHeader title="Create Invoice" /><View style={styles.content}><Text accessibilityRole="alert" style={styles.error}>Only Admin and Super Admin can create invoices.</Text><Pressable accessibilityRole="button" style={styles.button} onPress={() => router.replace('/billing')}><Text style={styles.buttonText}>Back to billing</Text></Pressable></View></View>;
  return <InvoiceForm key={user.email} />;
}

function InvoiceForm() {
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [fields, setFields] = useState(initialFields);
  const [items, setItems] = useState<InvoiceLine[]>(() => [newLine()]);
  const [requestId] = useState(() => uuid.v4());
  const [metadata, setMetadata] = useState<{ next_invoice_number: string | null; logo_url?: string | null; currency: Currency } | null>(null);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [saved, setSaved] = useState<Invoice | null>(null);
  const [preview, setPreview] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const saveRequest = useRef<AbortController | null>(null);
  useEffect(() => () => saveRequest.current?.abort(), []);
  useFocusEffect(useCallback(() => {
    void attempt;
    const controller = new AbortController();
    setLoadError(''); setMetadata(null); setLogoFailed(false);
    Promise.all([
      billingRequest<{ next_invoice_number: string | null; logo_url?: string | null }>('/invoices/next-number', controller.signal),
      billingRequest<{ currency: Currency }>('/currencies/active', controller.signal),
    ]).then(([number, active]) => {
      if (controller.signal.aborted) return;
      if (!active.currency?.symbol) throw new Error('No active billing currency is configured.');
      setMetadata({ ...number, currency: active.currency });
    }).catch(failure => { if (!controller.signal.aborted) setLoadError(failure instanceof Error ? failure.message : 'Unable to load invoice settings.'); });
    return () => controller.abort();
  }, [attempt]));
  async function save() {
    if (saveRequest.current || !metadata || saved) return;
    const validation = validateInvoice(fields, items);
    setErrors(validation); setError('');
    if (Object.keys(validation).length) { setError('Review the highlighted fields.'); return; }
    const controller = new AbortController(); saveRequest.current = controller; setSaving(true);
    try {
      const invoice = await createInvoice(invoicePayload(fields, items, requestId), controller.signal);
      if (!controller.signal.aborted) setSaved(invoice);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : 'Unable to save invoice. Please try again.');
        if (failure instanceof ApiError) setErrors(failure.errors || {});
      }
    } finally {
      if (!controller.signal.aborted) { saveRequest.current = null; setSaving(false); }
    }
  }
  function field(label: string, value: string, change: (value: string) => void, key: string, maxLength: number, keyboardType: KeyboardTypeOptions = 'default', multiline = false, placeholder?: string) {
    return <View style={styles.field}><Text style={styles.label}>{label}</Text><TextInput accessibilityLabel={label} editable={!saving} value={value} onChangeText={change} maxLength={maxLength} keyboardType={keyboardType} multiline={multiline} autoCapitalize={keyboardType === 'email-address' ? 'none' : 'sentences'} autoCorrect={keyboardType !== 'email-address'} placeholder={placeholder} placeholderTextColor="#697982" style={[styles.input, multiline && styles.multiline, errors[key] && styles.invalid]} />{errors[key]?.map(message => <Text key={message} accessibilityRole="alert" style={styles.error}>{message}</Text>)}</View>;
  }
  const button = (label: string, action: () => void, disabled = false, secondary = false) => <Pressable accessibilityRole="button" disabled={disabled} onPress={action} style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]}><Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text></Pressable>;
  const money = (cents: number) => metadata ? billingMoney(cents, metadata.currency) : '—';
  return <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <SheetHeader title={saved ? 'Invoice Created' : 'Create Invoice'} />
    {saved ? <View style={[styles.content, { flex: 1 }]}>
      <Text accessibilityRole="header" style={styles.heading}>Invoice {saved.invoice_number} created successfully.</Text>
      <Text style={styles.label}>Total {money(saved.total_cents)}</Text>
      {button(preview ? 'Hide invoice' : 'View invoice', () => setPreview(value => !value), !metadata)}
      {button('Invoice list', () => router.replace('/billing'), false, true)}
      {preview && metadata && <View style={{ flex: 1 }}><InvoicePreview html={invoiceHtml([saved], metadata.currency)} /></View>}
    </View> : <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingLeft: insets.left + 20, paddingRight: insets.right + 20, paddingBottom: insets.bottom + 20 }]}>
      {!metadata ? loadError ? <><Text accessibilityRole="alert" style={styles.error}>{loadError}</Text>{button('Try again', () => setAttempt(value => value + 1))}</> : <ActivityIndicator color={theme.main} /> : <>
        <View style={styles.card}><Text style={styles.label}>Invoice number</Text><Text style={styles.heading}>{metadata.next_invoice_number || 'Assigned on save'}</Text><Text style={styles.muted}>Preview. The invoice number is assigned when saved.</Text>{metadata.logo_url && !logoFailed && <Image source={metadata.logo_url} accessibilityLabel="Invoice logo" contentFit="contain" style={{ width: '100%', height: 80 }} onError={() => setLogoFailed(true)} />}</View>
        {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        {field('Customer name *', fields.customer_name, value => setFields(current => ({ ...current, customer_name: value })), 'customer_name', 255)}
        {field('Customer email', fields.customer_email, value => setFields(current => ({ ...current, customer_email: value })), 'customer_email', 255, 'email-address')}
        {field('Customer phone', fields.customer_phone, value => setFields(current => ({ ...current, customer_phone: value })), 'customer_phone', 30, 'phone-pad')}
        {field('Date issued *', fields.issued_on, value => setFields(current => ({ ...current, issued_on: value })), 'issued_on', 10, 'numbers-and-punctuation', false, 'YYYY-MM-DD')}
        {field('Date due', fields.due_on, value => setFields(current => ({ ...current, due_on: value })), 'due_on', 10, 'numbers-and-punctuation', false, 'YYYY-MM-DD')}
        {field('Customer address', fields.customer_address, value => setFields(current => ({ ...current, customer_address: value })), 'customer_address', 2000, 'default', true)}
        <Text accessibilityRole="header" style={styles.heading}>Items</Text>
        {errors.items?.map(message => <Text key={message} accessibilityRole="alert" style={styles.error}>{message}</Text>)}
        {items.map((item, index) => {
          const change = (key: keyof InvoiceLine, value: string) => setItems(current => current.map(line => line.key === item.key ? { ...line, [key]: value } : line));
          return <View key={item.key} style={styles.card}><Text style={styles.label}>Item {index + 1}</Text>
            {field(`Description ${index + 1} *`, item.description, value => change('description', value), `items.${index}.description`, 500, 'default', true)}
            {field(`Quantity ${index + 1} *`, item.quantity, value => change('quantity', value), `items.${index}.quantity`, 5, 'number-pad')}
            {field(`Units ${index + 1}`, item.unit, value => change('unit', value), `items.${index}.unit`, 30)}
            {field(`Unit price ${index + 1} *`, item.unit_price, value => change('unit_price', value), `items.${index}.unit_price`, 10, 'decimal-pad')}
            <Text style={styles.label}>Line total {money(invoiceLineCents(item))}</Text>
            {button(`Remove item ${index + 1}`, () => setItems(current => current.filter(line => line.key !== item.key)), saving || items.length === 1, true)}
          </View>;
        })}
        {button('Add item', () => setItems(current => [...current, newLine()]), saving || items.length >= 100, true)}
        <Text style={styles.heading}>Total {money(items.reduce((total, item) => total + invoiceLineCents(item), 0))}</Text>
        {field('Notes', fields.notes, value => setFields(current => ({ ...current, notes: value })), 'notes', 2000, 'default', true)}
        <Pressable accessibilityRole="button" disabled={saving || !metadata.next_invoice_number} onPress={() => void save()} style={[styles.button, (saving || !metadata.next_invoice_number) && styles.disabled]}><Text style={styles.buttonText}>{saving ? 'Saving…' : 'Save invoice'}</Text></Pressable>
        {!metadata.next_invoice_number && <Text accessibilityRole="alert" style={styles.error}>The invoice series is exhausted. Update Invoice Settings before creating an invoice.</Text>}
      </>}
    </ScrollView>}
  </KeyboardAvoidingView>;
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fafafd' }, content: { padding: 20, gap: 16 }, card: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#dce5e8', borderRadius: 16, padding: 16, gap: 12 },
  field: { gap: 6 }, label: { fontSize: 14, fontWeight: '600', color: '#263d49' }, heading: { fontSize: 21, fontWeight: '600', color: '#202c34' }, muted: { color: '#647681', fontSize: 13, lineHeight: 20 },
  input: { minHeight: 48, borderWidth: 1, borderColor: '#cddde1', borderRadius: 10, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 12, color: '#14222c', fontSize: 15 }, multiline: { minHeight: 80, textAlignVertical: 'top' }, invalid: { borderColor: '#b63b35' }, error: { color: '#b63b35', fontSize: 14, lineHeight: 21 },
  button: { minHeight: 48, alignItems: 'center', justifyContent: 'center', padding: 12, borderRadius: 10, backgroundColor: theme.main }, buttonText: { color: theme.buttonText ?? theme.onMain, fontSize: 15, fontWeight: '600' }, secondary: { backgroundColor: theme.focus ?? '#e4f4f4' }, secondaryText: { color: theme.buttonText ?? theme.focusIcon ?? '#007b80' }, disabled: { opacity: 0.45 },
});
