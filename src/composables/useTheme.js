import { ref } from 'vue';

const KEY = 'theme';
const theme = ref('dark');

function readTheme() {
  try {
    const stored = localStorage.getItem(KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    /* ignore */
  }
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

function apply(value, persist = true) {
  theme.value = value;
  const root = document.documentElement;
  if (value === 'light') {
    root.setAttribute('data-theme', 'light');
  } else {
    root.removeAttribute('data-theme');
  }
  if (persist) {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      /* ignore */
    }
  }
}

export function initTheme() {
  apply(readTheme(), false);
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', (e) => {
      try {
        if (localStorage.getItem(KEY)) return;
      } catch {
        /* ignore */
      }
      apply(e.matches ? 'light' : 'dark', false);
    });
  }
}

export function toggleTheme() {
  apply(theme.value === 'dark' ? 'light' : 'dark');
}

export function useTheme() {
  return { theme, toggleTheme };
}
