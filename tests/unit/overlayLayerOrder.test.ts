import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

/** Extra layers the elevated Modal adds on top of --sc-z-modal, see components/ui/Modal.tsx. */
const ELEVATED_MODAL_OFFSET = 10;

it('keeps the overlay layers in the order users rely on (#1415)', () => {
  const css = readFileSync('index.css', 'utf8');
  const layer = (name: string) => {
    const value = new RegExp(`--sc-z-${name}:\\s*(\\d+);`).exec(css)?.[1];
    if (value === undefined) throw new Error(`--sc-z-${name} is missing`);
    return Number(value);
  };
  // The palette shortcut works while a dialog is open, and the palette can itself open the elevated consent dialog.
  const order = [
    layer('docked'),
    layer('sticky'),
    layer('modal'),
    layer('command'),
    layer('modal') + ELEVATED_MODAL_OFFSET,
    layer('popover'),
    layer('toast'),
  ];
  expect(order).toEqual([...new Set(order)].sort((a, b) => a - b));
});
