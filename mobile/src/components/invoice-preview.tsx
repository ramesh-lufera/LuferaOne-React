import { WebView } from 'react-native-webview';

export default function InvoicePreview({ html }: { html: string }) {
  return <WebView source={{ html }} originWhitelist={['*']} javaScriptEnabled={false}
    style={{ flex: 1, backgroundColor: '#fff' }}
    onShouldStartLoadWithRequest={request => request.url === 'about:blank' || request.url.startsWith('data:')} />;
}
