// Palety kolorów (wybór zapamiętany na urządzeniu). Kolory są w styles.css: [data-palette="…"].

export interface Theme {
  id: string;
  name: string;
  /** kolor paska przeglądarki / statusu na telefonie */
  bar: string;
  /** próbki do wyboru: tło, karta, akcent, nagłówek */
  swatch: [string, string, string, string];
}

export const THEMES: Theme[] = [
  { id: 'szalwia', name: 'Szałwia', bar: '#ffffff', swatch: ['#f4f6f3', '#ffffff', '#1f7a52', '#ffffff'] },
  { id: 'ocean', name: 'Ocean', bar: '#ffffff', swatch: ['#f3f6fb', '#ffffff', '#2563eb', '#ffffff'] },
  { id: 'grafit', name: 'Grafit', bar: '#1c1f24', swatch: ['#f2f2f0', '#ffffff', '#1c1f24', '#1c1f24'] },
  { id: 'terakota', name: 'Terakota', bar: '#fbf8f4', swatch: ['#fbf8f4', '#ffffff', '#c2511f', '#fbf8f4'] },
  { id: 'noc', name: 'Noc', bar: '#14171c', swatch: ['#0f1216', '#1a1e24', '#3ddc97', '#14171c'] },
  { id: 'granat', name: 'Granat', bar: '#213459', swatch: ['#1d2e4f', '#283d66', '#74b3ff', '#213459'] },
];

const KEY = 'zakupownik-theme';
export const DEFAULT_THEME = 'szalwia';

export function loadTheme(): string {
  try {
    const t = localStorage.getItem(KEY);
    return THEMES.some((x) => x.id === t) ? t! : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(id: string, save = true) {
  const t = THEMES.find((x) => x.id === id) ?? THEMES[0];
  document.documentElement.dataset.palette = t.id;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bar);
  if (save)
    try {
      localStorage.setItem(KEY, t.id);
    } catch {
      /* trudno */
    }
}
