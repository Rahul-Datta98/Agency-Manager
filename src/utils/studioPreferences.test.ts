import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  ACCENT_PRESETS,
  coerceUiAccentPreset,
  coerceUiDensity,
  coerceUiTheme,
  coerceUiThemeMode,
  computeReconnectJitterMs,
  getRoleRibbonBorderClass,
  HIDDEN_TAB_PAUSE_DELAY_MS,
  resolveEffectiveTheme,
} from './studioPreferences';

describe('studioPreferences', () => {
  it('coerces UI theme, mode, accent preset, and density safely with sensible defaults', () => {
    assert.equal(coerceUiTheme('obsidian'), 'obsidian');
    assert.equal(coerceUiTheme('unknown'), 'pop');
    assert.equal(coerceUiTheme(null), 'pop');
    assert.equal(coerceUiThemeMode('auto'), 'auto');
    assert.equal(coerceUiThemeMode('obsidian'), 'obsidian');
    assert.equal(coerceUiThemeMode('pop'), 'pop');
    assert.equal(coerceUiThemeMode('bad'), 'pop');
    assert.equal(coerceUiAccentPreset('lime'), 'lime');
    assert.equal(coerceUiAccentPreset('teal'), 'teal');
    assert.equal(coerceUiAccentPreset('rose'), 'rose');
    assert.equal(coerceUiAccentPreset('cobalt'), 'cobalt');
    assert.equal(coerceUiAccentPreset('invalid'), 'violet');
    assert.equal(coerceUiDensity('compact'), 'compact');
    assert.equal(coerceUiDensity('other'), 'comfortable');
  });

  it('resolves Auto mode against the device color scheme preference', () => {
    assert.equal(resolveEffectiveTheme('auto', true), 'obsidian');
    assert.equal(resolveEffectiveTheme('auto', false), 'pop');
    assert.equal(resolveEffectiveTheme('obsidian', false), 'obsidian');
    assert.equal(resolveEffectiveTheme('pop', true), 'pop');
    assert.equal(ACCENT_PRESETS.length, 5);
    const lime = ACCENT_PRESETS.find((p) => p.id === 'lime');
    assert.equal(lime?.fgHex, '#14121E');
  });

  it('returns distinct subtle role ribbon borders for owner, employee, and client', () => {
    const owner = getRoleRibbonBorderClass('owner');
    const emp = getRoleRibbonBorderClass('creative_media');
    const client = getRoleRibbonBorderClass('client_viewer');
    assert.ok(owner.includes('#C8FF2E'));
    assert.ok(emp.includes('#0D9488'));
    assert.ok(client !== owner && client !== emp);
  });

  it('bounds reconnect jitter cleanly between 150ms and 650ms for 80-user office bursts', () => {
    assert.equal(HIDDEN_TAB_PAUSE_DELAY_MS, 45_000);
    assert.equal(computeReconnectJitterMs(0), 150);
    assert.equal(computeReconnectJitterMs(1), 650);
    assert.equal(computeReconnectJitterMs(0.5), 400);
    assert.equal(computeReconnectJitterMs(-5), 150);
    assert.equal(computeReconnectJitterMs(99), 650);
  });
});
