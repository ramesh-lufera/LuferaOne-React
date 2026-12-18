import * as DocumentPicker from 'expo-document-picker';
import { useRef, useState, type ComponentRef } from 'react';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { SheetButton, SheetIcon, useSheetTheme } from '@/components/sheets/ui';
import {
  answerError, choices, confirmation, fieldLabel, formTitle, redirect, reviewFields, submitForm,
  type Answer, type BuilderForm, type Decision, type Draft, type Field,
} from '../../../services/formBuilder';
import { exportPdf } from '../../../services/invoiceExport';
import { Choice, Input, Notice, Toggle, ui, useAction, useContentStyle } from './ui';

function AnswerInput({ field, answer, change }: { field: Field; answer: Answer; change: (value: Answer) => void }) {
  const { s } = useSheetTheme();
  const [expanded, setExpanded] = useState(false);
  const { type } = field;
  const label = fieldLabel(field);
  const text = typeof answer === 'string' ? answer : '';
  const file = answer && typeof answer === 'object' && !Array.isArray(answer) ? answer : undefined;
  const picker = useAction();
  if (type === 'file') {
    return <>
      {file && <Text style={s.text}>{file.name}</Text>}
      <SheetButton title={file ? 'Replace file' : 'Choose file'} secondary disabled={picker.busy} onPress={() => picker.run(async () => {
        const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, base64: false });
        if (!result.canceled) change(result.assets[0]);
      })} />
      {file && <SheetButton title="Remove file" secondary onPress={() => change(undefined)} />}
      <Notice {...picker} />
    </>;
  }
  if (type === 'checkbox' || type === 'select' || type === 'radio') {
    const options = choices(field);
    const selected = Array.isArray(answer) ? answer : [];
    if (!options.length && type === 'checkbox') {
      return <Choice multiple label="Yes" checked={text === 'Yes'} onPress={() => change(text ? '' : 'Yes')} />;
    }
    if (!options.length) return <Text style={s.muted}>No options configured.</Text>;
    return <View>
      {type === 'select' && <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={[s.input, s.row]} onPress={() => setExpanded(!expanded)}>
        <Text style={[s.text, s.grow]}>{text || field.placeholder || 'Select an option'}</Text><Text>⌄</Text>
      </Pressable>}
      {(type !== 'select' || expanded) && options.map(option => <Choice key={option} label={option}
        multiple={type === 'checkbox'} checked={type === 'checkbox' ? selected.includes(option) : text === option}
        onPress={() => {
          if (type === 'checkbox') change(selected.includes(option) ? selected.filter(value => value !== option) : [...selected, option]);
          else { change(text === option ? '' : option); setExpanded(false); }
        }} />)}
    </View>;
  }
  const date = type === 'date' || type === 'datetime-local';
  const withTime = type === 'datetime-local' && !field.dateOnly;
  const email = type === 'email' || field.validation === 'email';
  const hint = date ? (withTime ? 'YYYY-MM-DD HH:mm' : 'YYYY-MM-DD') : type === 'signature' ? 'Type your full name' : '';
  return <Input accessibilityLabel={label} multiline={type === 'textarea'} maxLength={date ? (withTime ? 16 : 10) : 2000}
    keyboardType={email ? 'email-address' : type === 'tel' ? 'phone-pad' : type === 'number' ? 'numbers-and-punctuation' : 'default'}
    autoCapitalize={email || date ? 'none' : 'sentences'} placeholder={field.placeholder || hint}
    value={withTime ? text.replace('T', ' ') : text} onChangeText={value => change(withTime ? value.replace(' ', 'T') : value)} />;
}

function printAnswers(form: BuilderForm, answers: Answer[]) {
  const escape = (value: string) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const fields = form.draft.fields.map((field, i) => {
    const answer = answers[i];
    const value = Array.isArray(answer) ? answer.join(', ') : typeof answer === 'string' ? answer : answer?.name;
    return `<section><b>${escape(fieldLabel(field))}</b><p>${escape(value || '—')}</p></section>`;
  });
  return exportPdf(`<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body{font:16px sans-serif;color:#172d38;padding:32px;overflow-wrap:anywhere}
    p{white-space:pre-wrap} section{border-top:1px solid #ccdce2;padding:15px 0;break-inside:avoid}
    </style></head><body><h1>${escape(formTitle(form.draft))}</h1><p>${escape(form.draft.description)}</p>
    ${fields.join('')}</body></html>`, `form-${form.id}.pdf`);
}

type Props = {
  draft: Draft; form?: BuilderForm; reviewed: (form: BuilderForm) => void;
  edit: () => void; setBusy: (busy: boolean) => void;
};

export function Response({ draft, form, reviewed, edit, setBusy }: Props) {
  const { s, main } = useSheetTheme();
  const padding = useContentStyle();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const positions = useRef<number[]>([]);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [attempted, setAttempted] = useState(false);
  const [copy, setCopy] = useState(false);
  const [email, setEmail] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [success, setSuccess] = useState('');
  const [destination, setDestination] = useState<string | null>(null);
  const [feedbackAtTop, setFeedbackAtTop] = useState(true);
  const action = useAction();
  const wizard = form && draft.savedFromWizard;
  const completed = answers.filter(value => Array.isArray(value) ? value.length : typeof value === 'string' ? value.trim() : value).length;
  const progress = draft.fields.length ? Math.floor(completed * 100 / draft.fields.length) : 0;

  function run(task: () => Promise<void>) {
    void action.run(async () => {
      setBusy(true);
      try { await task(); }
      finally { setBusy(false); }
    });
  }
  function review(ids: string | string[], decision: Decision) {
    if (!form) return;
    setFeedbackAtTop(true);
    run(async () => {
      const result = await reviewFields(form.id, ids, decision);
      reviewed({ ...form, ...result.form });
      setSelected([]);
    });
  }
  function submit() {
    action.setNotice('');
    action.setError('');
    setFeedbackAtTop(false);
    setAttempted(true);
    const invalid = draft.fields.findIndex((field, index) => answerError(field, answers[index]));
    if (invalid !== -1) {
      scroll.current?.scrollTo({ y: positions.current[invalid] ?? 0 });
      return;
    }
    run(async () => {
      if (!form) {
        action.setNotice('Preview passed validation. No responses were saved.');
        return;
      }
      if (copy && !email.trim()) throw new Error('Enter an email address to receive your copy.');
      const result = await submitForm(form, answers, copy ? email : undefined);
      const link = draft.submissionAction === 'link' ? redirect(draft.submissionRedirectUrl) : null;
      const message = [link ? result.message : draft.confirmationMessage?.trim() || confirmation, result.emailWarning].filter(Boolean).join('\n');
      setAttempted(false);
      setAnswers([]);
      setCopy(false);
      setEmail('');
      scroll.current?.scrollTo({ y: 0 });
      if (draft.submissionAction === 'reload') {
        setFeedbackAtTop(true);
        action.setNotice(message);
      }
      else setSuccess(message);
      if (link) {
        setDestination(link);
        await Linking.openURL(link).catch(() => action.setError('Unable to open the link. Your response was saved.'));
      }
    });
  }

  if (success) return <ScrollView contentContainerStyle={[s.content, padding]}>
    <View style={[s.card, s.empty]}>
      <SheetIcon name="check_circle" size={50} />
      <Text style={s.title}>Response submitted</Text>
      <Text style={[s.text, ui.center]}>{success}</Text>
      {destination && <SheetButton title="Open link" onPress={() => action.run(() => Linking.openURL(destination))} />}
      <Notice {...action} />
    </View>
  </ScrollView>;

  return <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.content, padding]}>
    <View style={[s.card, ui.section]}>
      <Text style={s.title}>{formTitle(draft)}</Text>
      {!!draft.description.trim() && <Text style={s.text}>{draft.description}</Text>}
      {!draft.active ? <Text style={s.error}>This form is inactive.</Text> :
        <Text style={s.muted}>{form ? 'Responses are saved to the linked sheet.' : 'Preview only. Your answers will not be saved.'}</Text>}
      {form && <SheetButton title="Edit form" secondary disabled={action.busy} onPress={edit} />}
      {wizard && <>
        <Text style={ui.label}>{completed} of {draft.fields.length} complete · {progress}%</Text>
        <View style={{ backgroundColor: '#e8eef1', borderRadius: 5 }}>
          <View style={{ width: `${progress}%`, backgroundColor: main, height: 7, borderRadius: 5 }} />
        </View>
        <SheetButton title="Export PDF" secondary disabled={action.busy} onPress={() => {
          setFeedbackAtTop(true);
          run(async () => { await printAnswers(form, answers); });
        }} />
        {!!draft.fields.length && <Choice multiple label="Select all for review" checked={selected.length === draft.fields.length}
          onPress={() => setSelected(selected.length === draft.fields.length ? [] : draft.fields.map(field => field.id))} />}
        {!!selected.length && <View style={ui.wrap}>
          <SheetButton title={`Approve (${selected.length})`} disabled={action.busy} onPress={() => review(selected, 'approved')} />
          <SheetButton title={`Reject (${selected.length})`} disabled={action.busy} secondary onPress={() => review(selected, 'rejected')} />
        </View>}
      </>}
      {feedbackAtTop && <Notice {...action} />}
    </View>
    {(draft.active || wizard) && draft.fields.map((field, index) => {
      const error = attempted && answerError(field, answers[index]);
      return <View key={field.id} style={s.card} onLayout={event => { positions.current[index] = event.nativeEvent.layout.y; }}>
        <Text style={ui.label}>{fieldLabel(field)}{field.required && <Text style={{ color: '#af3043' }}> *</Text>}</Text>
        {draft.active && <AnswerInput field={field} answer={answers[index]} change={value => {
          const next = answers.slice();
          next[index] = value;
          setAnswers(next);
          action.setNotice('');
        }} />}
        {!!error && <Text style={s.error}>{error}</Text>}
        {wizard && <>
          <Choice multiple label="Select for review" checked={selected.includes(field.id)} onPress={() =>
            setSelected(selected.includes(field.id) ? selected.filter(id => id !== field.id) : [...selected, field.id])} />
          <View style={ui.wrap}>
            <SheetButton title="Approve" secondary={field.wizardReview !== 'approved'} disabled={action.busy} onPress={() => review(field.id, 'approved')} />
            <SheetButton title="Reject" secondary={field.wizardReview !== 'rejected'} disabled={action.busy} onPress={() => review(field.id, 'rejected')} />
          </View>
        </>}
      </View>;
    })}
    {form && draft.active && draft.emailSubmitter && <View style={s.card}>
      <Toggle label="Email me a copy" value={copy} onChange={setCopy} />
      {copy && <Input label="Email address" keyboardType="email-address" autoCapitalize="none" value={email} maxLength={254} onChangeText={setEmail} />}
    </View>}
    {draft.active && <>
      {!feedbackAtTop && <Notice {...action} />}
      <SheetButton title={action.busy ? 'Working…' : form ? 'Submit' : 'Check preview'} disabled={action.busy} onPress={submit} />
    </>}
  </ScrollView>;
}
