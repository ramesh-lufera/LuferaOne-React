import { type AppColors, useAppStyles } from '@/hooks/use-app-colors';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError, apiRequest } from '../../services/api';
import { getAuthToken, removeAuthToken, saveAuthToken } from '../../services/authStorage';
import { prepareBrowserGoogle } from '../../services/browserGoogle';
import { handleExpoGoogleSignIn, signInWithProvider, type SocialProvider } from '../../services/socialSignIn';

const icons = {
  email: require('@/assets/images/sign-in/email.svg'),
  lock: require('@/assets/images/sign-in/lock.svg'),
  eye: require('@/assets/images/sign-in/eye.svg'),
  eyeOff: require('@/assets/images/sign-in/eye-off.svg'),
  google: require('@/assets/images/sign-in/google.svg'),
  facebook: require('@/assets/images/sign-in/facebook.svg'),
  waves: require('@/assets/images/sign-in/waves.svg'),
};

const secondary = '#4b5b73';

export default function SignInScreen() {
  const styles = useAppStyles(createStyles);
  const router = useRouter();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const destination = returnTo === 'marketplace' ? '/marketplace' as const : '/dashboard' as const;
  const { bottom } = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState('');
  const [restoring, setRestoring] = useState(true);
  const [busy, setBusy] = useState(false);
  const { expoGoogle, expoRemember } = useLocalSearchParams<{ expoGoogle?: string; expoRemember?: string }>();
  const [logo, setLogo] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const passwordInput = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (Platform.OS === 'web') void prepareBrowserGoogle().catch(() => {});
    const controller = new AbortController();
    const { signal } = controller;
    const timeout = setTimeout(() => {
      controller.abort();
      setRestoring(false);
    }, 15000);
    apiRequest<{ images?: { logo_url?: string } }>('/auth/branding', { signal })
      .then((branding) => { if (!signal.aborted) setLogo(branding?.images?.logo_url || null); })
      .catch(() => {});

    async function restore() {
      try {
        const token = await getAuthToken();
        if (!token || signal.aborted) return;
        const result = await apiRequest<{ user?: { id: number } }>('/user', { token, signal });
        if (!signal.aborted && result?.user?.id) router.replace('destination');
      } catch (error) {
        if (!signal.aborted && error instanceof ApiError && error.status === 401) {
          await removeAuthToken().catch(() => {});
        }
      } finally {
        if (!signal.aborted) setRestoring(false);
      }
    }

    void restore();
    return () => {
      clearTimeout(timeout);
      controller.abort();
      requestRef.current?.abort();
    };
  }, [router, destination]);

  async function authenticate(request: (signal: AbortSignal) => Promise<{ token: string; apiUrl?: string } | null>, provider?: SocialProvider) {
    if (restoring || requestRef.current) return;
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setMessage('');
    let timedOut = false;
    const timeout = provider ? undefined : setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 15000);
    try {
      const result = await request(controller.signal);
      clearTimeout(timeout);
      if (!result || controller.signal.aborted) return;
      if (typeof result.token !== 'string' || !result.token.trim()) {
        throw new Error('Unable to sign in. Please try again.');
      }
      await saveAuthToken(result.token, false, provider && result.apiUrl);
      if (!controller.signal.aborted) router.replace('destination');
    } catch (error) {
      if (timedOut) {
        setMessage('Sign-in timed out. Check your connection and try again.');
      } else if (controller.signal.aborted) {
        return;
      } else if (error instanceof ApiError && !provider && error.status === 401) {
        setMessage('Invalid email or password.');
      } else if (error instanceof ApiError && error.status === 429) {
        setMessage('Too many attempts. Please try again in a minute.');
      } else if (error instanceof TypeError) {
        setMessage('Unable to connect to the server. Please try again.');
      } else {
        setMessage(error instanceof Error ? error.message : 'Unable to sign in. Please try again.');
      }
    } finally {
      clearTimeout(timeout);
      requestRef.current = null;
      if (!controller.signal.aborted || timedOut) setBusy(false);
    }
  }

  useEffect(() => {
    if (__DEV__ && expoGoogle) {
      void handleExpoGoogleSignIn(expoGoogle, undefined, expoRemember === '1').catch(() => {
        setMessage('Unable to return to Expo Go. Please start Google sign-in again.');
      });
    }
  }, [expoGoogle, expoRemember]);

  function submit() {
    if (restoring || requestRef.current) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setMessage('Enter a valid email address.');
    } else if (!password) {
      setMessage('Enter your password.');
      passwordInput.current?.focus();
    } else {
      void authenticate(async (signal) => {
        const result = await apiRequest<{ token: string; user?: { id: number } } | null>('/login', {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password, remember: false }),
          signal,
        });
        if (!result?.user?.id) throw new Error('Unable to sign in. Please try again.');
        return result;
      });
    }
  }

  const disabled = busy || restoring;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView style={styles.keyboard} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={[styles.form, { paddingBottom: 68 + bottom }]}>
            {logo && (
              <View style={styles.brand}>
                <Image
                  accessibilityLabel="Company logo"
                  source={logo}
                  contentFit="contain"
                  contentPosition="center"
                  style={styles.companyLogo}
                  onError={() => setLogo(null)}
                />
              </View>
            )}

            <Text accessibilityRole="header" style={styles.title}>Welcome Back!</Text>
            <Text style={styles.intro}>Sign in to continue</Text>

            {message ? <Text accessibilityRole="alert" style={styles.message}>{message}</Text> : null}

            <View style={[styles.field, styles.emailField]}>
              <Image source={icons.email} style={styles.fieldIcon} />
              <TextInput
                accessibilityLabel="Email"
                autoCapitalize="none"
                autoComplete="username"
                autoCorrect={false}
                keyboardType="email-address"
                returnKeyType="next"
                placeholder="Email Address"
                placeholderTextColor={secondary}
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                onSubmitEditing={() => passwordInput.current?.focus()}
              />
            </View>

            <View style={[styles.field, styles.passwordField]}>
              <Image source={icons.lock} style={styles.fieldIcon} />
              <TextInput
                ref={passwordInput}
                accessibilityLabel="Password"
                autoCapitalize="none"
                autoComplete="current-password"
                autoCorrect={false}
                secureTextEntry={!showPassword}
                returnKeyType="go"
                placeholder="Password"
                placeholderTextColor={secondary}
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                onSubmitEditing={submit}
              />
              <Pressable
                accessibilityRole="togglebutton"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                accessibilityState={{ checked: showPassword }}
                onPress={() => setShowPassword(!showPassword)}
                style={styles.visibility}>
                <Image source={showPassword ? icons.eye : icons.eyeOff} style={styles.icon} />
              </Pressable>
            </View>

            <Pressable accessibilityRole="button" disabled={disabled} onPress={submit} style={styles.submit}>
              <Text style={styles.submitText}>{restoring ? 'Checking sign-in...' : busy ? 'Signing in...' : 'Sign In'}</Text>
            </Pressable>

            <View style={styles.divider}>
              <View style={styles.line} />
              <Text style={styles.body}>or</Text>
              <View style={styles.line} />
            </View>

            <View style={styles.providers}>
              {(['Google', 'Facebook'] as const).map((provider) => (
                <Pressable
                  key={provider}
                  accessibilityRole="button"
                  disabled={disabled}
                  onPress={() => void authenticate((signal) => signInWithProvider(provider, false, signal), provider)}
                  style={styles.provider}>
                  <Image source={provider === 'Google' ? icons.google : icons.facebook} style={styles.providerIcon} />
                  <Text style={styles.providerText}>Continue with {provider}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.footer}>
              Don’t have an account?{' '}
              <Text
                accessibilityRole="link"
                onPress={() => router.push('/sign-up')}
                style={styles.signUp}>
                Sign Up
              </Text>
            </Text>
          </View>
          <Image source={icons.waves} style={[styles.waves, { height: 56 + bottom }]} contentFit="fill" accessible={false} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppColors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#fcfdfd' },
  keyboard: { flex: 1 },
  scroll: { flexGrow: 1, alignItems: 'center' },
  form: {
    width: '100%', maxWidth: 440, paddingHorizontal: 22, paddingTop: 12,
  },
  brand: { alignItems: 'center', marginBottom: 32 },
  companyLogo: { width: 220, maxWidth: '100%', height: 95 },
  title: { color: '#0d1627', textAlign: 'center', fontSize: 27, fontWeight: '800', lineHeight: 33 },
  intro: { color: secondary, textAlign: 'center', fontSize: 16, lineHeight: 23, marginBottom: 24 },
  field: {
    minHeight: 52, flexDirection: 'row', alignItems: 'center',
    borderColor: '#dce5e7', borderWidth: 1, borderRadius: 16,
  },
  emailField: { marginBottom: 12 },
  passwordField: { marginBottom: 14 },
  fieldIcon: { width: 19, height: 19, marginHorizontal: 14 },
  icon: { width: 19, height: 19 },
  input: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 0, paddingRight: 10, color: '#0d1627', fontSize: 15 },
  visibility: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  body: { color: secondary, fontSize: 13 },
  submit: { marginTop: 6, minHeight: 46, borderRadius: 16, backgroundColor: theme.accent ?? '#00a6ad', alignItems: 'center', justifyContent: 'center' },
  submitText: { color: theme.buttonText ?? theme.onMain, fontSize: 16, fontWeight: '700' },
  divider: { marginTop: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  line: { flex: 1, height: 1, backgroundColor: '#dce5e7' },
  providers: { marginTop: 10, gap: 8 },
  provider: {
    minHeight: 44, paddingHorizontal: 44, paddingVertical: 8, borderWidth: 1, borderColor: '#dce5e7',
    borderRadius: 16, alignItems: 'center', justifyContent: 'center', flexDirection: 'row',
  },
  providerIcon: { position: 'absolute', left: 20, width: 20, height: 20 },
  providerText: { color: '#0d1627', flexShrink: 1, fontSize: 14, fontWeight: '600', textAlign: 'center' },
  footer: { marginTop: 22, color: '#0d1627', textAlign: 'center', fontSize: 14, lineHeight: 21 },
  signUp: { color: theme.buttonText ?? '#176672', fontWeight: '700' },
  message: { color: '#b42318', fontSize: 14, marginBottom: 16 },
  waves: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});
