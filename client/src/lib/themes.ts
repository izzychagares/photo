import type { Theme } from './api'

/** Picker labels and swatches; the colours themselves live in index.css (`:root[data-theme=…]`). */
export const THEME_INFO: Record<Theme, { label: string; emoji: string; swatch: [string, string, string] }> = {
  butter: { label: 'Butter', emoji: '🧈', swatch: ['#fff1b8', '#ffdbe9', '#ff4f9a'] },
  lilac: { label: 'Lilac', emoji: '💜', swatch: ['#ece4ff', '#ffe0f4', '#8b5cf6'] },
  matcha: { label: 'Matcha', emoji: '🍵', swatch: ['#eaf5d3', '#ddf0e2', '#2f8a4e'] },
  peach: { label: 'Peach', emoji: '🍑', swatch: ['#ffe9d6', '#ffe0e0', '#f2622e'] },
  ocean: { label: 'Ocean', emoji: '🌊', swatch: ['#dcf2ff', '#e3e8ff', '#1877d2'] },
  cherry: { label: 'Cherry', emoji: '🍒', swatch: ['#ffe3e8', '#ffd6de', '#d61f4b'] },
}

export function applyTheme(theme: Theme | undefined) {
  const root = document.documentElement
  if (theme && theme !== 'butter') root.dataset.theme = theme
  else delete root.dataset.theme
}
