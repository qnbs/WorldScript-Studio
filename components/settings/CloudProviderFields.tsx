import type { FC } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
// QNBS-v3: use the shared Grok catalog so the selector matches supported provider IDs.
import { GROK_MODEL_OPTIONS } from '../../services/ai/cloudModelCatalog';
import { storageService } from '../../services/storageService';
import type { AdvancedAiSettings } from '../../types';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Spinner } from '../ui/Spinner';

// QNBS-v3 (#1439): the OpenAI-compatible and Grok blocks of AiProviderCard plus the key draft they share, extracted unchanged so the card's render body stays reviewable.

/** An unsaved API-key input for one cloud provider, loaded once from encrypted storage. */
export interface StoredApiKeyDraft {
  value: string;
  setValue: (value: string) => void;
  isSaving: boolean;
  /** Saves the trimmed key, or clears the stored key when the input is blank. */
  save: () => Promise<void>;
}

/**
 * The draft lives in the card, not in a provider block, so unsaved input survives a provider
 * switch (the card no longer remounts per provider).
 */
export function useStoredApiKeyDraft(provider: string): StoredApiKeyDraft {
  const [value, setValueState] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // QNBS-v3 (#1452): dirty/mount guards prevent a slow getApiKey() lookup from overwriting user input or writing after provider switch/unmount.
  const dirtyRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const setValue = useCallback((next: string) => {
    dirtyRef.current = true;
    setValueState(next);
  }, []);

  useEffect(() => {
    let cancelled = false;
    dirtyRef.current = false;
    storageService
      .getApiKey(provider)
      .then((k) => {
        if (!cancelled && !dirtyRef.current) setValueState(k ?? '');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [provider]);

  // QNBS-v3: save/clear via storageService, matching every other provider's key persistence.
  const save = useCallback(async () => {
    setIsSaving(true);
    try {
      if (value.trim()) {
        await storageService.saveApiKey(provider, value.trim());
      } else {
        await storageService.clearApiKey(provider);
      }
    } finally {
      if (isMountedRef.current) setIsSaving(false);
    }
  }, [provider, value]);

  return { value, setValue, isSaving, save };
}

/** Example base URLs for the placeholder: data, not copy, so they stay out of translation. */
const OPENAI_COMPAT_URL_EXAMPLES = {
  openai: 'https://api.openai.com',
  openrouter: 'https://openrouter.ai/api',
};

interface CloudProviderFieldsProps {
  apiKey: StoredApiKeyDraft;
  advancedAi: AdvancedAiSettings;
}

export const OpenAiProviderFields: FC<
  CloudProviderFieldsProps & { onAdvancedAiPatch: (patch: Partial<AdvancedAiSettings>) => void }
> = ({ apiKey, advancedAi, onAdvancedAiPatch }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <label
        htmlFor="openai-api-key"
        className="text-sm font-medium text-[var(--sc-text-secondary)] block"
      >
        {t('settings.ai.openaiKey')}
      </label>
      <div className="flex gap-2">
        <Input
          id="openai-api-key"
          type="password"
          placeholder="sk-..."
          value={apiKey.value}
          onChange={(e) => apiKey.setValue(e.target.value)}
          className="flex-1 font-mono text-sm"
        />
        <Button onClick={apiKey.save} disabled={apiKey.isSaving} variant="secondary">
          {apiKey.isSaving ? (
            <Spinner className="w-4 h-4" label={t('common.saving')} />
          ) : (
            t('settings.ai.save')
          )}
        </Button>
      </div>
      <p className="text-xs text-[var(--sc-text-muted)]">{t('settings.ai.keysEncrypted')}</p>
      {/* QNBS-v3: OpenRouter/Groq nutzen denselben Key-Slot + Root-URL — vermeidet Provider-Enum-Explosion. */}
      <label
        htmlFor="openai-compat-base-url"
        className="text-sm font-medium text-[var(--sc-text-secondary)] block"
      >
        {t('settings.ai.openAiCompatUrl')}
      </label>
      <Input
        id="openai-compat-base-url"
        placeholder={t('settings.ai.openAiCompatUrlPlaceholder', OPENAI_COMPAT_URL_EXAMPLES)}
        value={advancedAi.openAiCompatibleBaseUrl}
        onChange={(e) => onAdvancedAiPatch({ openAiCompatibleBaseUrl: e.target.value })}
        className="font-mono text-sm"
      />
      <p className="text-xs text-[var(--sc-text-muted)]">{t('settings.ai.openAiCompatHint')}</p>
      <label
        htmlFor="openai-site-url"
        className="text-sm font-medium text-[var(--sc-text-secondary)] block"
      >
        {t('settings.ai.openAiSiteUrl')}
      </label>
      <Input
        id="openai-site-url"
        placeholder="https://…"
        value={advancedAi.openAiSiteUrl}
        onChange={(e) => onAdvancedAiPatch({ openAiSiteUrl: e.target.value })}
        className="font-mono text-sm"
      />
      <label
        htmlFor="openai-site-title"
        className="text-sm font-medium text-[var(--sc-text-secondary)] block"
      >
        {t('settings.ai.openAiSiteTitle')}
      </label>
      <Input
        id="openai-site-title"
        placeholder={t('settings.ai.openAiSiteTitlePlaceholder')}
        value={advancedAi.openAiSiteTitle}
        onChange={(e) => onAdvancedAiPatch({ openAiSiteTitle: e.target.value })}
        className="text-sm"
      />
    </div>
  );
};

export const GrokProviderFields: FC<
  CloudProviderFieldsProps & { onModelSelect?: ((model: string) => void) | undefined }
> = ({ apiKey, advancedAi, onModelSelect }) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <label
        htmlFor="grok-api-key"
        className="text-sm font-medium text-[var(--sc-text-secondary)] block"
      >
        {t('settings.ai.grokKey')}
      </label>
      <div className="flex gap-2">
        <Input
          id="grok-api-key"
          type="password"
          placeholder="xai-..."
          value={apiKey.value}
          onChange={(e) => apiKey.setValue(e.target.value)}
          className="flex-1 font-mono text-sm"
        />
        <Button onClick={apiKey.save} disabled={apiKey.isSaving} variant="secondary">
          {apiKey.isSaving ? (
            <Spinner className="w-4 h-4" label={t('common.saving')} />
          ) : (
            t('settings.ai.save')
          )}
        </Button>
      </div>
      <p className="text-xs text-[var(--sc-text-muted)]">{t('settings.ai.keysEncrypted')}</p>
      <label
        htmlFor="grok-model"
        className="text-sm font-medium text-[var(--sc-text-secondary)] block"
      >
        {t('settings.advancedAi.model')}
      </label>
      {/* QNBS-v3: the shared option list prevents model-selector drift after provider updates. */}
      <Select
        id="grok-model"
        value={advancedAi.model}
        onChange={(v) => onModelSelect?.(v)}
        options={GROK_MODEL_OPTIONS}
      />
    </div>
  );
};
