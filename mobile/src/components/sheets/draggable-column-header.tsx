import { useMemo } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { SheetIcon, useSheetTheme } from './ui';

type Props = {
  name: string; index: number; width: number; originalWidth: number; selected: boolean; locked: boolean; disabled: boolean; moveDisabled: boolean;
  moving: boolean; offset: number; dropTarget: boolean;
  onSelect: () => void; onBegin: () => void; onResize: (width: number) => void; onResizeEnd: (width: number) => void;
  onMove: (offset: number) => void; onMoveEnd: (offset: number) => void; onCancel: () => void;
};
export function DraggableColumnHeader(props: Props) {
  const theme = useSheetTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const resize = useMemo(() => PanResponder.create({
      onStartShouldSetPanResponder: () => !props.disabled,
      onMoveShouldSetPanResponder: (_, gesture) => !props.disabled && Math.abs(gesture.dx) > 4,
      onPanResponderGrant: () => { props.onBegin(); },
      onPanResponderMove: (_, gesture) => props.onResize(clampWidth(props.originalWidth + gesture.dx)),
      onPanResponderRelease: (_, gesture) => props.onResizeEnd(clampWidth(props.originalWidth + gesture.dx)),
      onPanResponderTerminate: props.onCancel,
      onPanResponderTerminationRequest: () => false,
  }), [props]);
  const move = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !props.disabled && !props.moveDisabled,
    onMoveShouldSetPanResponder: (_, gesture) => !props.disabled && !props.moveDisabled && Math.abs(gesture.dx) > 4,
    onPanResponderGrant: props.onBegin,
    onPanResponderMove: (_, gesture) => props.onMove(gesture.dx),
    onPanResponderRelease: (_, gesture) => props.onMoveEnd(gesture.dx),
    onPanResponderTerminate: props.onCancel,
    onPanResponderTerminationRequest: () => false,
  }), [props]);
  const color = props.selected ? theme.onMain : theme.s.text.color;
  return <View style={[styles.header, { width: props.width }, props.selected && { backgroundColor: theme.main }, props.dropTarget && styles.dropTarget, props.moving && { zIndex: 10, elevation: 4, transform: [{ translateX: props.offset }] }]}>
    {props.index > 0 && <View {...move.panHandlers} accessibilityRole="adjustable" accessibilityLabel={`Drag ${props.name} to reorder column`} accessibilityHint="Drag horizontally to move this column. The primary column stays first." accessibilityState={{ disabled: props.disabled || props.moveDisabled }} style={[styles.moveHandle, props.moveDisabled && styles.disabled]}><SheetIcon name="drag_indicator" size={19} color={color} /></View>}
    <Pressable accessibilityRole="button" accessibilityLabel={`Modify column ${props.name}`} accessibilityState={{ selected: props.selected }} disabled={props.disabled} onPress={props.onSelect} style={styles.titleButton}><Text numberOfLines={2} style={[styles.title, { color }, props.index === 0 && styles.primary]}>{props.name}</Text>{props.locked && <SheetIcon name="lock" size={14} color={color} />}</Pressable>
    <View {...resize.panHandlers} accessibilityRole="adjustable" accessibilityLabel={`Resize ${props.name} column`} accessibilityHint="Drag left to narrow or right to widen the column" accessibilityValue={{ min: 120, max: 1200, now: props.width }} accessibilityState={{ disabled: props.disabled }} style={styles.resizeHandle}><Text style={[styles.resizeMark, { color }]}>Ⅱ</Text></View>
  </View>;
}
function clampWidth(width: number) { return Math.max(120, Math.min(1200, Math.round(width))); }
function createStyles(theme: ReturnType<typeof useSheetTheme>) {
  return StyleSheet.create({
    header: { minHeight: 54, flexDirection: 'row', alignItems: 'stretch', backgroundColor: theme.s.input.backgroundColor, borderRightWidth: 1, borderBottomWidth: 1, borderColor: theme.s.input.borderColor },
    moveHandle: { width: 28, minHeight: 54, alignItems: 'center', justifyContent: 'center' },
    titleButton: { flex: 1, paddingLeft: 8, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 54 },
    title: { flex: 1, fontSize: 16 }, primary: { fontWeight: '700' },
    resizeHandle: { width: 28, minHeight: 54, alignItems: 'center', justifyContent: 'center' }, resizeMark: { fontSize: 22 },
    dropTarget: { borderLeftWidth: 4, borderLeftColor: theme.main }, disabled: { opacity: 0.35 },
  });
}
