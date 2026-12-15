import { createRoot } from 'react-dom/client';
import { App } from './App';
import { bootData } from './store';
import './styles.css';

const root = createRoot(document.getElementById('root')!);

bootData()
  .then((data) => root.render(<App initial={data} />))
  .catch((e: Error) => {
    document.getElementById('root')!.innerHTML =
      `<div class="fatal"><h1>Storage unavailable</h1><p>${String(e?.message ?? e).replace(/</g, '&lt;')}</p>
       <p>Private browsing or blocked website data can prevent saving. Open the app in normal Safari/Chrome and try again.</p></div>`;
  });

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.search.includes('nosw')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
