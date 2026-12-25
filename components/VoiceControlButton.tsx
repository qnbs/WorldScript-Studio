import type { FC } from 'react';
import { useAppSelector } from '../app/hooks';
import { selectEnableVoiceSupport } from '../features/featureFlags/featureFlagsSlice';
import { useTranslation } from '../hooks/useTranslation';
import { useVoice } from '../hooks/useVoice';
import { Icon } from './ui/Icon';

/** Starts and stops voice commands on the phone; only with voice support switched on. */
export const VoiceControlButton: FC = () => {
  const { t } = useTranslation();
  const isEnabled = useAppSelector(selectEnableVoiceSupport);
  const { startListening, stopListening, isListening } = useVoice();
  if (!isEnabled) return null;
  return (
    <button
      type="button"
      id="voice-control-button"
      className={`sm:hidden p-2 ${isListening ? 'text-[var(--sc-danger-fg)]' : 'text-[var(--sc-text-secondary)]'} hover:text-[var(--sc-text-primary)]`}
      aria-label={t('voice.control')}
      aria-pressed={isListening}
      onClick={() => (isListening ? stopListening() : startListening())}
    >
      <Icon name="microphone" size="lg" aria-hidden />
    </button>
  );
};
