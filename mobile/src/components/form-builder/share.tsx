import { useState } from 'react';
import { Platform, Share, Text, View } from 'react-native';
import { SheetButton, useSheetTheme } from '@/components/sheets/ui';
import { emailForm, formTitle, previewUrl, type Draft } from '../../../services/formBuilder';
import { Input, Notice, Panel, Tabs, Toggle, useAction } from './ui';

const tabs = ['Email', 'Link', 'Embed'] as const;
const dimension = (value: string, fallback: number) => Math.max(1, Math.min(10000, Math.trunc(Number(value)) || fallback));

export function SharePanel({ draft, close }: { draft: Draft; close: () => void }) {
  const { s } = useSheetTheme();
  const [tab, setTab] = useState<typeof tabs[number]>('Email');
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState(formTitle(draft));
  const [message, setMessage] = useState('');
  const [cc, setCc] = useState(false);
  const [width, setWidth] = useState('900');
  const [height, setHeight] = useState('600');
  const action = useAction();
  const url = previewUrl(draft);
  const embed = `<iframe width="${dimension(width, 900)}" height="${dimension(height, 600)}" src="${url.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')}"></iframe>`;
  const text = tab === 'Embed' ? embed : url;
  function send() {
    void action.run(async () => {
      const result = await emailForm(draft, { recipient: recipient.trim(), subject: subject.trim(), message, cc });
      action.setNotice(result.message);
    });
  }
  function share() {
    void action.run(async () => {
      if (Platform.OS === 'web') {
        await navigator.clipboard.writeText(text);
        action.setNotice('Copied to clipboard.');
      } else await Share.share({ message: text });
    });
  }
  return <Panel title="Share form" close={() => { if (!action.busy) close(); }}>
    <Tabs items={tabs} current={tab} onChange={value => {
      if (!action.busy) { setTab(value); action.setNotice(''); action.setError(''); }
    }} />
    <Text style={s.muted}>Shared links open a preview of this version. They do not collect responses.</Text>
    {tab === 'Email' ? <>
      <Input label="To" placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" value={recipient}
        maxLength={254} onChangeText={setRecipient} />
      <Input label="Subject" maxLength={255} value={subject} onChangeText={setSubject} />
      <Input label="Message" placeholder="The preview link is included automatically" multiline maxLength={10000} value={message} onChangeText={setMessage} />
      <Toggle label="CC me" value={cc} onChange={setCc} />
      <Notice {...action} />
      <SheetButton title={action.busy ? 'Sending…' : 'Send email'} disabled={!recipient.trim() || action.busy} onPress={send} />
    </> : <>
      <Text selectable numberOfLines={5} style={s.input}>{text}</Text>
      {tab === 'Embed' && <View style={s.row}>
        <View style={s.grow}><Input label="Width" keyboardType="number-pad" value={width} onChangeText={setWidth} /></View>
        <View style={s.grow}><Input label="Height" keyboardType="number-pad" value={height} onChangeText={setHeight} /></View>
      </View>}
      <Notice {...action} />
      <SheetButton title={Platform.OS === 'web' ? 'Copy' : tab === 'Link' ? 'Share link' : 'Share HTML'} disabled={action.busy} onPress={share} />
    </>}
  </Panel>;
}
