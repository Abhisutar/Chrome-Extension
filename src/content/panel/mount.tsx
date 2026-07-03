import { createRoot } from 'react-dom/client';
import { PANEL_HOST_ID } from '@/shared/constants';
import css from '../styles.css?inline';
import { Panel } from './Panel';

/**
 * Mounts the panel inside a closed shadow root so the page's styles cannot
 * leak in and ours cannot leak out. CSS is compiled by Tailwind at build
 * time and injected as an inline <style> — no web-accessible resources needed.
 */
export function mountPanel(): void {
  if (document.getElementById(PANEL_HOST_ID)) return;

  const host = document.createElement('div');
  host.id = PANEL_HOST_ID;
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = css;
  shadow.appendChild(style);

  const container = document.createElement('div');
  shadow.appendChild(container);

  createRoot(container).render(<Panel />);
}
