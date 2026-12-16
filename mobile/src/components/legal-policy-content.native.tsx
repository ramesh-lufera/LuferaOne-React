import { useMemo, useRef } from 'react';
import { WebView } from 'react-native-webview';

import type { AppColors } from '@/hooks/use-app-colors';

type Props = {
  theme: AppColors;
  content: string; title: string; editing?: boolean;
  onSave?: (content: string) => Promise<{ content?: string; error?: string }>;
  onOpenLink?: (url: string) => Promise<void>;
  dom?: import('expo/dom').DOMProps;
};

function documentHtml(content: string, title: string, editing: boolean, theme: Partial<AppColors> = {}) {
  const data = JSON.stringify({ content, title, editing }).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=5"><style>
    *{box-sizing:border-box}body{margin:0;padding:20px;background:#fafafd;color:#263d49;font:16px/1.65 system-ui,sans-serif}button,input,select{font:inherit}button,select{min-height:44px;border:1px solid #d7e4e7;border-radius:9px;background:#fff;color:#263d49;padding:8px 12px}button{color:${theme.buttonText ?? '#263d49'}}button:disabled{opacity:.5}.toolbar{display:flex;flex-wrap:wrap;gap:7px;margin-bottom:14px}.paper{padding:20px;border:1px solid #e2e9ec;border-radius:14px;background:#fff;overflow-wrap:anywhere;min-height:100px}.editor{min-height:350px;outline:none}.editor:empty:before{content:attr(data-placeholder);color:#7b8e98}h1,h2,h3,h4,h5,h6{line-height:1.3;color:#14222c}p{margin:0 0 1em}a{color:${theme.link ?? '#00868c'};text-decoration:underline}pre{white-space:pre-wrap}blockquote{border-left:3px solid ${theme.main ?? '#009fa5'};padding-left:16px;margin-left:0}.ql-align-center{text-align:center}.ql-align-right{text-align:right}.ql-align-justify{text-align:justify}${Array.from({length:8},(_,i)=>`.ql-indent-${i+1}{padding-left:${(i+1)*2}em}`).join('')}li[data-list=bullet]{list-style-type:disc}li[data-list=ordered]{list-style-type:decimal}#save{background:${theme.main ?? '#009fa5'};color:${theme.buttonText ?? theme.onMain ?? '#ffffff'};border:0;margin-top:18px;min-width:150px;font-weight:600}#error{color:#b63b35}#message{color:#007b60}#link-box{margin-bottom:14px}#link-box input{width:100%;padding:10px;border:1px solid #cddde1;border-radius:8px;margin-bottom:8px}[hidden]{display:none!important}
  </style></head><body>
  <div id="tools" hidden><div class="toolbar" role="toolbar" aria-label="Content formatting">
    <select id="heading" aria-label="Text style"><option value="p">Paragraph</option><option value="h1">Heading 1</option><option value="h2">Heading 2</option><option value="h3">Heading 3</option></select>
    ${[['Bold','bold'],['Italic','italic'],['Underline','underline'],['Strike','strikeThrough'],['Numbered list','insertOrderedList'],['Bullet list','insertUnorderedList'],['Align left','justifyLeft'],['Center','justifyCenter'],['Align right','justifyRight'],['Clear formatting','removeFormat']].map(([label,command])=>`<button type="button" data-command="${command}">${label}</button>`).join('')}
    <button id="link-button" type="button">Link</button></div>
    <div id="link-box" hidden><input id="link-url" aria-label="Link URL" placeholder="https://example.com" value="https://"><button id="add-link" type="button">Add link</button><button id="cancel-link" type="button">Cancel</button></div></div>
  <div id="content" class="paper" data-placeholder="Add your content here…"></div><p id="error" role="alert"></p><p id="message" role="status"></p><button id="save" hidden type="button">Save / Update</button>
  <script>(function(){
    const data=${data}; const editor=document.getElementById('content'); const tools=document.getElementById('tools'); const save=document.getElementById('save'); const error=document.getElementById('error'); const message=document.getElementById('message'); let range=null; let saving=false;
    function send(value){window.ReactNativeWebView.postMessage(JSON.stringify(value));}
    function clean(html){
      const template=document.createElement('template'); template.innerHTML=html;
      const allowed=['P','BR','H1','H2','H3','H4','H5','H6','STRONG','B','EM','I','U','S','BLOCKQUOTE','PRE','CODE','OL','UL','LI','A','SPAN','SUB','SUP'];
      for(const node of Array.from(template.content.querySelectorAll('*'))){
        if(['SCRIPT','STYLE','IFRAME','OBJECT','EMBED','SVG','MATH','TEMPLATE','FORM','INPUT','TEXTAREA','BUTTON','NOSCRIPT'].includes(node.tagName)){node.remove();continue;}
        if(!allowed.includes(node.tagName)){node.replaceWith(...Array.from(node.childNodes));continue;}
        const align=node.getAttribute('align')||node.style.textAlign;
        if(['center','right','justify'].includes(align))node.className='ql-align-'+align;
        for(const attr of Array.from(node.attributes)){
          const link=node.tagName==='A'&&attr.name==='href'&&/^(https?:[/][/]|mailto:)[^\\s\\x00-\\x20]+$/i.test(attr.value);
          const cls=attr.name==='class'&&attr.value.split(' ').every(v=>/^ql-(align-(center|right|justify)|indent-[1-8])$/.test(v));
          const list=node.tagName==='LI'&&attr.name==='data-list'&&['bullet','ordered'].includes(attr.value);
          if(!link&&!cls&&!list)node.removeAttribute(attr.name);
        }
        if(node.tagName==='A')node.setAttribute('rel','noopener noreferrer');
      }return template.innerHTML;
    }
    editor.innerHTML=clean(data.content);editor.setAttribute('aria-label',data.title+' content');editor.setAttribute('role',data.editing?'textbox':'article');
    if(data.editing){tools.hidden=false;save.hidden=false;editor.contentEditable='true';editor.classList.add('editor');editor.setAttribute('aria-multiline','true');}
    function command(name,value){editor.focus();document.execCommand(name,false,value);message.textContent='';}
    tools.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault();});
    tools.addEventListener('click',e=>{const button=e.target.closest('[data-command]');if(button)command(button.dataset.command);});
    document.getElementById('heading').onchange=e=>command('formatBlock',e.target.value);
    document.getElementById('link-button').onclick=()=>{const selection=window.getSelection();range=selection.rangeCount?selection.getRangeAt(0).cloneRange():null;document.getElementById('link-box').hidden=false;};
    document.getElementById('cancel-link').onclick=()=>{document.getElementById('link-box').hidden=true;};
    document.getElementById('add-link').onclick=()=>{const url=document.getElementById('link-url').value.trim();if(!/^(https?:[/][/]|mailto:)[^\\s\\x00-\\x20]+$/i.test(url)){error.textContent='Enter a valid https, http or email link.';return;}editor.focus();if(range){const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);}command('createLink',url);document.getElementById('link-box').hidden=true;error.textContent='';};
    editor.oninput=()=>{message.textContent='';error.textContent='';};
    editor.onpaste=e=>{if(!data.editing)return;e.preventDefault();const html=e.clipboardData.getData('text/html');command(html?'insertHTML':'insertText',html?clean(html):e.clipboardData.getData('text/plain'));};
    editor.onclick=e=>{const anchor=e.target.closest('a');if(anchor){e.preventDefault();if(!data.editing)send({type:'link',url:anchor.href});}};
    save.onclick=()=>{if(saving)return;const content=clean(editor.innerHTML);if(!editor.textContent.replace(/\\u00a0/g,' ').trim()){error.textContent='Please enter '+data.title+' content.';return;}if(content.length>200000){error.textContent='Content must be less than 200,000 characters.';return;}saving=true;editor.contentEditable='false';for(const control of tools.querySelectorAll('button,input,select'))control.disabled=true;save.disabled=true;save.textContent='Saving…';error.textContent='';message.textContent='';send({type:'save',content});};
    window.policySaved=function(result){saving=false;editor.contentEditable='true';for(const control of tools.querySelectorAll('button,input,select'))control.disabled=false;save.disabled=false;save.textContent='Save / Update';if(result.error)error.textContent=result.error;else{editor.innerHTML=clean(result.content);message.textContent=data.title+' saved successfully.';}};
  })();</script></body></html>`;
}

export default function LegalPolicyContent({ theme, content, title, editing = false, onSave, onOpenLink }: Props) {
  const view = useRef<WebView<object>>(null);
  const saving = useRef(false);
  const html = useMemo(() => documentHtml(content, title, editing, theme), [content, title, editing, theme]);
  return <WebView<object> ref={view} source={{ html }} style={{ flex: 1, backgroundColor: '#fafafd' }} originWhitelist={['*']} keyboardDisplayRequiresUserAction={false} onShouldStartLoadWithRequest={request => {
    if (request.url === 'about:blank') return true;
    if (/^(https?:[/][/]|mailto:)/i.test(request.url)) onOpenLink?.(request.url).catch(() => {});
    return false;
  }} onMessage={async event => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'link' && typeof data.url === 'string' && /^(https?:[/][/]|mailto:)/i.test(data.url)) { await onOpenLink?.(data.url); return; }
      if (data.type !== 'save' || !editing || !onSave || typeof data.content !== 'string' || saving.current) return;
      saving.current = true;
      let result;
      try { result = await onSave(data.content); } catch { result = { error: 'Unable to save. Please try again.' }; }
      const response = JSON.stringify(result);
      view.current?.injectJavaScript(`window.policySaved(${response});true;`);
    } catch { /* Ignore unrelated WebView messages. */ }
    finally { saving.current = false; }
  }} />;
}
