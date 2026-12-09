import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';

const WEB_ROOT = resolve(import.meta.dirname, '..');
const STYLE_PATH = join(WEB_ROOT, 'src', 'style.css');
const PKG_PATH = join(WEB_ROOT, 'package.json');
const FONTS_DIR = join(WEB_ROOT, 'public', 'fonts');

function parseCssVar(css, name) {
  const m = css.match(new RegExp(`${name}\\s*:\\s*(#[0-9A-Fa-f]{6})`));
  return m ? m[1] : null;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const l1 = luminance(hexA);
  const l2 = luminance(hexB);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

function listVueFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listVueFiles(full));
    else if (entry.name.endsWith('.vue')) out.push(full);
  }
  return out;
}

describe('Look and flow quality guards', () => {
  it('meets contrast minimums for blue/pink shades, muted text, and sidebar focus ring', () => {
    const css = readFileSync(STYLE_PATH, 'utf8');
    const ink = parseCssVar(css, '--color-ink');
    const inkHover = parseCssVar(css, '--color-ink-hover');
    const inkActive = parseCssVar(css, '--color-ink-active');
    const textMuted = parseCssVar(css, '--color-text-muted');
    const sidebarFocus = parseCssVar(css, '--color-sidebar-focus');
    const download = parseCssVar(css, '--color-download');
    const downloadHover = parseCssVar(css, '--color-download-hover');
    const downloadPress = parseCssVar(css, '--color-download-press');

    expect(contrastRatio('#FFFFFF', ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', inkHover)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', inkActive)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(textMuted, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(sidebarFocus, ink)).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio('#FFFFFF', download)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', downloadHover)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', downloadPress)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps translucent white text at /90 or more (below that it drops under 4.5:1 on the blue)', () => {
    for (const file of listVueFiles(join(WEB_ROOT, 'src'))) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/text-white\/[1-8]\d/);
    }
  });

  it('bundles IBM Plex Sans Thai woff2 fonts with OFL.txt and defines prefers-reduced-motion', () => {
    const css = readFileSync(STYLE_PATH, 'utf8');
    expect(existsSync(join(FONTS_DIR, 'OFL.txt'))).toBe(true);
    for (const file of [
      'IBMPlexSansThai-Regular.woff2',
      'IBMPlexSansThai-Medium.woff2',
      'IBMPlexSansThai-SemiBold.woff2',
    ]) {
      expect(existsSync(join(FONTS_DIR, file))).toBe(true);
      expect(css).toContain(file);
    }
    expect(css).toContain('prefers-reduced-motion');
  });

  it('has no preline dependency in package.json', () => {
    const pkg = JSON.parse(readFileSync(PKG_PATH, 'utf8'));
    const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    expect(Object.keys(allDeps).some((k) => k.includes('preline'))).toBe(false);
  });

  it('has no forbidden symbols, arrows in buttons, uppercase classes, or แดชบอร์ด labels in templates, and labels icon-only buttons', () => {
    const files = listVueFiles(join(WEB_ROOT, 'src'));
    for (const file of files) {
      const src = readFileSync(file, 'utf8');
      const tpl = src.match(/<template>([\s\S]*)<\/template>/)?.[1] || '';
      expect(tpl, `${file} should not contain ✓ ▾ ×`).not.toMatch(/[✓▾×]/);
      expect(tpl, `${file} should not contain uppercase class`).not.toMatch(/\buppercase\b/);
      expect(tpl, `${file} should not contain แดชบอร์ด`).not.toContain('แดชบอร์ด');
      const buttons = [...tpl.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
      for (const [, attrs, inner] of buttons) {
        expect(inner, `${file} button should not contain →`).not.toContain('→');
        const textOnly = inner.replace(/<[^>]+>/g, '').replace(/\{\{[\s\S]*?\}\}/g, 'x').trim();
        if (!textOnly) {
          expect(attrs, `${file} icon-only button must have aria-label`).toMatch(/aria-label=/);
        }
      }
    }
  });
});
