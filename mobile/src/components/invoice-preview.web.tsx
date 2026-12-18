export default function InvoicePreview({ html }: { html: string }) {
  return <iframe title="Invoice preview" srcDoc={html} sandbox="" style={{ flex: 1, width: '100%', border: 0, background: '#fff' }} />;
}
