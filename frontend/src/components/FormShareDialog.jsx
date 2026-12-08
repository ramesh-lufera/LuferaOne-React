/* eslint-disable react/prop-types */
import { useId, useRef, useState } from 'react';
import { Modal, Nav, Tab } from 'react-bootstrap';
import { emailForm } from '../pages/formBuilderStorage';
import './FormShareDialog.css';

const tabs = ['Email', 'Link', 'Embed'];
const embedSize = (value, fallback) => Math.min(10000, Math.max(1, Math.trunc(Number(value)) || fallback));

export default function FormShareDialog({ url, draft, email, onClose }) {
  const id = useId();
  const [tab, setTab] = useState('Email');
  const [width, setWidth] = useState('900');
  const [height, setHeight] = useState('600');
  const [notice, setNotice] = useState('');
  const [emailResult, setEmailResult] = useState(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const linkInput = useRef(null);
  const embedInput = useRef(null);
  const embedUrl = url.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const embed = `<iframe width="${embedSize(width, 900)}" height="${embedSize(height, 600)}"\nsrc="${embedUrl}">\n</iframe>`;

  async function copy() {
    const input = tab === 'Link' ? linkInput.current : embedInput.current;
    try {
      await navigator.clipboard.writeText(input.value);
      setNotice(tab === 'Link' ? 'Form link copied.' : 'Embed HTML copied.');
    } catch {
      input.focus();
      input.select();
      setNotice('The text is selected. Copy it from the field.');
    }
  }

  async function sendEmail(event) {
    event.preventDefault();
    if (sendingRef.current) return;
    sendingRef.current = true;
    const values = new FormData(event.currentTarget);
    setSending(true);
    setEmailResult(null);
    try {
      const { message } = await emailForm(draft, {
        recipient: values.get('recipient').trim(),
        subject: values.get('subject').trim(),
        message: values.get('message'),
        cc: values.has('cc'),
      });
      setEmailResult({ message });
    } catch (error) {
      setEmailResult({ error: true, message: Object.values(error.errors ?? {})[0]?.[0] || error.message });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return (
    <Modal show centered scrollable onHide={() => { if (!sendingRef.current) onClose(); }} dialogClassName="form-share-modal" aria-labelledby={`${id}-title`}>
      <Modal.Header>
        <Modal.Title as="h2" id={`${id}-title`}>Share Form</Modal.Title>
        <button type="button" className="form-share-close" aria-label="Close" disabled={sending} onClick={onClose}>×</button>
      </Modal.Header>
      <Tab.Container id={`${id}-tabs`} activeKey={tab} onSelect={(next) => { setTab(next); setNotice(''); }} transition={false}>
        <Nav variant="tabs" className="form-share-tabs" aria-label="Share options">
          {tabs.map((name) => <Nav.Item key={name}><Nav.Link as="button" type="button" eventKey={name} data-theme-exempt>{name}</Nav.Link></Nav.Item>)}
        </Nav>
        <Modal.Body>
          <Tab.Content>
            <Tab.Pane eventKey="Email">
              <form id={`${id}-email`} className="form-share-fields" onSubmit={sendEmail}>
                <label>To<input name="recipient" type="email" maxLength={254} required placeholder="example@email.com" /></label>
                <label>Subject<input name="subject" maxLength={255} defaultValue={draft.title.trim() || 'Untitled form'} /></label>
                <label>Message<textarea name="message" maxLength={10000} rows={4} /></label>
                <p className="form-share-note">Note: the link will be included in the message</p>
                <label className="form-share-cc"><input name="cc" type="checkbox" disabled={!email} /> CC me</label>
                {emailResult && <p className="form-share-notice" role={emailResult.error ? 'alert' : 'status'}>{emailResult.message}</p>}
              </form>
            </Tab.Pane>
            <Tab.Pane eventKey="Link">
              <label className="form-share-field">
                Form Link
                <input ref={linkInput} readOnly value={url} onFocus={(event) => event.target.select()} />
              </label>
            </Tab.Pane>
            <Tab.Pane eventKey="Embed">
              <label className="form-share-field">
                Embed HTML
                <textarea ref={embedInput} rows={3} readOnly value={embed} onFocus={(event) => event.target.select()} />
              </label>
              <div className="form-share-dimensions">
                <label className="form-share-field">Width<input type="number" min="1" max="10000" value={width} onChange={(event) => setWidth(event.target.value)} /></label>
                <label className="form-share-field">Height<input type="number" min="1" max="10000" value={height} onChange={(event) => setHeight(event.target.value)} /></label>
              </div>
            </Tab.Pane>
          </Tab.Content>
          {notice && <p className="form-share-notice" role="status">{notice}</p>}
        </Modal.Body>
      </Tab.Container>
      <Modal.Footer>
        <button type="button" className="form-share-cancel" disabled={sending} onClick={onClose}>Cancel</button>
        {tab === 'Email' ? (
          <button type="submit" form={`${id}-email`} className="form-share-action" disabled={sending}>{sending ? 'Sending…' : 'Send'}</button>
        ) : <button type="button" className="form-share-action" onClick={copy}>Copy</button>}
      </Modal.Footer>
    </Modal>
  );
}
