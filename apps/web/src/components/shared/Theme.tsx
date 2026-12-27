import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';

const initial = () => {
  try { return localStorage.getItem('civictrack-theme') === 'dark'; } catch { return false; }
};

export const ThemeToggle = () => {
  const [dark, setDark] = useState(initial);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    try { localStorage.setItem('civictrack-theme', dark ? 'dark' : 'light'); } catch { /* preference not saved */ }
  }, [dark]);
  return (
    <button type="button" onClick={() => setDark(!dark)} aria-label={dark ? 'Use light theme' : 'Use dark theme'}
      className="grid size-11 cursor-pointer place-items-center rounded-control hover:bg-current/10">
      {dark ? <Sun aria-hidden className="size-5" /> : <Moon aria-hidden className="size-5" />}
    </button>
  );
};
