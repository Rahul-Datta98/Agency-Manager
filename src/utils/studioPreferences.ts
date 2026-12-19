import type { WorkspaceRoleType } from '../types/erp';

export type UiStudioTheme = 'pop' | 'obsidian';
export type UiThemeMode = 'auto' | 'pop' | 'obsidian';
export type UiDensity = 'comfortable' | 'compact';
export type UiAccentPreset = 'violet' | 'lime' | 'teal' | 'rose' | 'cobalt';

export const UI_THEME_STORAGE_KEY = 'desimuchads_ui_theme_v1';
export const UI_DENSITY_STORAGE_KEY = 'desimuchads_ui_density_v1';
export const UI_ACCENT_STORAGE_KEY = 'desimuchads_ui_accent_v1';

export const HIDDEN_TAB_PAUSE_DELAY_MS = 45_000;

export interface AccentPresetMeta {
  id: UiAccentPreset;
  label: string;
  swatchHex: string;
  /** WCAG AA+ foreground color when used on top of swatchHex */
  fgHex: string;
}

export const ACCENT_PRESETS: readonly AccentPresetMeta[] = [
  { id: 'violet', label: 'Violet', swatchHex: '#7C3AED', fgHex: '#FFFFFF' },
  { id: 'lime', label: 'Electric Lime', swatchHex: '#C8FF2E', fgHex: '#14121E' },
  { id: 'teal', label: 'Teal', swatchHex: '#0F766E', fgHex: '#FFFFFF' },
  { id: 'rose', label: 'Rose', swatchHex: '#BE123C', fgHex: '#FFFFFF' },
  { id: 'cobalt', label: 'Cobalt', swatchHex: '#1D4ED8', fgHex: '#FFFFFF' },
] as const;

export function coerceUiTheme(raw: unknown): UiStudioTheme {
  return raw === 'obsidian' ? 'obsidian' : 'pop';
}

export function coerceUiThemeMode(raw: unknown): UiThemeMode {
  if (raw === 'obsidian' || raw === 'pop' || raw === 'auto') return raw;
  return 'pop';
}

export function resolveEffectiveTheme(mode: UiThemeMode, systemPrefersDark: boolean): UiStudioTheme {
  if (mode === 'auto') return systemPrefersDark ? 'obsidian' : 'pop';
  return mode;
}

export function coerceUiAccentPreset(raw: unknown): UiAccentPreset {
  if (raw === 'violet' || raw === 'lime' || raw === 'teal' || raw === 'rose' || raw === 'cobalt') {
    return raw;
  }
  return 'violet';
}

export function coerceUiDensity(raw: unknown): UiDensity {
  return raw === 'compact' ? 'compact' : 'comfortable';
}

export function getRoleRibbonBorderClass(role: WorkspaceRoleType): string {
  if (role === 'client_viewer') return 'border-b-2 border-[#94A3B8]/60';
  if (role === 'owner') return 'border-b-2 border-[#C8FF2E]';
  return 'border-b-2 border-[#0D9488]';
}

/**
 * Computes a small deterministic/bounded jitter delay so up to 80 office browsers
 * returning to the tab at the same moment never fire a thundering-herd reconnect burst.
 */
export function computeReconnectJitterMs(seedRandom = Math.random()): number {
  const safe = Number.isFinite(seedRandom) ? Math.min(1, Math.max(0, seedRandom)) : 0.5;
  return Math.round(150 + safe * 500);
}
