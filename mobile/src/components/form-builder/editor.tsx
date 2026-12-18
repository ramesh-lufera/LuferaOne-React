import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SheetButton, useSheetTheme } from '@/components/sheets/ui';
import { confirmation, copyMessage, fieldLabel, fieldTypes, newField, type Draft, type Field, type FieldType } from '../../../services/formBuilder';
import { Choice, Icon, Input, Panel, Toggle, ui } from './ui';

type Props = { draft: Draft; update: (changes: Partial<Draft>) => void };

export function Settings({ draft, update }: Props) {
  const { s } = useSheetTheme();
  const [recipients, setRecipients] = useState(draft.adminEmailRecipients?.join(', ') ?? '');
  const action = draft.submissionAction ?? 'confirmation';
  return <>
    <View style={[s.card, ui.section]}>
      <Text style={s.title}>After submission</Text>
      <View>
        <Choice label="Show a confirmation" checked={action === 'confirmation'} onPress={() => update({ submissionAction: 'confirmation' })} />
        <Choice label="Reload for another entry" checked={action === 'reload'} onPress={() => update({ submissionAction: 'reload' })} />
        <Choice label="Open a link" checked={action === 'link'} onPress={() => update({ submissionAction: 'link' })} />
      </View>
      {action === 'link'
        ? <Input label="Redirect URL" placeholder="https://" autoCapitalize="none" keyboardType="url" maxLength={2048}
            value={draft.submissionRedirectUrl ?? ''} onChangeText={submissionRedirectUrl => update({ submissionRedirectUrl })} />
        : <Input label="Confirmation message" multiline maxLength={5000} value={draft.confirmationMessage ?? confirmation}
            onChangeText={confirmationMessage => update({ confirmationMessage })} />}
    </View>
    <View style={s.card}>
      <Text style={s.title}>New responses</Text>
      <Choice label="Bottom of the sheet" checked={draft.submissionRowPosition !== 'top'} onPress={() => update({ submissionRowPosition: 'bottom' })} />
      <Choice label="Top of the sheet" checked={draft.submissionRowPosition === 'top'} onPress={() => update({ submissionRowPosition: 'top' })} />
    </View>
    <View style={[s.card, ui.section]}>
      <Text style={s.title}>Email copies</Text>
      <Toggle label="Offer a copy to the submitter" value={draft.emailSubmitter} onChange={emailSubmitter => update({ emailSubmitter })} />
      {draft.emailSubmitter && <Input label="Submitter message" multiline maxLength={10000} value={draft.submitterEmailMessage ?? copyMessage}
        onChangeText={submitterEmailMessage => update({ submitterEmailMessage })} />}
      <Toggle label="Copy administrators" value={draft.emailAdmin} onChange={emailAdmin => update({ emailAdmin })} />
      {draft.emailAdmin && <>
        <Text style={s.muted}>Admins receive a copy when the submitter requests one.</Text>
        <Input label="Admin emails, separated by commas" autoCapitalize="none" value={recipients} keyboardType="email-address"
          onChangeText={value => {
            setRecipients(value);
            update({ adminEmailRecipients: value.split(',').map(email => email.trim()).filter(Boolean) });
          }} />
        <Input label="Admin message" multiline maxLength={10000} value={draft.adminEmailMessage ?? ''}
          onChangeText={adminEmailMessage => update({ adminEmailMessage })} />
      </>}
    </View>
  </>;
}

function Properties({ initial, close, apply }: { initial: Field; close: () => void; apply: (field: Field) => void }) {
  const { s } = useSheetTheme();
  const [field, setField] = useState(initial);
  const change = (values: Partial<Field>) => setField(current => ({ ...current, ...values }));
  const { type, validation } = field;
  const validationType = type === 'number' ? 'range' : type === 'file' ? 'size' : type === 'text' ? 'email' : null;
  const badRange = validation === 'range' && field.min && field.max && Number(field.min) > Number(field.max);
  return <Panel title={fieldTypes[type]} close={close}>
    <Input label="Field label" maxLength={255} value={field.label} selectTextOnFocus onChangeText={label => change({ label })} />
    {!['radio', 'checkbox', 'file', 'date', 'datetime-local'].includes(type) &&
      <Input label="Placeholder" maxLength={500} value={field.placeholder ?? ''} onChangeText={placeholder => change({ placeholder })} />}
    {['select', 'radio', 'checkbox'].includes(type) &&
      <Input label="Options, one per line" multiline maxLength={10000}
        value={type === 'checkbox' ? field.checkboxOptions ?? '' : field.options}
        onChangeText={options => change(type === 'checkbox' ? { checkboxOptions: options } : { options })} />}
    {type === 'datetime-local' && <Toggle label="Dates only" value={field.dateOnly} onChange={dateOnly => change({ dateOnly })} />}
    <Toggle label="Required" value={field.required} onChange={required => change({ required })} />
    {validationType && <Toggle label={{ range: 'Limit number range', size: 'Limit file size', email: 'Require email format' }[validationType]}
      value={validation === validationType} onChange={on => change({ validation: on ? validationType : '' })} />}
    {validation === 'range' && <View style={s.row}>
      <View style={s.grow}><Input label="Minimum" keyboardType="numbers-and-punctuation" value={field.min ?? ''} onChangeText={min => change({ min })} /></View>
      <View style={s.grow}><Input label="Maximum" keyboardType="numbers-and-punctuation" value={field.max ?? ''} onChangeText={max => change({ max })} /></View>
    </View>}
    {badRange ? <Text style={s.error}>Minimum must be at most the maximum.</Text> : null}
    {validation === 'size' && <Input label="Maximum size (MB)" keyboardType="decimal-pad" value={field.maxFileSize ?? ''}
      onChangeText={maxFileSize => change({ maxFileSize })} />}
    <SheetButton title="Done" disabled={!!badRange} onPress={() => apply(field)} />
  </Panel>;
}

export function Canvas({ draft, update, wizard }: Props & { wizard: boolean }) {
  const { s, focus, focusIcon } = useSheetTheme();
  const [panel, setPanel] = useState<'add' | Field | null>(null);
  const [remove, setRemove] = useState<Field | null>(null);
  const { fields } = draft;
  function move(index: number, by: number) {
    const reordered = [...fields];
    reordered.splice(index + by, 0, ...reordered.splice(index, 1));
    update({ fields: reordered });
  }
  function apply(field: Field) {
    update({ fields: fields.some(item => item.id === field.id)
      ? fields.map(item => item.id === field.id ? field : item) : [...fields, field] });
    setPanel(null);
  }
  return <>
    <View style={[s.card, ui.section]}>
      <Input label={wizard ? 'Wizard title' : 'Form title'} placeholder="Untitled form" maxLength={255}
        value={draft.title} onChangeText={title => update({ title })} />
      <Input label="Description" placeholder="What should people know?" maxLength={5000} multiline
        value={draft.description} onChangeText={description => update({ description })} />
    </View>
    <View style={s.row}>
      <Text style={[s.title, s.grow]}>Fields ({fields.length})</Text>
      <Text style={s.muted}>{fields.length ? 'Tap a field to edit' : 'Up to 250 fields'}</Text>
    </View>
    {fields.map((field, index) => {
      const label = fieldLabel(field);
      return <View key={field.id} style={[s.card, { paddingBottom: 6 }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${label}`} onPress={() => setPanel(field)} style={s.row}>
          <View style={[ui.tile, focus && { backgroundColor: focus }]}><Icon name={field.type} color={focusIcon} /></View>
          <View style={[s.grow, { gap: 4 }]}>
            <Text style={ui.label}>{index + 1}. {label}{field.required && <Text style={{ color: '#b63246' }}> *</Text>}</Text>
            <Text style={s.muted}>{fieldTypes[field.type]}{field.wizardReview && ` · ${field.wizardReview}`}</Text>
          </View>
          <Icon name="edit" size={18} />
        </Pressable>
        <View style={[s.row, ui.divider]}>
          {(['up', 'down'] as const).map((name, i) => {
            const disabled = index === (i ? fields.length - 1 : 0);
            return <Pressable key={name} accessibilityRole="button" accessibilityLabel={`Move ${label} ${name}`} disabled={disabled}
              onPress={() => move(index, i ? 1 : -1)} style={[s.iconButton, { width: 44, opacity: disabled ? 0.25 : 1 }]}>
              <Icon name={name} size={19} />
            </Pressable>;
          })}
          <View style={s.grow} />
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${label}`} onPress={() => setRemove(field)} style={s.iconButton}>
            <Icon name="trash" size={20} color="#ab3348" />
          </Pressable>
        </View>
      </View>;
    })}
    <SheetButton title={fields.length === 250 ? 'Field limit reached' : '+ Add field'} disabled={fields.length >= 250} onPress={() => setPanel('add')} />
    {panel === 'add' && <Panel title="Add field" close={() => setPanel(null)}>
      <View style={ui.wrap}>
        {(Object.keys(fieldTypes) as FieldType[]).map(type =>
          <Pressable accessibilityRole="button" key={type} onPress={() => setPanel(newField(type))}
            style={({ pressed }) => [s.card, s.row, { flexBasis: '46%', flexGrow: 1, padding: 12, minHeight: 62, opacity: pressed ? 0.55 : 1 }]}>
            <Icon name={type} /><Text style={[ui.label, s.grow]}>{fieldTypes[type]}</Text>
          </Pressable>)}
      </View>
    </Panel>}
    {panel && panel !== 'add' && <Properties initial={panel} apply={apply} close={() => setPanel(null)} />}
    {remove && <Panel title="Remove field?" close={() => setRemove(null)}>
      <Text style={s.text}>{fieldLabel(remove)} will be removed from this form.</Text>
      <SheetButton title="Remove field" onPress={() => {
        update({ fields: fields.filter(field => field.id !== remove.id) });
        setRemove(null);
      }} />
      <SheetButton title="Cancel" secondary onPress={() => setRemove(null)} />
    </Panel>}
  </>;
}
