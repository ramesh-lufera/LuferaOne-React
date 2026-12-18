import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Animated, BackHandler, PanResponder, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetIcon, useSheetTheme } from './ui';

export type RowToolAction = 'copy' | 'paste' | 'indent' | 'outdent' | 'lock' | 'cut' | 'delete' | 'pasteRow';
type Props = { rowTools?: { locked: boolean; busy: boolean; canPaste: boolean; canPasteRow: boolean; onAction: (action: RowToolAction) => void }; children: ReactNode; comments: number; attachments: number; onConversations: () => void; onEditRow: () => void; onAttachments: () => void; column?: { locked: boolean; hidden: boolean; busy: boolean; onAction: (action: 'asc' | 'desc' | 'lock' | 'hide' | 'edit') => void } };
export function EditorBottomPanel({ children, comments, attachments, onConversations, onEditRow, onAttachments, column, rowTools }: Props) {
  const theme = useSheetTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const [expanded, setExpanded] = useState(!!column);
  const collapsedHeight = 110 + insets.bottom;
  const expandedHeight = Math.max(collapsedHeight + 90, Math.min(screenHeight * 0.46, screenHeight - insets.top - 170));
  const [height] = useState(() => new Animated.Value(collapsedHeight));
  useEffect(() => {
    const animation = Animated.timing(height, { toValue: expanded ? expandedHeight : collapsedHeight, duration: 220, useNativeDriver: false });
    animation.start();
    return () => animation.stop();
  }, [expanded, collapsedHeight, expandedHeight, height]);
  useEffect(() => {
    if (!expanded) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { setExpanded(false); return true; });
    return () => subscription.remove();
  }, [expanded]);
  const gesture = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, state) => Math.abs(state.dy) > 8 && Math.abs(state.dy) > Math.abs(state.dx),
    onPanResponderGrant: () => { height.stopAnimation(); },
    onPanResponderMove: (_, state) => { height.setValue(Math.max(collapsedHeight, Math.min(expandedHeight, (expanded ? expandedHeight : collapsedHeight) - state.dy))); },
    onPanResponderRelease: (_, state) => {
      const next = state.dy < -18 || state.vy < -0.3 ? true : state.dy > 18 || state.vy > 0.3 ? false : expanded;
      setExpanded(next);
      Animated.timing(height, { toValue: next ? expandedHeight : collapsedHeight, duration: 180, useNativeDriver: false }).start();
    },
    onPanResponderTerminate: () => { Animated.timing(height, { toValue: expanded ? expandedHeight : collapsedHeight, duration: 180, useNativeDriver: false }).start(); },
  }), [expanded, height, collapsedHeight, expandedHeight]);
  return <Animated.View style={[styles.panel, { height, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }]}>
    <View {...gesture.panHandlers}>
      <Pressable accessibilityRole="button" accessibilityLabel={expanded ? 'Collapse row tools' : 'Expand row tools'} accessibilityHint="Tap or swipe vertically to expand or collapse the panel" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={styles.handleArea}>
        {expanded ? <View style={styles.grabber} /> : <SheetIcon name="expand_less" size={36} color={theme.s.card.borderColor} />}
      </Pressable>
    </View>
    {expanded ? <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      {column ? <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Modify</Text>
        <View style={styles.pair}><PanelAction label="Sort A–Z" icon="arrow_upward" onPress={column.busy ? undefined : () => column.onAction('asc')} /><PanelAction label={column.locked ? 'Unlock column' : 'Lock column'} icon={column.locked ? 'lock_open' : 'lock'} onPress={column.busy ? undefined : () => column.onAction('lock')} /></View>
        <View style={styles.pair}><PanelAction label="Sort Z–A" icon="arrow_downward" onPress={column.busy ? undefined : () => column.onAction('desc')} /><PanelAction label={column.hidden ? 'Show column' : 'Hide column'} icon="visibility_off" onPress={column.busy ? undefined : () => column.onAction('hide')} /></View>
        <View style={styles.divider} />
        <PanelAction label="Edit columns" icon="view_column" onPress={column.busy ? undefined : () => column.onAction('edit')} />
      </View> : <><View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Collaborate</Text>
        <PanelAction label="Row conversations" icon="chat_bubble_outline" count={comments} plus onPress={onConversations} />
        <View style={styles.divider} />
        <PanelAction label="Row attachments" icon="attach_file" count={attachments} plus onPress={onAttachments} />
        <View style={styles.divider} />
        <View style={styles.pair}><PanelAction label="Edit row" icon="edit" onPress={onEditRow} /><PanelAction label="Request update" icon="published_with_changes" /></View>
        <View style={styles.pair}><PanelAction label="Send row" icon="mail" /><PanelAction label="Send row link" icon="ios_share" /></View>
      </View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Insert</Text>
        <View style={styles.pair}><PanelAction label="Camera" icon="photo_camera" /><PanelAction label="Hyperlink" icon="link" /></View>
        <View style={styles.pair}><PanelAction label="Image" icon="image" /><PanelAction label="Location" icon="location_on" /></View>
        <View style={styles.pair}><PanelAction label="Barcode" icon="barcode_scanner" /><View style={styles.spacer} /></View>
        <View style={styles.divider} />
        <View style={styles.pair}><PanelAction label="Row above" icon="vertical_align_top" /><PanelAction label="Row below" icon="vertical_align_bottom" /></View>
      </View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.heading}>Modify</Text>
        <View style={styles.pair}><PanelAction label="Copy cell" onPress={rowTools && !rowTools.busy ? () => rowTools.onAction('copy') : undefined} icon="content_copy" /><PanelAction label="Paste into cell" onPress={rowTools && !rowTools.busy && rowTools.canPaste ? () => rowTools.onAction('paste') : undefined} icon="content_paste" /></View>
        <View style={styles.divider} />
        <View style={styles.pair}><PanelAction label="Outdent row" onPress={rowTools && !rowTools.busy ? () => rowTools.onAction('outdent') : undefined} icon="format_indent_decrease" /><PanelAction label="Indent row" onPress={rowTools && !rowTools.busy ? () => rowTools.onAction('indent') : undefined} icon="format_indent_increase" /></View>
        <View style={styles.divider} />
        <View style={styles.pair}><PanelAction label={rowTools?.locked ? 'Unlock row' : 'Lock row'} onPress={rowTools && !rowTools.busy ? () => rowTools.onAction('lock') : undefined} icon="lock" /><PanelAction label="Cut row" onPress={rowTools && !rowTools.busy ? () => rowTools.onAction('cut') : undefined} icon="content_cut" /></View>
        <View style={styles.pair}><PanelAction label="Delete row" onPress={rowTools && !rowTools.busy ? () => rowTools.onAction('delete') : undefined} icon="delete" destructive /><PanelAction label="Paste row below" icon="content_paste" onPress={rowTools && !rowTools.busy && rowTools.canPasteRow ? () => rowTools.onAction('pasteRow') : undefined} /></View>
      </View>
    </>}</ScrollView> : children}
  </Animated.View>;
}
function PanelAction({ label, icon, count, plus, muted, destructive, onPress }: { label: string; icon: string; count?: number; plus?: boolean; muted?: boolean; destructive?: boolean; onPress?: () => void }) {
  const theme = useSheetTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const color = destructive ? theme.s.error.color : muted ? theme.s.muted.color : theme.s.text.color;
  return <Pressable disabled={!onPress} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}${count !== undefined ? `, ${count}` : ''}`} accessibilityState={{ disabled: !onPress }} style={[styles.action, muted && styles.muted]}>
    {icon === 'vertical_align_top' || icon === 'vertical_align_bottom' ? <View style={styles.rowIcon}><View style={[styles.rowOutline, { borderColor: color }]}><View style={[styles.rowLine, { backgroundColor: color }]} /></View><View style={[styles.rowPlus, icon === 'vertical_align_top' ? styles.plusAbove : styles.plusBelow]}><SheetIcon name="add" color={color} size={13} /></View></View> : <SheetIcon name={icon} color={color} size={26} />}
    <Text style={[styles.label, { color }]}>{label}</Text>
    {count !== undefined && <Text style={[styles.count, { color: theme.link || theme.main }]}>{count}</Text>}
    {plus && <View style={styles.add}><SheetIcon name="add" size={30} color={color} /></View>}
  </Pressable>;
}
function createStyles(theme: ReturnType<typeof useSheetTheme>) {
  const { s } = theme;
  return StyleSheet.create({
    panel: { backgroundColor: s.card.backgroundColor, borderTopLeftRadius: 20, borderTopRightRadius: 20, borderTopWidth: 1, borderColor: s.card.borderColor, overflow: 'hidden' },
    handleArea: { height: 43, alignItems: 'center', justifyContent: 'center' }, grabber: { width: 40, height: 5, borderRadius: 3, backgroundColor: s.card.borderColor },
    scroll: { flex: 1 }, scrollContent: { paddingBottom: 15 },
    section: { paddingHorizontal: 24, paddingBottom: 14, borderBottomWidth: 1, borderColor: s.card.borderColor },
    heading: { color: s.title.color, fontSize: 21, fontWeight: '500', paddingTop: 9, paddingBottom: 22 },
    action: { flex: 1, minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 12 },
    label: { fontSize: 16, flexShrink: 1, lineHeight: 23 }, count: { fontSize: 17, fontWeight: '600' }, add: { marginLeft: 'auto' },
    pair: { flexDirection: 'row', alignItems: 'stretch', gap: 20 }, spacer: { flex: 1 }, divider: { height: 1, backgroundColor: s.card.borderColor, marginVertical: 5 }, muted: { opacity: 0.6 },
    rowIcon: { width: 27, height: 31, alignItems: 'center', justifyContent: 'center' }, rowOutline: { width: 25, height: 14, borderWidth: 2 }, rowLine: { position: 'absolute', top: 4, left: 0, right: 0, height: 2 }, rowPlus: { position: 'absolute' }, plusAbove: { top: -3 }, plusBelow: { bottom: -3 },
  });
}
