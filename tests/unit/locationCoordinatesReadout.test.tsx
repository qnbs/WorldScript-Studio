import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LocationCoordinatesReadout } from '../../components/world/LocationCoordinatesReadout';
import { formatDegrees } from '../../features/worldAtlas/locationCoordinates';
import arWorlds from '../../locales/ar/worlds.json';
import deWorlds from '../../locales/de/worlds.json';
import enWorlds from '../../locales/en/worlds.json';

const bundles: Record<string, Record<string, string>> = {
  ar: arWorlds,
  de: deWorlds,
  en: enWorlds,
};
const current = vi.hoisted(() => ({ language: 'en' }));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => bundles[current.language]?.[key] ?? key,
    language: current.language,
  }),
}));

beforeEach(() => {
  current.language = 'en';
});

describe('formatDegrees', () => {
  it('uses the decimal sign of the language and keeps up to six decimals', () => {
    expect(formatDegrees(52.52, 'en')).toBe('52.52°');
    expect(formatDegrees(-13.405, 'de')).toBe('-13,405°');
    expect(formatDegrees(52.123456, 'de')).toBe('52,123456°');
    expect(formatDegrees(52.52, 'fa')).toBe('۵۲٫۵۲°');
  });

  it('shows zero without a minus sign', () => {
    expect(formatDegrees(0, 'en')).toBe('0°');
    expect(formatDegrees(-0, 'en')).toBe('0°');
  });
});

describe('LocationCoordinatesReadout', () => {
  it('names latitude and longitude in the language of the writer', () => {
    current.language = 'de';
    render(<LocationCoordinatesReadout coordinates={{ lat: 52.52, lng: -13.405 }} />);
    const terms = screen.getAllByRole('term').map((el) => el.textContent);
    const values = screen.getAllByRole('definition').map((el) => el.textContent);
    expect(terms).toEqual(['Breitengrad', 'Längengrad']);
    expect(values).toEqual(['52,52°', '-13,405°']);
  });

  it('isolates the number from right-to-left text', () => {
    current.language = 'ar';
    render(<LocationCoordinatesReadout coordinates={{ lat: 1, lng: -2 }} />);
    for (const value of screen.getAllByRole('definition')) {
      expect(value.querySelector('bdi')).not.toBeNull();
    }
  });

  it('treats zero as a real position', () => {
    render(<LocationCoordinatesReadout coordinates={{ lat: 0, lng: 0 }} />);
    expect(screen.getAllByText('0°')).toHaveLength(2);
  });

  it('says when a place has no position', () => {
    render(<LocationCoordinatesReadout coordinates={undefined} />);
    expect(screen.getByText('Unplaced')).toBeVisible();
    expect(screen.queryByRole('term')).toBeNull();
  });

  it('says that values outside the bounds were kept', () => {
    render(<LocationCoordinatesReadout coordinates={{ lat: 120, lng: 10 }} />);
    expect(screen.getByRole('note')).toHaveTextContent('were kept unchanged');
    expect(screen.queryByRole('term')).toBeNull();
  });
});
