import { BottomTabs } from '@/components/bottom-tabs';
import { useCurrentUser } from '@/hooks/use-current-user';
import { type AppColors, useAppColors, useAppStyles } from '@/hooks/use-app-colors';
import { StatusBar } from 'expo-status-bar';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError, apiRequest } from '../../services/api';
import { getAuthToken, removeAuthToken } from '../../services/authStorage';

const groups = [
  [{ key: 'name', label: 'Full Name', max: 255 }, { key: 'email', label: 'Email', max: 255 }, { key: 'phone', label: 'Phone Number (including country code)', max: 30 }, { key: 'date_of_birth', label: 'Date of Birth (YYYY-MM-DD)', max: 10 }],
  [{ key: 'business_name', label: 'Business Name', max: 255 }, { key: 'gstin', label: 'GSTIN', max: 15 }, { key: 'address', label: 'Address', max: 2000 }, { key: 'city', label: 'City', max: 100 }, { key: 'state', label: 'State', max: 100 }, { key: 'country', label: 'Country', max: 100 }, { key: 'pincode', label: 'Pincode', max: 20 }],
  [{ key: 'username', label: 'Username', max: 50 }, { key: 'password', label: 'Password', max: 128 }],
];
const fields = groups.flat();
const emptyValues = Object.fromEntries(fields.map(field => [field.key, '']));
const steps = ['Personal Details', 'Business & Address', 'Account'];
const passwordHelp = 'Use at least 12 characters with uppercase and lowercase letters, a number, and a symbol.';
export default function CustomerFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const editing = !!id;
  const theme = useAppColors();
  const styles = useAppStyles(createStyles);
  const insets = useSafeAreaInsets();
  const { user } = useCurrentUser();
  const [values, setValues] = useState<Record<string, string>>(emptyValues);
  const [userCode, setUserCode] = useState('');
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(editing);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const savingRef = useRef(false);
  const usernameEdited = useRef(editing);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    setLoading(true); setLoadError('');
    void (async () => {
      try {
        const token = await getAuthToken();
        if (!token) throw new Error('Please sign in again.');
        const { user } = await apiRequest<{ user: Record<string, string | null> }>(`/users/${encodeURIComponent(id)}`, { token, signal: controller.signal });
        if (!controller.signal.aborted) {
          setValues(Object.fromEntries(fields.map(({ key }) => [key, key === 'password' ? '' : user[key] ?? ''])));
          setUserCode(user.user_code || '');
        }
      } catch (err) { if (!controller.signal.aborted) setLoadError(err instanceof Error ? err.message : 'Unable to load user.'); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [id, attempt]);
  function changeStep(next: number) { setStep(next); scroll.current?.scrollTo({ y: 0, animated: false }); }
  function update(key: string, value: string) {
    if (key === 'username') usernameEdited.current = !!value;
    setValues(current => ({ ...current, [key]: key === 'gstin' ? value.toUpperCase() : value, ...(key === 'email' && !usernameEdited.current ? { username: value.trim().split('@')[0].toLowerCase() } : {}) }));
    setErrors(current => ({ ...current, [key]: '' }));
  }
  function validate() {
    const next: Record<string, string> = {};
    const check = (key: string) => step === 2 || groups[step].some(field => field.key === key);
    for (const key of ['name', 'email', ...(!editing ? ['username', 'password'] : [])]) if (check(key) && !values[key].trim()) next[key] = 'This field is required.';
    if (check('email') && values.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) next.email = 'Enter a valid email address.';
    if (check('phone') && values.phone && !/^\+?(?=(?:\D*\d){7,15}\D*$)[0-9 ()-]{7,30}$/.test(values.phone.trim())) next.phone = 'Enter a valid phone number with country code (7–15 digits).';
    if (check('date_of_birth') && values.date_of_birth) {
      const date = new Date(`${values.date_of_birth}T00:00:00`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date_of_birth) || Number.isNaN(date.getTime()) || `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` !== values.date_of_birth || date > new Date()) next.date_of_birth = 'Enter a valid birth date that is not in the future.';
    }
    if (check('gstin') && values.gstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(values.gstin.trim())) next.gstin = 'Enter a valid 15-character GSTIN.';
    if (check('pincode') && values.pincode && !/^[a-zA-Z0-9 -]+$/.test(values.pincode.trim())) next.pincode = 'Enter a valid postal code.';
    if (check('username') && values.username && !/^[a-zA-Z0-9_.-]{3,50}$/.test(values.username.trim())) next.username = 'Use 3–50 letters, numbers, periods, underscores or hyphens.';
    if (check('password') && values.password && !(values.password.length >= 12 && /[a-z]/.test(values.password) && /[A-Z]/.test(values.password) && /[0-9]/.test(values.password) && /[^\p{L}\p{N}\s]/u.test(values.password))) next.password = passwordHelp;
    return next;
  }
  async function submit() {
    if (savingRef.current) return;
    const next = validate(); setErrors(next); setError('');
    if (Object.keys(next).length) { changeStep(groups.findIndex(group => group.some(field => field.key === Object.keys(next)[0]))); return; }
    if (step < 2) { changeStep(step + 1); return; }
    savingRef.current = true; setSaving(true);
    try {
      const token = await getAuthToken();
      if (!token) throw new Error('Please sign in again.');
      const body = Object.fromEntries(Object.entries(values).filter(([key, value]) => !(editing && key === 'password' && !value)).map(([key, value]) => [key, key === 'password' ? value : key === 'email' || key === 'username' ? value.trim().toLowerCase() : value.trim()]));
      const result = await apiRequest<{ requires_reauthentication?: boolean }>(editing ? `/users/${encodeURIComponent(id!)}` : '/users', { token, method: editing ? 'PUT' : 'POST', body: JSON.stringify(body) });
      if (result.requires_reauthentication) { await removeAuthToken(); router.replace('/sign-in'); return; }
      Alert.alert(editing ? 'User updated' : 'User created', 'Your changes have been saved.');
      router.replace('/customers');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save user.');
      if (err instanceof ApiError && err.errors) {
        const fieldErrors = Object.fromEntries(Object.entries(err.errors).map(([key, messages]) => [key, messages[0]]));
        setErrors(fieldErrors);
        const index = groups.findIndex(group => group.some(field => fieldErrors[field.key]));
        if (index >= 0) changeStep(index);
      }
    } finally { savingRef.current = false; setSaving(false); }
  }
  return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 12 }]}><Pressable accessibilityRole="button" accessibilityLabel="Cancel" disabled={saving} onPress={() => router.back()} style={styles.back}><Text style={styles.headerText}>‹</Text></Pressable><Text style={styles.title}>{editing ? 'Edit User' : 'Add User'}</Text></View>
    {loading ? <ActivityIndicator color={theme.accent ?? '#00aaa9'} style={styles.loading} /> : loadError ? <View style={styles.content}><Text accessibilityRole="alert" style={styles.error}>{loadError}</Text><Pressable accessibilityRole="button" onPress={() => setAttempt(value => value + 1)} style={styles.button}><Text style={styles.buttonText}>Try again</Text></Pressable></View> : <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: (user ? 0 : insets.bottom) + 30 }]}>
      {!!userCode && <Text style={styles.hint}>User ID: {userCode}</Text>}
      <View style={styles.steps}>{steps.map((label, index) => <View key={label} style={styles.step}><Text style={[styles.number, index === step && styles.selected]}>{index + 1}</Text><Text style={styles.stepText}>{label}</Text></View>)}</View>
      <Text accessibilityRole="header" style={styles.heading}>{steps[step]}</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
      {groups[step].map(({ key, label, max }) => <View key={key} style={styles.field}><Text style={styles.label}>{label}{['name', 'email', ...(!editing ? ['username', 'password'] : [])].includes(key) ? ' *' : ''}</Text><TextInput accessibilityLabel={label} editable={!saving} value={values[key]} onChangeText={value => update(key, value)} maxLength={max} autoCapitalize={['email', 'username', 'password'].includes(key) ? 'none' : key === 'gstin' ? 'characters' : 'sentences'} autoCorrect={false} keyboardType={key === 'email' ? 'email-address' : key === 'phone' ? 'phone-pad' : 'default'} secureTextEntry={key === 'password' && !showPassword} multiline={key === 'address'} style={[styles.input, !!errors[key] && styles.invalid, key === 'address' && styles.address]} />{!!errors[key] && <Text accessibilityRole="alert" style={styles.error}>{errors[key]}</Text>}{key === 'password' && <><Text style={styles.hint}>{editing ? 'Leave blank to keep the current password. ' : ''}{passwordHelp}</Text><Pressable accessibilityRole="button" onPress={() => setShowPassword(value => !value)} style={styles.passwordToggle}><Text style={styles.link}>{showPassword ? 'Hide password' : 'Show password'}</Text></Pressable></>}</View>)}
      <View style={styles.actions}>{step > 0 && <Pressable accessibilityRole="button" disabled={saving} onPress={() => changeStep(step - 1)} style={styles.secondary}><Text style={styles.link}>Back</Text></Pressable>}<Pressable accessibilityRole="button" disabled={saving} onPress={submit} style={[styles.button, saving && { opacity: 0.6 }]}>{saving ? <ActivityIndicator color={theme.onMain} /> : <Text style={styles.buttonText}>{step < 2 ? 'Next' : editing ? 'Update User' : 'Save User'}</Text>}</Pressable></View>
    </ScrollView>}
    {user && <BottomTabs role={user.role} active="Customers" nested disabled={saving} />}
  </KeyboardAvoidingView>;
}
function createStyles(theme: AppColors) {
  const main = theme.accent ?? '#00aaa9';
  const { onMain } = theme;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: '#fff' },
    header: { backgroundColor: main, flexDirection: 'row', alignItems: 'center', paddingBottom: 16, paddingHorizontal: 12, gap: 10 },
    back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    headerText: { color: onMain, fontSize: 38 },
    title: { color: onMain, fontSize: 24, fontWeight: '600' },
    loading: { marginTop: 60 },
    content: { padding: 22, gap: 18 },
    steps: { flexDirection: 'row', marginVertical: 10 },
    step: { flex: 1, alignItems: 'center', gap: 8 },
    number: { backgroundColor: theme.focus ?? '#edf3f5', color: theme.focusIcon ?? '#526775', width: 34, height: 34, textAlign: 'center', lineHeight: 34, borderRadius: 17, overflow: 'hidden' },
    selected: { backgroundColor: main, color: onMain },
    stepText: { color: '#526775', fontSize: 11, textAlign: 'center' },
    heading: { fontSize: 22, color: '#172b36', fontWeight: '600' },
    field: { gap: 8 },
    label: { color: '#344a59', fontSize: 14, fontWeight: '500' },
    input: { borderWidth: 1, borderColor: '#dbe6ea', borderRadius: 13, padding: 14, fontSize: 16, color: '#172b36', minHeight: 50, backgroundColor: '#fbfdfe' },
    invalid: { borderColor: '#bc3737' },
    address: { minHeight: 100, textAlignVertical: 'top' },
    error: { color: '#bc3737', fontSize: 13, lineHeight: 20 },
    hint: { color: '#71818c', fontSize: 13, lineHeight: 20 },
    passwordToggle: { minHeight: 44, justifyContent: 'center' },
    link: { color: theme.buttonText ?? theme.link ?? '#009a9d', fontWeight: '600' },
    actions: { flexDirection: 'row', gap: 12, marginTop: 12 },
    button: { flexGrow: 1, minHeight: 50, borderRadius: 13, backgroundColor: main, alignItems: 'center', justifyContent: 'center', padding: 14 },
    buttonText: { color: theme.buttonText ?? onMain, fontSize: 16, fontWeight: '600' },
    secondary: { minWidth: 80, alignItems: 'center', justifyContent: 'center' },
  });
}
