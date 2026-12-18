import { useText, LanguageProvider } from './language';
import { Activity, useState, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Workshop } from './workshop/ui';
import { Resonance } from './resonance/ui';
import { Research } from './research/Research';
import type { Incoming } from './shell';
import { version } from '../package.json';
function route() {
  return location.hash === '#workshop' || (!location.hash && /workshop\.html$/i.test(location.pathname));
}
function Kinetica() {
  const tr = useText();

  const [work, change] = useState(route);
  const [incoming, setIncoming] = useState<Incoming>();
  function deliver(item?: Incoming) {
    if (item && (item.space === 'workshop') !== route()) location.hash = item.space;
    setIncoming(item);
  }
  const [visited, setVisited] = useState({ lab: !work, studio: work });
  useEffect(() => {
    const navigate = () => {
      const w = route();
      change(w);
      setVisited((v) => ({ ...v, [w ? 'studio' : 'lab']: true }));
    };
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  useEffect(() => {
    document.title = 'KINETICA　' + (work ? tr('自由工坊') : tr('共振实验')) + ' · ' + version;
  }, [work, tr]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [work]);
  return (
    <>
      <Activity mode={work ? 'hidden' : 'visible'}>
        {visited.lab && <Resonance incoming={!work ? incoming : undefined} deliver={deliver} />}
      </Activity>
      <Activity mode={work ? 'visible' : 'hidden'}>
        {visited.studio && <Workshop incoming={work ? incoming : undefined} deliver={deliver} />}
      </Activity>
    </>
  );
}
function inResearch() {
  return location.hash === '#research' || (!location.hash && /research\.html$/i.test(location.pathname));
}
// Research opens in its own tab. Never start either creative workspace or its
// audio while answering, and keep their global styles out of the workbench.
const research = inResearch();
if (research) {
  document.getElementById('creator-style')!.remove();
  document.getElementById('research-style')!.removeAttribute('media');
}
window.addEventListener('hashchange', () => {
  if (inResearch() !== research) location.reload();
});
createRoot(document.getElementById('root')!).render(
  <LanguageProvider>{research ? <Research /> : <Kinetica />}</LanguageProvider>,
);
