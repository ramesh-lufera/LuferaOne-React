'use dom';

import { useEffect, useRef, useState } from 'react';

import type { AppColors } from '@/hooks/use-app-colors';

type Props = {
  theme: AppColors;
  content: string;
  title: string;
  editing?: boolean;
  onOpenLink?: (url: string) => Promise<void>;
  onSave?: (content: string) => Promise<{ content?: string; error?: string }>;
  dom?: import('expo/dom').DOMProps;
};

// Keep the same formatting supported by the server, and drop executable markup.
function safeHtml(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const allowed = new Set(['P', 'BR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'BLOCKQUOTE', 'PRE', 'CODE', 'OL', 'UL', 'LI', 'A', 'SPAN', 'SUB', 'SUP']);
  for (const element of Array.from(template.content.querySelectorAll('*'))) {
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'TEMPLATE', 'FORM', 'INPUT', 'TEXTAREA', 'BUTTON', 'NOSCRIPT'].includes(element.tagName)) { element.remove(); continue; }
    if (!allowed.has(element.tagName)) { element.replaceWith(...Array.from(element.childNodes)); continue; }
    const alignment = element.getAttribute('align') || (element as HTMLElement).style.textAlign;
    if (['center', 'right', 'justify'].includes(alignment)) element.className = `ql-align-${alignment}`;
    for (const attribute of Array.from(element.attributes)) {
      const safeLink = element.tagName === 'A' && attribute.name === 'href' && /^(https?:\/\/|mailto:)[^\s\x00-\x20]+$/i.test(attribute.value);
      const safeClass = attribute.name === 'class' && attribute.value.split(' ').every(value => /^ql-(align-(center|right|justify)|indent-[1-8])$/.test(value));
      const safeList = element.tagName === 'LI' && attribute.name === 'data-list' && ['bullet', 'ordered'].includes(attribute.value);
      if (!safeLink && !safeClass && !safeList) element.removeAttribute(attribute.name);
    }
    if (element.tagName === 'A') element.setAttribute('rel', 'noopener noreferrer');
  }
  return template.innerHTML;
}

export default function LegalPolicyContent({ theme, content, title, editing = false, onSave, onOpenLink }: Props) {
  const editor = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('https://');
  const range = useRef<Range | null>(null);

  useEffect(() => {
    if (editor.current) editor.current.innerHTML = safeHtml(content);
  }, [content]);

  function command(name: string, value?: string) {
    editor.current?.focus();
    document.execCommand(name, false, value);
    setMessage('');
  }
  async function save() {
    if (saving || !editor.current || !onSave) return;
    const html = safeHtml(editor.current.innerHTML);
    if (!editor.current.textContent?.replace(/\u00a0/g, ' ').trim()) { setError(`Please enter ${title} content.`); return; }
    if (html.length > 200000) { setError('Content must be less than 200,000 characters.'); return; }
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await onSave(html);
      if (result.error) setError(result.error);
      else if (typeof result.content === 'string') {
        if (editor.current) editor.current.innerHTML = safeHtml(result.content);
        setMessage(`${title} saved successfully.`);
      }
    } catch { setError('Unable to save. Please try again.'); }
    finally { setSaving(false); }
  }

  return <main>
    <style>{`
      *{box-sizing:border-box}body{margin:0;background:#fafafd;color:#263d49;font-family:system-ui,-apple-system,sans-serif;font-size:16px;line-height:1.65}main{padding:20px;max-width:800px;margin:auto}button,input,select{font:inherit}button,select{min-height:44px;border:1px solid #d7e4e7;border-radius:9px;background:#fff;color:#263d49;padding:8px 12px}button{color:${theme.buttonText ?? '#263d49'}}button:disabled{opacity:.5}button:focus-visible,select:focus-visible,input:focus-visible{outline:2px solid ${theme.main ?? '#009fa5'}}button{cursor:pointer}.toolbar{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:14px}.paper{padding:20px;border:1px solid #e2e9ec;border-radius:14px;background:#fff;overflow-wrap:anywhere;min-height:100px}.editor{min-height:350px;outline:none}.editor:empty:before{content:attr(data-placeholder);color:#7b8e98;pointer-events:none}h1,h2,h3,h4,h5,h6{line-height:1.3;color:#14222c}p{margin:0 0 1em}a{color:${theme.link ?? '#00868c'};text-decoration:underline}pre{white-space:pre-wrap}blockquote{border-left:3px solid ${theme.main ?? '#009fa5'};padding-left:16px;margin-left:0;color:#647681}.ql-align-center{text-align:center}.ql-align-right{text-align:right}.ql-align-justify{text-align:justify}${Array.from({length:8},(_,i)=>`.ql-indent-${i+1}{padding-left:${(i+1)*2}em}`).join('')}li[data-list=bullet]{list-style-type:disc}li[data-list=ordered]{list-style-type:decimal}.save{background:${theme.main ?? '#009fa5'};color:${theme.buttonText ?? theme.onMain ?? '#ffffff'};border:0;margin-top:18px;min-width:150px;font-weight:600}.error{color:#b63b35}.success{color:#007b60}.link-box{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}.link-box input{min-width:0;flex:1;padding:10px;border:1px solid #cddde1;border-radius:8px}
    `}</style>
    {editing && <>
      <div className="toolbar" role="toolbar" aria-label="Content formatting" onMouseDown={event => { if ((event.target as HTMLElement).closest('button')) event.preventDefault(); }}>
        <select aria-label="Text style" disabled={saving} defaultValue="p" onChange={event => command('formatBlock', event.target.value)}><option value="p">Paragraph</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option></select>
        {[['Bold', 'bold'], ['Italic', 'italic'], ['Underline', 'underline'], ['Strike', 'strikeThrough'], ['Numbered list', 'insertOrderedList'], ['Bullet list', 'insertUnorderedList'], ['Align left', 'justifyLeft'], ['Center', 'justifyCenter'], ['Align right', 'justifyRight'], ['Clear formatting', 'removeFormat']].map(([label, name]) => <button key={name} type="button" disabled={saving} onClick={() => command(name)}>{label}</button>)}
        <button type="button" disabled={saving} onClick={() => { const selection = window.getSelection(); range.current = selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null; setLinkOpen(value => !value); }}>Link</button>
      </div>
      {linkOpen && <div className="link-box"><input aria-label="Link URL" value={link} onChange={event => setLink(event.target.value)} placeholder="https://example.com" /><button type="button" onClick={() => {
        if (!/^(https?:\/\/|mailto:)[^\s\x00-\x20]+$/i.test(link)) { setError('Enter a valid https, http or email link.'); return; }
        editor.current?.focus(); const selection = window.getSelection(); if (range.current && selection) { selection.removeAllRanges(); selection.addRange(range.current); }
        command('createLink', link); setLinkOpen(false); setError('');
      }}>Add link</button></div>}
    </>}
    <div ref={editor} role={editing ? 'textbox' : 'article'} aria-label={`${title} content`} aria-multiline={editing || undefined} contentEditable={editing && !saving} suppressContentEditableWarning data-placeholder="Add your content here…" className={`paper ${editing ? 'editor' : ''}`} onInput={() => { setMessage(''); setError(''); }} onPaste={event => {
      if (!editing) return;
      event.preventDefault(); const html = event.clipboardData.getData('text/html');
      if (html) command('insertHTML', safeHtml(html)); else command('insertText', event.clipboardData.getData('text/plain'));
    }} onClick={event => { const anchor = (event.target as HTMLElement).closest('a'); if (anchor) { event.preventDefault(); if (!editing && anchor.href) onOpenLink?.(anchor.href).catch(() => setError('Unable to open this link.')); } }} />
    {error && <p role="alert" className="error">{error}</p>}{message && <p role="status" className="success">{message}</p>}
    {editing && <button type="button" className="save" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save / Update'}</button>}
  </main>;
}
