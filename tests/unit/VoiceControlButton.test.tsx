import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VoiceControlButton } from '../../components/VoiceControlButton';

const mocks = vi.hoisted(() => ({
  isEnabled: true,
  isListening: false,
  startListening: vi.fn(),
  stopListening: vi.fn(),
}));
vi.mock('../../app/hooks', () => ({ useAppSelector: () => mocks.isEnabled }));
vi.mock('../../hooks/useVoice', () => ({ useVoice: () => mocks }));
vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

describe('VoiceControlButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(mocks, { isEnabled: true, isListening: false });
  });
  const button = () => screen.queryByRole('button', { name: 'voice.control' });

  it('is only there with voice support switched on', () => {
    mocks.isEnabled = false;
    render(<VoiceControlButton />);
    expect(button()).toBeNull();
  });

  it.each([
    [false, mocks.startListening, mocks.stopListening],
    [true, mocks.stopListening, mocks.startListening],
  ])('switches listening over (listening: %s)', (isListening, expected, other) => {
    mocks.isListening = isListening;
    render(<VoiceControlButton />);
    expect(button()).toHaveAttribute('aria-pressed', String(isListening));
    fireEvent.click(button() as HTMLElement);
    expect(expected).toHaveBeenCalledOnce();
    expect(other).not.toHaveBeenCalled();
  });
});
