import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SheetButton, SheetIcon, useSheetTheme } from '@/components/sheets/ui';
import { StatusBar } from 'expo-status-bar';
import { DraggableColumnHeader } from '@/components/sheets/draggable-column-header';
import { SheetColumnEditor } from '@/components/sheets/column-editor';
import { EditorOptionsMenu } from '@/components/sheets/editor-options-menu';
import { EditorBottomPanel, type RowToolAction } from '@/components/sheets/editor-bottom-panel';
import { SheetConversations } from '@/components/sheets/conversations';
import { columnDropIndex, modifySheetColumn, modifySheetRow, type SheetCell, selectedSheetRowIndex, sheetContent, sheetRequest, type ColumnAction, type ConversationScope, type SheetDetail } from '../../services/sheets';

export default function SheetEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useSheetTheme();
  const { s } = theme;
  const styles = useMemo(() => createEditorStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [refreshedAt, setRefreshedAt] = useState<number | null>(null);
  const [detail, setDetail] = useState<SheetDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [columnGesture, setColumnGesture] = useState<{ type: 'resize'; index: number; width: number } | { type: 'move'; index: number; offset: number; to: number } | null>(null);
  const [columnMode, setColumnMode] = useState(false);
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [columnBusy, setColumnBusy] = useState(false);
  const [columnError, setColumnError] = useState('');
  const columnRequest = useRef<AbortController | null>(null);
  useEffect(() => () => columnRequest.current?.abort(), []);
  const [copiedCell, setCopiedCell] = useState<string | undefined>();
  const [cutRow, setCutRow] = useState<SheetCell[] | undefined>();
  const [selectedColumn, setSelectedColumn] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [discussion, setDiscussion] = useState<{ rowId: string; scope: ConversationScope } | null>(null);
  useFocusEffect(useCallback(() => {
    void revision;
    const controller = new AbortController(); setLoading(true); setError('');
    if (!/^\d+$/.test(id || '')) { setError('Invalid sheet.'); setLoading(false); return; }
    sheetRequest<SheetDetail>(`/${id}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) { setDetail(data); setRefreshedAt(Date.now()); setSelected(sheetContent(data.sheet).rows[0]?.[0].rowId || null); setSelectedColumn(0); setColumnMode(false); setColumnError(''); } })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message || 'Unable to open sheet.'); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, revision]));
  const content = detail ? sheetContent(detail.sheet) : null;
  const rows = content?.rows || [];
  const displayWidth = (index: number) => columnGesture?.type === 'resize' && columnGesture.index === index ? columnGesture.width : content?.columnWidths[index] || 180;
  const moveDisabled = !!content?.rows.some(row => row[0].locked) || !!content?.columnSettings.some(item => item.locked);
  function openAttachments() {
    const index = selectedSheetRowIndex(rows, selected);
    if (!detail || loading || index < 0) { Alert.alert('No row selected', 'Wait for the sheet to load, then select a row.'); return; }
    router.push({ pathname: '/sheet-attachments', params: { id, rowId: rows[index][0].rowId! } });
  }
  function openConversations(scope: ConversationScope = 'Row') {
    const rowId = selected || rows[0]?.[0].rowId;
    if (rowId) setDiscussion({ rowId, scope });
  }
  const commentCount = selected ? detail?.row_activity.comments[selected] || 0 : 0;
  const attachmentCount = selected ? detail?.row_activity.attachments[selected] || 0 : 0;
  async function applyColumn(action: ColumnAction): Promise<boolean> {
    if (!detail || columnRequest.current) return false;
    const controller = new AbortController(); columnRequest.current = controller; setColumnBusy(true); setColumnError('');
    try {
      const sheet = await modifySheetColumn(detail.sheet, action, controller.signal);
      if (controller.signal.aborted) return false;
      setDetail(current => current ? { ...current, sheet } : current);
      const updated = sheetContent(sheet);
      const next = action.type === 'move' ? action.to : Math.min(selectedColumn, updated.headers.length - 1);
      setSelectedColumn(updated.columnSettings[next].hidden ? updated.columnSettings.findIndex(item => !item.hidden) : next);
      if (action.type === 'hide' || action.type === 'delete') setColumnMode(false);
      return true;
    } catch (failure) {
      if (!controller.signal.aborted) setColumnError(failure instanceof Error ? failure.message : 'Unable to update column.');
      return false;
    } finally { if (!controller.signal.aborted) { columnRequest.current = null; setColumnBusy(false); } }
  }
  function modifyRow(action: RowToolAction) {
    if (!detail || loading || error || columnRequest.current) return;
    const index = rows.findIndex(row => row[0].rowId === selected);
    if (index < 0) return;
    const row = rows[index];
    if (action === 'copy') {
      setCopiedCell(row[selectedColumn]?.value || '');
      Alert.alert('Copied', 'Cell copied.');
      return;
    }
    const save = async () => {
      if (columnRequest.current) return;
      const controller = new AbortController(); columnRequest.current = controller;
      setColumnBusy(true); setColumnError('');
      try {
        const sheet = await modifySheetRow(detail.sheet, row[0].rowId!, selectedColumn, action, action === 'pasteRow' ? cutRow : copiedCell, controller.signal);
        if (controller.signal.aborted) return;
        if (action === 'cut') setCutRow(row.map(cell => ({ ...cell })));
        if (action === 'pasteRow') setCutRow(undefined);
        setDetail(current => current ? { ...current, sheet } : current);
        const nextRows = sheetContent(sheet).rows;
        if (!nextRows.some(item => item[0].rowId === selected)) setSelected(nextRows[Math.min(index, nextRows.length - 1)][0].rowId!);
      } catch (failure) {
        if (!controller.signal.aborted) setColumnError(failure instanceof Error ? failure.message : 'Unable to modify row.');
      } finally {
        if (!controller.signal.aborted) { columnRequest.current = null; setColumnBusy(false); }
      }
    };
    if (action === 'delete' || action === 'cut') Alert.alert(action === 'cut' ? 'Cut row?' : 'Delete row?', 'Removing this row also removes its conversations and attachments. A cut row can be pasted during this session with its cell data only.', [{ text: 'Cancel', style: 'cancel' }, { text: action === 'cut' ? 'Cut row' : 'Delete row', style: 'destructive', onPress: () => void save() }]);
    else void save();
  }
  function openSelectedRowEditor() {
    if (loading || !detail || !content) {
      Alert.alert('Sheet is not ready', error || 'Please wait for the sheet to finish loading.', [{ text: 'OK' }, { text: 'Reload', onPress: () => setRevision(value => value + 1) }]);
      return;
    }
    if (columnBusy) { Alert.alert('Saving changes', 'Please wait for the current change to finish.'); return; }
    const index = selectedSheetRowIndex(rows, selected);
    if (index < 0) { Alert.alert('No rows', 'Add a row before opening the row editor.'); return; }
    setSelected(rows[index][0].rowId!);
    openEditor(index);
  }
  function openEditor(index: number) {
    if (!content || columnBusy || index < 0 || index > rows.length) return;
    router.push({ pathname: '/sheet-row-editor', params: { id, ...(index < rows.length ? { rowId: rows[index][0].rowId! } : { add: '1' }) } });
  }
  const refreshActivity = useCallback((rowId: string, type: 'comments' | 'attachments', count: number) => {
    setDetail(current => current ? { ...current, row_activity: { ...current.row_activity, [type]: { ...current.row_activity[type], [rowId]: count } } } : current);
  }, []);
  return <View style={styles.screen}>
    <StatusBar style={theme.status} />
    <View style={[styles.header, { paddingTop: insets.top + 10, paddingLeft: insets.left + 12, paddingRight: insets.right + 10 }]}>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to sheets" onPress={() => router.canGoBack() ? router.back() : router.replace('/sheets')} style={styles.back}><SheetIcon name="arrow_back" size={29} color={theme.onMain} /></Pressable>
        <View style={styles.topActions}>
          <EditorTool label="Cloud sync" icon="cloud_done" color={theme.onMain} />
          <EditorTool label="Search sheet" icon="search" color={theme.onMain} />
          <EditorTool label="Sheet comments" icon="chat_bubble_outline" color={theme.onMain} onPress={() => openConversations()} />
          <View style={styles.viewPicker}><EditorTool label="Sheet view" icon="table_chart" color={theme.onMain} /><SheetIcon name="arrow_drop_down" size={18} color={theme.onMain} /></View>
          <Pressable accessibilityRole="button" accessibilityLabel="More sheet options" accessibilityState={{ expanded: optionsOpen }} disabled={!detail || loading || !!error} onPress={() => setOptionsOpen(true)} style={styles.back}><SheetIcon name="more_vert" size={27} color={theme.onMain} /></Pressable>
        </View>
      </View>
      <Text accessibilityRole="header" numberOfLines={2} style={styles.title}>{detail?.sheet.name || 'Sheet'}</Text>
    </View>
    {!!columnError && !columnsOpen && <View style={s.content}><Text accessibilityRole="alert" style={s.error}>{columnError}</Text><SheetButton title="Reload sheet" secondary disabled={columnBusy} onPress={() => setRevision(value => value + 1)} /></View>}
    {columnBusy && !columnsOpen && <ActivityIndicator color={theme.main} />}
    {!!content?.columnSettings.some(item => item.hidden) && <Pressable accessibilityRole="button" onPress={() => setColumnsOpen(true)} style={[s.row, { paddingHorizontal: 18, minHeight: 40 }]}><SheetIcon name="visibility_off" size={18} /><Text style={s.activeText}>{content.columnSettings.filter(item => item.hidden).length} hidden columns · Manage columns</Text></Pressable>}
    <View style={styles.canvas}>
      {loading ? <ActivityIndicator color={theme.main} style={styles.loading} /> : error ? <View style={s.content}><Text accessibilityRole="alert" style={s.error}>{error}</Text><SheetButton title="Retry" onPress={() => setRevision(value => value + 1)} /></View> : detail && content &&
        <ScrollView scrollEnabled={!columnGesture} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => setRevision(value => value + 1)} tintColor={theme.main} colors={[theme.main]} />} contentContainerStyle={styles.canvasContent}>
          <ScrollView horizontal bounces={false} scrollEnabled={!columnGesture}>
            <View>
              <View style={styles.gridRow}>
                <View style={[styles.corner, styles.columnHeader]} />
                {content.headers.map((header, column) => content.columnSettings[column].hidden ? null : <DraggableColumnHeader key={column} name={header} index={column} width={displayWidth(column)} originalWidth={content.columnWidths[column]} selected={columnMode && column === selectedColumn} locked={!!content.columnSettings[column].locked} disabled={columnBusy} moveDisabled={moveDisabled} moving={columnGesture?.type === 'move' && columnGesture.index === column} offset={columnGesture?.type === 'move' && columnGesture.index === column ? columnGesture.offset : 0} dropTarget={columnGesture?.type === 'move' && columnGesture.to === column && columnGesture.index !== column}
                  onSelect={() => { setSelectedColumn(column); setColumnMode(true); setColumnError(''); }}
                  onBegin={() => { setSelectedColumn(column); setColumnMode(true); setColumnError(''); }}
                  onResize={width => setColumnGesture({ type: 'resize', index: column, width })}
                  onResizeEnd={width => { if (width === content.columnWidths[column]) setColumnGesture(null); else void applyColumn({ type: 'resize', index: column, width }).finally(() => setColumnGesture(null)); }}
                  onMove={offset => setColumnGesture({ type: 'move', index: column, offset, to: columnDropIndex(content, column, offset) })}
                  onMoveEnd={offset => { const to = columnDropIndex(content, column, offset); if (to === column) setColumnGesture(null); else void applyColumn({ type: 'move', index: column, to }).finally(() => setColumnGesture(null)); }}
                  onCancel={() => setColumnGesture(null)} />)}
              </View>
              {rows.map((row, index) => <View key={row[0].rowId} style={styles.gridRow}>
                <View style={[styles.rowNumber, selected === row[0].rowId && styles.selectedHeader]}><Text style={styles.rowNumberText}>{index + 1}</Text></View>
                {content.headers.map((_, column) => {
                  if (content.columnSettings[column].hidden) return null;
                  const cell = row[column];
                  const isSelected = selected === row[0].rowId && column === selectedColumn;
                  return <Pressable key={column} accessibilityRole="button" accessibilityLabel={`Row ${index + 1}, ${content.headers[column]}: ${cell?.value || 'Empty'}`} accessibilityState={{ selected: isSelected }} onPress={() => { setSelected(row[0].rowId!); setSelectedColumn(column); setColumnMode(false); }} onLongPress={() => openEditor(index)} style={[styles.cell, { width: displayWidth(column) }, cell?.backgroundColor ? { backgroundColor: cell.backgroundColor } : undefined]}>
                    <Text numberOfLines={2} style={[styles.cellText, { color: cell?.color || s.text.color, fontWeight: cell?.bold ? '700' : '400', fontStyle: cell?.italic ? 'italic' : 'normal', textAlign: cell?.textAlign, textDecorationLine: cell?.strikethrough ? 'line-through' : cell?.underline ? 'underline' : 'none' }]}>{cell?.value || ''}</Text>
                    {columnMode && column === selectedColumn ? <View pointerEvents="none" style={styles.columnSelection} /> : !columnMode && isSelected && <View pointerEvents="none" style={styles.cellSelection} />}
                  </Pressable>;
                })}
              </View>)}
              <View style={styles.gridRow}><View style={styles.rowNumber}><Text style={styles.rowNumberText}>+</Text></View>{content.headers.map((_, column) => content.columnSettings[column].hidden ? null : <View key={column} style={[styles.cell, { width: displayWidth(column) }]} />)}</View>
            </View>
          </ScrollView>
        </ScrollView>
      }
      <View style={[styles.assistant, { right: insets.right + 20 }]}><EditorTool label="Sheet assistant" icon="auto_awesome" color={theme.buttonText ?? theme.onMain} size={32} /></View>
    </View>
    <EditorBottomPanel rowTools={{ locked: !!rows.find(row => row[0].rowId === selected)?.[0].locked, busy: columnBusy || loading || !detail || !!error, canPaste: copiedCell !== undefined, canPasteRow: !!cutRow, onAction: modifyRow }} key={columnMode ? `column-${selectedColumn}` : 'row'} comments={commentCount} attachments={attachmentCount} onConversations={() => openConversations()} onEditRow={openSelectedRowEditor} onAttachments={openAttachments} column={columnMode && content ? { locked: !!content.columnSettings[selectedColumn]?.locked, hidden: !!content.columnSettings[selectedColumn]?.hidden, busy: columnBusy, onAction: action => { if (action === 'edit') setColumnsOpen(true); else void applyColumn(action === 'asc' || action === 'desc' ? { type: 'sort', index: selectedColumn, descending: action === 'desc' } : { type: action, index: selectedColumn }); } } : undefined}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bottomTools}>
        <EditorTool label="Row comments" icon="chat_bubble_outline" color={s.text.color} count={commentCount} countColor={theme.link || theme.main} onPress={() => openConversations()} />
        <EditorTool label="Row attachments" icon="attach_file" color={s.text.color} count={attachmentCount} countColor={theme.link || theme.main} onPress={openAttachments} />
        <EditorTool label="Edit row" icon="edit" color={s.text.color} onPress={openSelectedRowEditor} />
        <EditorTool label="Row updates" icon="published_with_changes" color={s.text.color} />
        <View style={styles.toolDivider} />
        <EditorTool label="Camera" icon="photo_camera" color={s.text.color} />
        <EditorTool label="Insert row above" icon="vertical_align_top" color={s.text.color} />
        <EditorTool label="Insert row below" icon="vertical_align_bottom" color={s.text.color} />
        <View style={styles.toolDivider} />
        <EditorTool label="Copy" icon="content_copy" color={s.text.color} onPress={() => modifyRow('copy')} />
        <EditorTool label="Paste" icon="content_paste" color={s.text.color} onPress={copiedCell !== undefined ? () => modifyRow('paste') : undefined} />
      </ScrollView>
    </EditorBottomPanel>
    {detail && <EditorOptionsMenu visible={optionsOpen} id={detail.sheet.id} title={detail.sheet.name} attachments={Object.values(detail.row_activity.attachments).reduce((sum, count) => sum + Number(count), 0)} conversations={Object.values(detail.row_activity.comments).reduce((sum, count) => sum + Number(count), 0)} refreshedAt={refreshedAt} onEditColumns={() => { setOptionsOpen(false); setColumnsOpen(true); }} onConversations={() => { setOptionsOpen(false); openConversations('All'); }} onClose={() => setOptionsOpen(false)} />}
    {columnsOpen && detail && <SheetColumnEditor sheet={detail.sheet} busy={columnBusy} error={columnError} onAction={applyColumn} onReload={() => { setColumnsOpen(false); setRevision(value => value + 1); }} onClose={() => { setColumnsOpen(false); setColumnError(''); }} />}

    {discussion && detail && <SheetConversations detail={detail} rowId={discussion.rowId} initialScope={discussion.scope} onClose={() => setDiscussion(null)} onRecordsChange={refreshActivity} />}
  </View>;
}

// Icon behavior will be assigned when the editor interactions are specified.
function EditorTool({ label, icon, color, size = 27, count, countColor, onPress }: { label: string; icon: string; color: string; size?: number; count?: number; countColor?: string; onPress?: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !onPress }} disabled={!onPress} onPress={onPress} style={{ minWidth: 44, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 }}>{icon === 'vertical_align_top' || icon === 'vertical_align_bottom' ? <View style={{ width: 29, height: 30, alignItems: 'center', justifyContent: 'center' }}><View style={{ width: 25, height: 14, borderWidth: 2, borderColor: color }}><View style={{ position: 'absolute', top: 4, left: 0, right: 0, height: 2, backgroundColor: color }} /></View><View style={{ position: 'absolute', ...(icon === 'vertical_align_top' ? { top: -4 } : { bottom: -4 }) }}><SheetIcon name="add" color={color} size={13} /></View></View> : <View pointerEvents="none"><SheetIcon name={icon} color={color} size={size} /></View>}{count !== undefined && <Text style={{ color: countColor || color, fontSize: 20, fontWeight: '600' }}>{count}</Text>}</Pressable>;
}
function createEditorStyles(theme: ReturnType<typeof useSheetTheme>) {
  const { s } = theme;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: s.screen.backgroundColor },
    header: { backgroundColor: theme.main, paddingBottom: 20 },
    topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52 },
    back: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
    topActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    viewPicker: { flexDirection: 'row', alignItems: 'center', marginRight: 2 },
    title: { color: theme.onMain, fontSize: 25, fontWeight: '700', paddingLeft: 8, paddingRight: 12, paddingTop: 16 },
    canvas: { flex: 1 }, canvasContent: { flexGrow: 1, paddingBottom: 88 }, loading: { margin: 30 },
    gridRow: { flexDirection: 'row' },
    columnHeader: { minHeight: 54, backgroundColor: s.input.backgroundColor, borderRightWidth: 1, borderBottomWidth: 1, borderColor: s.input.borderColor, paddingHorizontal: 10, justifyContent: 'center' },
    corner: { width: 30 }, columnTitle: { color: s.text.color, fontSize: 16 }, primaryTitle: { fontWeight: '700' },
    rowNumber: { width: 30, minHeight: 44, backgroundColor: s.input.backgroundColor, borderBottomWidth: 1, borderRightWidth: 1, borderColor: s.input.borderColor, alignItems: 'center', justifyContent: 'center' },
    rowNumberText: { fontSize: 16, color: s.text.color },
    selectedHeader: { backgroundColor: theme.focus ?? s.badge.backgroundColor },
    cell: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 9, backgroundColor: s.card.backgroundColor, borderRightWidth: 1, borderBottomWidth: 1, borderColor: s.input.borderColor, justifyContent: 'center' },
    columnSelection: { ...StyleSheet.absoluteFill, borderLeftWidth: 3, borderRightWidth: 3, borderColor: theme.main },
    cellText: { fontSize: 15 }, cellSelection: { ...StyleSheet.absoluteFill, borderWidth: 3, borderColor: theme.main },
    assistant: { position: 'absolute', bottom: 20, width: 54, height: 54, borderRadius: 19, backgroundColor: theme.main, alignItems: 'center', justifyContent: 'center' },
    bottomTools: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingHorizontal: 18, paddingTop: 9, paddingBottom: 4 },
    toolDivider: { height: 33, width: 1, backgroundColor: s.card.borderColor, marginHorizontal: 7 },
  });
}
