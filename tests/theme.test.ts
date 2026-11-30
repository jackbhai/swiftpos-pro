import { describe, it, expect, beforeEach } from 'vitest';
import { applyTheme, THEME_ORDER, THEME_META, isThemeId, type ThemeId } from '@/store/settings';

/**
 * Theme pass (2026-11-30) — kul 4 themes: AMOLED Black, Midnight,
 * Day Light, Warm. Har rang CSS tokens se aata hai; applyTheme sirf
 * dataset.theme badalta hai. Ye tests usi bandobast ko pakadte hain.
 */

const base = { accent: 'cyan', density: 'normal', fontScale: 1 } as any;

beforeEach(() => {
  document.head.innerHTML = '<meta name="theme-color" content="">';
  delete document.documentElement.dataset.theme;
});

describe('4 themes ka bandobast', () => {
  it('kul 4 themes, sahi order me', () => {
    expect(THEME_ORDER).toEqual(['amoled', 'midnight', 'light', 'warm']);
  });

  it('har theme ka meta pura hai (label, themeColor, preview rang)', () => {
    for (const t of THEME_ORDER) {
      const m = THEME_META[t];
      expect(m.label.length).toBeGreaterThan(2);
      expect(m.themeColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(m.bg).toMatch(/^#[0-9a-f]{6}$/i);
      expect(m.surface).toMatch(/^#[0-9a-f]{6}$/i);
      expect(m.ink).toMatch(/^#[0-9a-f]{6}$/i);
    }
    expect(THEME_META.amoled.label).toContain('AMOLED');
    expect(THEME_META.midnight.label).toContain('Midnight');
    expect(THEME_META.light.label).toContain('Day Light');
    expect(THEME_META.warm.label).toContain('Warm');
  });

  it('isThemeId sirf chaaron ko manta hai', () => {
    for (const t of THEME_ORDER) expect(isThemeId(t)).toBe(true);
    expect(isThemeId('dark')).toBe(false);
    expect(isThemeId('')).toBe(false);
    expect(isThemeId(undefined)).toBe(false);
    expect(isThemeId(null)).toBe(false);
  });

  it.each(THEME_ORDER)('applyTheme(%s) dataset + meta sahi lagata hai', (t: ThemeId) => {
    applyTheme({ ...base, theme: t });
    expect(document.documentElement.dataset.theme).toBe(t);
    const meta = document.querySelector('meta[name=theme-color]');
    expect(meta?.getAttribute('content')).toBe(THEME_META[t].themeColor);
  });

  it('galat/purani theme value par amoled fallback (data kabhi atakta nahi)', () => {
    applyTheme({ ...base, theme: 'dark' as any });
    expect(document.documentElement.dataset.theme).toBe('amoled');
    applyTheme({ ...base, theme: undefined as any });
    expect(document.documentElement.dataset.theme).toBe('amoled');
  });
});
