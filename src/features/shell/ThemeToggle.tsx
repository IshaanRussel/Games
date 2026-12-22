/* Theme toggle — exact §5.4 behaviour. 40×40, top-right. Dark active →
   sun ("Switch to light mode"); light active → moon. Default dark; never
   reads prefers-color-scheme. 180 ms rotate+crossfade on swap. */
import { useState } from 'react';
import { Icon } from '../../ui/icons/Icon';
import './ThemeToggle.css';

function current(): 'dark' | 'light' {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<'dark' | 'light'>(current);

  const swap = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem('yn.theme', next);
    } catch {
      /* private mode */
    }
    setTheme(next);
  };

  return (
    <button
      type="button"
      className="ttoggle"
      onClick={swap}
      aria-label={
        theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
      }
    >
      <span className="tt-ic" data-theme={theme}>
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={20} />
      </span>
    </button>
  );
}

export default ThemeToggle;
