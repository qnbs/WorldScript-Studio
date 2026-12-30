import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SectionIcon } from '../../components/ui/SectionIcon';
import { APP_SECTIONS } from '../../constants/sections';

describe('SectionIcon', () => {
  it('renders without throwing for every section', () => {
    const sections = Object.keys(APP_SECTIONS) as Array<keyof typeof APP_SECTIONS>;
    for (const section of sections) {
      expect(() => render(<SectionIcon section={section} />)).not.toThrow();
    }
  });

  it('applies aria-hidden for decorative icon', () => {
    const { container } = render(<SectionIcon section="characters" />);
    const badge = container.querySelector('[aria-hidden="true"]');
    expect(badge).toBeTruthy();
  });

  it('grows with its size', () => {
    const width = (size: 'xs' | 'xl') =>
      render(<SectionIcon section="outline" size={size} />)
        .container.querySelector('svg')
        ?.getAttribute('class');
    expect(width('xs')).toContain('w-4');
    expect(width('xl')).toContain('w-8');
  });

  it('shows every view in the same color and without a tinted square', () => {
    const looks = (Object.keys(APP_SECTIONS) as Array<keyof typeof APP_SECTIONS>).map((section) =>
      render(<SectionIcon section={section} />).container.firstElementChild?.getAttribute('class'),
    );
    expect(new Set(looks).size).toBe(1);
    expect(looks[0]).not.toMatch(/\bbg-/);
  });

  it('passes through custom className', () => {
    const { container } = render(<SectionIcon section="critic" className="my-custom-class" />);
    const badge = container.querySelector('[aria-hidden="true"]');
    expect(badge?.getAttribute('class')).toContain('my-custom-class');
  });

  it('renders an SVG inside the badge', () => {
    const { container } = render(<SectionIcon section="writer" />);
    const svg = container.querySelector('svg');
    expect(svg).toBeTruthy();
  });

  it('APP_SECTIONS covers all View values', () => {
    // Every section key must have a colorClass, textColor and icon
    for (const [, config] of Object.entries(APP_SECTIONS)) {
      expect(config.colorClass).toBeTruthy();
      expect(config.textColor).toBeTruthy();
      expect(config.icon).toBeDefined();
    }
  });
});
