import type { Meta, StoryObj } from '@storybook/react';
import type React from 'react';
import { useState } from 'react';
import { LanguageSelector } from '../components/ui/LanguageSelector';
import { I18nContext, type Language } from '../contexts/I18nContext';

// Language names resolve to their keys here; the endonyms come from the locale catalogue itself.
const LABELS: Record<string, string> = {
  'portal.language.groupLabel': 'Welcome screen language',
  'portal.language.searchPlaceholder': 'Search languages...',
  'common.noResults': 'No results',
};
const translate = <T = string>(key: string): T => (LABELS[key] ?? key) as unknown as T;

const I18nMockProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <I18nContext.Provider
    value={{
      language: 'en',
      setLanguage: () => {},
      t: translate,
      isReady: true,
      dir: 'ltr',
      getPluralCategory: () => 'other',
      formatNumber: (v) => v.toString(),
      formatRelativeTime: (v, u) => `${v} ${u}`,
      getCollator: () => new Intl.Collator('en'),
      formatList: (items) => items.join(', '),
      formatDisplayName: (v) => v,
      countWords: (text) => text.trim().split(/\s+/).filter(Boolean).length,
    }}
  >
    {children}
  </I18nContext.Provider>
);

function Playground({ variant }: { variant: 'compact' | 'full' }) {
  const [value, setValue] = useState<Language>('en');
  return (
    <I18nMockProvider>
      <div className={variant === 'compact' ? 'flex justify-end p-4' : 'max-w-sm p-4'}>
        <LanguageSelector value={value} onChange={setValue} variant={variant} />
      </div>
    </I18nMockProvider>
  );
}

/**
 * #1397: the language selector on the shared selection contract: a measured popover portalled to
 * <body> on wide screens, a bottom sheet on phones, no search focus after a touch open.
 */
const meta: Meta<typeof Playground> = {
  title: 'UI/LanguageSelector',
  component: Playground,
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof Playground>;

export const Full: Story = { args: { variant: 'full' } };

export const CompactHeader: Story = { args: { variant: 'compact' } };

export const OnPhone: Story = {
  args: { variant: 'full' },
  globals: { viewport: { value: 'mobile2', isRotated: false } },
};
