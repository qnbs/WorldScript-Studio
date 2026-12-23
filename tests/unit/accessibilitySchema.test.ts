import { describe, expect, it } from 'vitest';
import {
  accessibilityPresetDefaults,
  DEFAULT_NORMALIZED_ACCESSIBILITY,
  normalizeAccessibilitySettings,
} from '../../features/settings/accessibilitySchema';

describe('accessibilitySchema', () => {
  it('fills defaults for empty input', () => {
    const a = normalizeAccessibilitySettings({});
    expect(a.presetId).toBe('custom');
    expect(a.liveRegionVerbosity).toBe('normal');
    expect(a.comfortableTargets).toBe(false);
    expect(a.focusIndicators).toBe(true);
    // QNBS-v3 (#332/D4): manual reduced-transparency toggle defaults off — must not silently change anyone's visual design on upgrade.
    expect(a.reducedTransparency).toBe(false);
  });

  it('preserves an explicitly persisted reducedTransparency value over the default', () => {
    const a = normalizeAccessibilitySettings({ reducedTransparency: true });
    expect(a.reducedTransparency).toBe(true);
  });

  it('motor preset enables comfortable targets and large text', () => {
    const a = accessibilityPresetDefaults('motor');
    expect(a.presetId).toBe('motor');
    expect(a.largeText).toBe(true);
    expect(a.comfortableTargets).toBe(true);
    expect(a.focusIndicators).toBe(true);
  });

  it('screen reader preset uses verbose announcements', () => {
    const a = accessibilityPresetDefaults('screenReader');
    expect(a.screenReader).toBe(true);
    expect(a.liveRegionVerbosity).toBe('verbose');
  });

  it.each([
    ['an unknown colour vision mode', { colorBlindMode: 'achromatopsia' }],
    ['an unknown preset', { presetId: 'dyslexia' }],
    ['an unknown verbosity', { liveRegionVerbosity: 'silent' }],
    ['a switch stored as text', { reducedMotion: 'yes' }],
    ['a missing value', { comfortableTargets: undefined }],
    ['several unreadable values', { colorBlindMode: 7, presetId: null, screenReader: 1 }],
  ])('keeps every other choice next to %s', (_name, unreadable) => {
    const chosen = { highContrast: true, largeText: true, focusIndicators: false };
    expect(normalizeAccessibilitySettings({ ...chosen, ...unreadable })).toEqual({
      ...DEFAULT_NORMALIZED_ACCESSIBILITY,
      ...chosen,
    });
  });

  it.each([null, undefined, 'highContrast', 42, []])('returns the defaults for %j', (input) => {
    expect(normalizeAccessibilitySettings(input)).toEqual(DEFAULT_NORMALIZED_ACCESSIBILITY);
  });

  it.each(['none', 'protanopia', 'deuteranopia', 'tritanopia'])('accepts the mode %s', (mode) => {
    expect(normalizeAccessibilitySettings({ colorBlindMode: mode }).colorBlindMode).toBe(mode);
  });

  it('low vision preset raises contrast and text size', () => {
    expect(accessibilityPresetDefaults('lowVision')).toEqual({
      ...DEFAULT_NORMALIZED_ACCESSIBILITY,
      presetId: 'lowVision',
      highContrast: true,
      largeText: true,
    });
  });

  it('cognitive preset reduces motion and announcements', () => {
    expect(accessibilityPresetDefaults('cognitive')).toEqual({
      ...DEFAULT_NORMALIZED_ACCESSIBILITY,
      presetId: 'cognitive',
      reducedMotion: true,
      liveRegionVerbosity: 'minimal',
    });
  });
});
