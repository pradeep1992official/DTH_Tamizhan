import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { ChevronDown } from '../../lib/icons';

const mobileQuery = '(max-width: 800px)';
function subscribeToViewport(onChange: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
const isMobileViewport = () => window.matchMedia(mobileQuery).matches;
const serverViewport = () => false;

export function HomeServiceCard({ id, title, description, icon, children }: { id: string; title: string; description: string; icon: ReactNode; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const mobile = useSyncExternalStore(subscribeToViewport, isMobileViewport, serverViewport);
  const open = !mobile || expanded;
  return <article className="home-task-card home-task-disclosure" data-expanded={open} onKeyDown={event => { if (mobile && event.key === 'Escape') setExpanded(false); }}>
    <h3>{mobile ? <button type="button" className="home-task-toggle" aria-expanded={open} aria-controls={`${id}-content`} onClick={() => setExpanded(!expanded)}>{icon}<span>{title}</span><ChevronDown size={18} className="home-task-chevron" aria-hidden="true" /></button> : <span className="home-task-toggle">{icon}<span>{title}</span></span>}</h3>
    <p>{description}</p>
    <div id={`${id}-content`} className="home-task-expanded" hidden={!open}>{children}</div>
  </article>;
}
