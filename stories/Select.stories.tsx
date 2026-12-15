import type { Meta, StoryObj } from '@storybook/react';
import { useState } from 'react';
import { Select } from '../components/ui/Select';

const meta: Meta<typeof Select> = {
  title: 'UI/Select',
  component: Select,
  tags: ['autodocs'],
  argTypes: {
    disabled: { control: 'boolean' },
  },
};

export default meta;
type Story = StoryObj<typeof Select>;

const OPTIONS = [
  { value: '', label: 'Select an option' },
  { value: 'a', label: 'Option A' },
  { value: 'b', label: 'Option B' },
  { value: 'c', label: 'Option C' },
];

export const Default: Story = {
  args: {
    value: '',
    onChange: () => {},
    options: OPTIONS,
  },
};

export const WithValue: Story = {
  args: {
    value: 'b',
    onChange: () => {},
    options: [
      { value: 'a', label: 'Option A' },
      { value: 'b', label: 'Option B (selected)' },
      { value: 'c', label: 'Option C' },
    ],
  },
};

export const Disabled: Story = {
  args: {
    disabled: true,
    value: 'a',
    onChange: () => {},
    options: [
      { value: 'a', label: 'Disabled Select' },
      { value: 'b', label: 'Option B' },
    ],
  },
};

// QNBS-v3 (#1397): a model-catalogue-sized searchable list, as in Settings → OpenRouter.
const CATALOGUE_GROUPS = [
  {
    label: 'Free models',
    options: Array.from({ length: 24 }, (_, i) => ({
      value: `free-${i}`,
      label: `Free model ${String(i + 1).padStart(2, '0')}`,
    })),
  },
  {
    label: 'Paid models',
    options: Array.from({ length: 60 }, (_, i) => ({
      value: `paid-${i}`,
      label: `Paid model ${String(i + 1).padStart(2, '0')}`,
    })),
  },
];

function CatalogueSelect() {
  const [value, setValue] = useState('free-0');
  return (
    <div className="max-w-[420px]">
      <Select
        value={value}
        onChange={setValue}
        groups={CATALOGUE_GROUPS}
        ariaLabel="Preferred model"
        searchable
        searchPlaceholder="Select or search a model"
      />
    </div>
  );
}

/** Desktop: a popover that opens on the side with room, up to 24rem tall. */
export const SearchableCatalogue: Story = {
  render: () => <CatalogueSelect />,
};

/** Phone width: the same list opens as a bottom sheet; a touch open does not focus the search field. */
export const SearchableCatalogueOnPhone: Story = {
  render: () => <CatalogueSelect />,
  globals: { viewport: { value: 'mobile2', isRotated: false } },
};
