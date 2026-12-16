// QNBS-v3 (#1393 rule): a touch tap never asks for typing; a key press or a mouse click does.
import { fireEvent } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { lastInputExpectsTyping, trackInputModality } from '../../../components/ui/inputModality';

let uninstall: () => void = () => {};

beforeEach(() => {
  uninstall = trackInputModality(document);
});

afterEach(() => {
  uninstall();
});

describe('input modality', () => {
  it('expects no typing before any interaction', () => {
    expect(lastInputExpectsTyping()).toBe(false);
  });

  it.each([
    ['touch', false],
    ['pen', false],
    ['mouse', true],
  ])('a %s tap -> expects typing: %s', (pointerType, expected) => {
    fireEvent.pointerDown(document.body, { pointerType });
    expect(lastInputExpectsTyping()).toBe(expected);
  });

  it('a key press after a touch expects typing, and a later touch does not', () => {
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(lastInputExpectsTyping()).toBe(true);
    fireEvent.pointerDown(document.body, { pointerType: 'touch' });
    expect(lastInputExpectsTyping()).toBe(false);
  });

  it('stops listening and forgets the last input once uninstalled', () => {
    fireEvent.pointerDown(document.body, { pointerType: 'mouse' });
    uninstall();
    expect(lastInputExpectsTyping()).toBe(false);
    fireEvent.pointerDown(document.body, { pointerType: 'mouse' });
    expect(lastInputExpectsTyping()).toBe(false);
  });
});
