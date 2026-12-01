import { useState, type ReactNode } from 'react';
import { ChevronDown } from '../../lib/icons';

export function HomeServiceCard({ id, title, description, icon, children }: { id: string; title: string; description: string; icon: ReactNode; children: ReactNode }) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const open = pinned || hovered;
  return <article className="home-task-card home-task-disclosure" data-expanded={open} onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }} onPointerLeave={() => setHovered(false)} onKeyDown={event => { if (event.key === 'Escape') { setPinned(false); setHovered(false); } }}>
    <h3><button type="button" className="home-task-toggle" aria-expanded={open} aria-controls={`${id}-content`} onClick={() => { setPinned(!pinned); setHovered(false); }}>{icon}<span>{title}</span><ChevronDown size={18} className="home-task-chevron" aria-hidden="true" /></button></h3>
    <p>{description}</p>
    <div id={`${id}-content`} className="home-task-expanded" hidden={!open}>{children}</div>
  </article>;
}
