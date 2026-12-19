import React, { useEffect, useRef, useState } from 'react';
import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react';
import {
  ACCENT_PRESETS,
  type UiAccentPreset,
  type UiDensity,
  type UiStudioTheme,
  type UiThemeMode,
} from '../utils/studioPreferences';

interface ThemeCustomizerPopoverProps {
  themeMode: UiThemeMode;
  effectiveTheme: UiStudioTheme;
  accentPreset: UiAccentPreset;
  density?: UiDensity;
  onChangeThemeMode: (mode: UiThemeMode) => void;
  onChangeAccentPreset: (accent: UiAccentPreset) => void;
  onChangeDensity?: (density: UiDensity) => void;
  variant?: 'ribbon' | 'light-header';
}

export function ThemeCustomizerPopover({
  themeMode,
  effectiveTheme,
  accentPreset,
  density,
  onChangeThemeMode,
  onChangeAccentPreset,
  onChangeDensity,
  variant = 'ribbon',
}: ThemeCustomizerPopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const triggerIcon =
    themeMode === 'auto' ? (
      <Monitor className="w-4 h-4 text-[#C8FF2E]" />
    ) : effectiveTheme === 'obsidian' ? (
      <Sun className="w-4 h-4 text-[#C8FF2E]" />
    ) : (
      <Moon
        className={`w-4 h-4 ${variant === 'ribbon' ? 'text-[#C8FF2E]' : 'text-[#6D28D9]'}`}
      />
    );

  const triggerClass =
    variant === 'ribbon'
      ? 'inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-white/10 text-white hover:bg-white/20 transition'
      : 'inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#14121E]/25 bg-white text-[#14121E] hover:border-[var(--studio-accent)] transition';

  const modeOptions: Array<{ id: UiThemeMode; label: string; Icon: typeof Sun }> = [
    { id: 'pop', label: 'Light', Icon: Sun },
    { id: 'auto', label: 'Auto', Icon: Monitor },
    { id: 'obsidian', label: 'Obsidian', Icon: Moon },
  ];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Appearance settings: theme, accent color, and density"
        title={`Theme: ${themeMode === 'auto' ? `Auto (${effectiveTheme})` : effectiveTheme === 'obsidian' ? 'Obsidian Dark' : 'Light'}`}
        className={triggerClass}
      >
        {triggerIcon}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Appearance settings"
          className="absolute right-0 mt-2 w-64 rounded-2xl border border-[#14121E]/20 bg-white p-3.5 text-[#14121E] shadow-xl z-50 space-y-3.5"
        >
          {/* Theme Mode Segmented Control */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold text-[#5B586B] flex items-center justify-between">
              <span>Theme Mode</span>
              <span className="font-mono text-[10px]">
                {themeMode === 'auto'
                  ? `System · ${effectiveTheme === 'obsidian' ? 'Dark' : 'Light'}`
                  : effectiveTheme === 'obsidian'
                    ? 'Obsidian'
                    : 'Light'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#F5F2EB] p-1 border border-[#14121E]/10">
              {modeOptions.map(({ id, label, Icon }) => {
                const active = themeMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeThemeMode(id)}
                    className={`inline-flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-bold transition whitespace-nowrap ${
                      active
                        ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)] shadow-xs'
                        : 'text-[#5B586B] hover:text-[#14121E] hover:bg-white/70'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Accent Color Swatches */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#5B586B]">
              <Palette className="w-3.5 h-3.5" />
              <span>Accent Preset</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {ACCENT_PRESETS.map((preset) => {
                const active = accentPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={`${preset.label} accent color`}
                    title={preset.label}
                    onClick={() => onChangeAccentPreset(preset.id)}
                    style={{ backgroundColor: preset.swatchHex, color: preset.fgHex }}
                    className={`h-9 rounded-lg border transition flex items-center justify-center ${
                      active
                        ? 'border-[#14121E] ring-2 ring-offset-2 ring-[var(--studio-accent)] scale-[1.03]'
                        : 'border-black/20 hover:scale-105'
                    }`}
                  >
                    {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>
                );
              })}
            </div>
            <div className="text-[11px] font-medium text-[#5B586B]">
              Active: {ACCENT_PRESETS.find((p) => p.id === accentPreset)?.label ?? 'Violet'}
            </div>
          </div>

          {/* Optional Density Switch inside Workspace */}
          {density && onChangeDensity && (
            <div className="space-y-1.5 pt-2.5 border-t border-[#14121E]/10">
              <div className="text-[11px] font-bold text-[#5B586B]">Layout Density</div>
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F5F2EB] p-1 border border-[#14121E]/10">
                {(['comfortable', 'compact'] as const).map((opt) => {
                  const active = density === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeDensity(opt)}
                      className={`rounded-lg py-1.5 text-[11px] font-bold capitalize transition whitespace-nowrap ${
                        active
                          ? 'bg-[var(--studio-accent)] text-[var(--studio-accent-fg)] shadow-xs'
                          : 'text-[#5B586B] hover:text-[#14121E] hover:bg-white/70'
                      }`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
