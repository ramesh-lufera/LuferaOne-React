import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { Platform } from 'react-native';

import { apiRequest } from '../../services/api';

type Palette = { color: string; focus: string; text: string };
const cacheKey = 'luferaone_theme_colors';

function valid(value: Palette | null) {
  return value === null || [value?.color, value?.focus, value?.text].every(hex =>
    typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex));
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(offset => {
    const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readable(foreground: string, background: string) {
  const a = luminance(foreground) + 0.05;
  const b = luminance(background) + 0.05;
  if (Math.max(a, b) / Math.min(a, b) >= 4.5) return foreground;
  return b > 0.229 ? '#000000' : '#ffffff';
}

function colorsFor(saved: Palette | null) {
  const main = saved?.color ?? '#009fa5';
  const onMain = saved ? readable('#ffffff', main) : '#ffffff';
  const focus = saved?.focus;
  return {
    main, onMain, focus,
    buttonText: saved?.text,
    buttonLabel: saved ? { color: saved.text } : undefined,
    accent: saved?.color,
    focusIcon: saved && readable(main, saved.focus),
    link: saved && readable(main, '#ffffff'),
    status: onMain === '#ffffff' ? 'light' as const : 'dark' as const,
  };
}

export type AppColors = ReturnType<typeof colorsFor>;
const ColorsContext = createContext(colorsFor(null));
const ApplyContext = createContext<(value: Palette | null) => void>(() => {});

export function AppColorsProvider({ children }: PropsWithChildren) {
  const [saved, setSaved] = useState<Palette | null>(null);
  const revision = useRef(0);
  const apply = useCallback((value: Palette | null) => {
    if (!valid(value)) return;
    revision.current++;
    const palette = value && { color: value.color, focus: value.focus, text: value.text };
    setSaved(palette);
    const json = JSON.stringify(palette);
    if (Platform.OS === 'web') {
      try { localStorage.setItem(cacheKey, json); } catch { /* Storage may be disabled. */ }
    } else {
      SecureStore.setItemAsync(cacheKey, json).catch(() => {});
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const current = revision.current;
    const canApply = () => !controller.signal.aborted && current === revision.current;
    async function restore() {
      const raw = Platform.OS === 'web' ? localStorage.getItem(cacheKey) : await SecureStore.getItemAsync(cacheKey);
      if (!raw || !canApply()) return;
      const cached = JSON.parse(raw);
      if (valid(cached)) setSaved(cached);
    }
    // A late startup response must never replace a newer user selection.
    restore().catch(() => {});
    apiRequest<{ settings: Palette | null }>('/theme-color-settings', { signal: controller.signal })
      .then(({ settings }) => { if (canApply()) apply(settings); })
      .catch(() => {}); // Keep cached colors when offline.
    return () => controller.abort();
  }, [apply]);

  const colors = useMemo(() => colorsFor(saved), [saved]);
  return (
    <ApplyContext.Provider value={apply}>
      <ColorsContext.Provider value={colors}>{children}</ColorsContext.Provider>
    </ApplyContext.Provider>
  );
}

export const useAppColors = () => useContext(ColorsContext);
export const useApplyColors = () => useContext(ApplyContext);

export function useAppStyles<T>(create: (colors: AppColors) => T) {
  const colors = useAppColors();
  return useMemo(() => create(colors), [create, colors]);
}
