import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExternalLink } from '@/components/external-link';

const artwork = require('../../assets/images/welcome.svg');
const designWidth = 275;
const designHeight = 608;

export default function Index() {
  const { width, height } = useWindowDimensions();
  const { top, right, bottom, left } = useSafeAreaInsets();
  const pageWidth = width - left - right;
  const pageHeight = height - top - bottom;
  const verticalScale = pageHeight / designHeight;
  const scale = Math.min(pageWidth / designWidth, verticalScale);

  return (
    <View style={[styles.screen, { paddingTop: top, paddingRight: right, paddingBottom: bottom, paddingLeft: left }]}>
      <StatusBar style="dark" />
      <View style={{ width: pageWidth, height: pageHeight }}>
        <Image source={artwork} style={StyleSheet.absoluteFill} contentFit="fill" accessible={false} />

        <Text accessibilityRole="header" maxFontSizeMultiplier={1.1} style={[styles.text, styles.brand, { top: 69 * verticalScale, fontSize: 36 * scale, lineHeight: 42 * scale }]}>
          Lufera<Text style={styles.brandAccent}>One</Text>
        </Text>
        <Text maxFontSizeMultiplier={1.1} style={[styles.text, styles.tagline, { top: 117 * verticalScale, fontSize: 17 * scale, lineHeight: 22 * scale }]}>
          {'Subscription Management\nMade Simple'}
        </Text>
        <Text maxFontSizeMultiplier={1.15} style={[styles.text, { top: 181 * verticalScale, fontSize: 13 * scale, lineHeight: 17 * scale }]}>
          {'Manage your products,\nsubscriptions and customers\n— all in one place.'}
        </Text>

        <View style={{ position: 'absolute', top: 492 * verticalScale, left: '8.4%', right: '8.4%', gap: 8 * scale }}>
          <Link href="/sign-up" asChild>
            <Pressable accessibilityRole="button" style={StyleSheet.flatten([styles.button, styles.primaryButton, { height: 36 * scale }])}>
              <Text maxFontSizeMultiplier={1.2} style={[styles.buttonLabel, styles.primaryLabel, { fontSize: 14 * scale }]}>Get Started</Text>
            </Pressable>
          </Link>
          <Link href="/sign-in" asChild>
            <Pressable accessibilityRole="button" style={StyleSheet.flatten([styles.button, styles.secondaryButton, { height: 34 * scale }])}>
              <Text maxFontSizeMultiplier={1.2} style={[styles.buttonLabel, { fontSize: 14 * scale }]}>Sign In</Text>
            </Pressable>
          </Link>
        </View>
        <Text maxFontSizeMultiplier={1.2} style={[styles.text, styles.credit, { top: 579 * verticalScale, fontSize: 10 * scale, lineHeight: 14 * scale }]}>
          Powered by <ExternalLink href="https://luferatech.com/">Lufera Infotech</ExternalLink>
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fcfdfd',
  },
  text: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
    color: '#173746',
    includeFontPadding: false,
  },
  brand: {
    color: '#075269',
    fontWeight: '800',
  },
  brandAccent: {
    color: '#079fa4',
  },
  tagline: {
    fontWeight: '700',
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    borderWidth: 1,
  },
  primaryButton: {
    backgroundColor: '#008f96',
    borderColor: '#a4eeee',
  },
  secondaryButton: {
    backgroundColor: '#cdf7f466',
    borderColor: '#46a8ad',
  },
  buttonLabel: {
    color: '#173746',
    fontWeight: '600',
  },
  primaryLabel: {
    color: '#fff',
  },
  credit: {
    fontWeight: '600',
  },
});
