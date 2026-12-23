/**
 * Tests for services/ai/aiModeService.ts
 * QNBS-v3: Verifies shouldRouteLocally() per mode, cold-start seed, eco bridge,
 * notifyLocalModelsReady() behavior, OpenRouter helpers, and getLocalFallbackModel().
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getActiveAiMode,
  getLocalFallbackModel,
  getLocalModelsReady,
  getOpenRouterFallbackProvider,
  getOpenRouterModel,
  isCloudOnlyMode,
  isEcoMode,
  notifyLocalModelsReady,
  setActiveAiMode,
  setOpenRouterConfig,
  shouldRouteLocally,
  shouldUseOpenRouter,
  subscribeAiMode,
} from '../../../services/ai/aiModeService';
import { DEFAULT_OPENROUTER_MODEL_ID } from '../../../services/ai/cloudModelCatalog';

// Reset to defaults after each test to avoid cross-test pollution.
afterEach(() => {
  setActiveAiMode('hybrid');
  notifyLocalModelsReady(false);
  setOpenRouterConfig(false, DEFAULT_OPENROUTER_MODEL_ID);
});

describe('shouldRouteLocally()', () => {
  it('returns true for local mode (always local)', () => {
    setActiveAiMode('local');
    expect(shouldRouteLocally()).toBe(true);
  });

  it('returns true for eco mode (always local)', () => {
    setActiveAiMode('eco');
    expect(shouldRouteLocally()).toBe(true);
  });

  it('returns false for cloud mode when online', () => {
    setActiveAiMode('cloud');
    // navigator.onLine is true in jsdom by default
    expect(shouldRouteLocally()).toBe(false);
  });

  it('returns false for hybrid mode when online and local models not loaded', () => {
    setActiveAiMode('hybrid');
    notifyLocalModelsReady(false);
    expect(shouldRouteLocally()).toBe(false);
  });

  it('returns false for hybrid mode even when local models ARE ready (cloud-first decision)', () => {
    setActiveAiMode('hybrid');
    notifyLocalModelsReady(true);
    // Hybrid is cloud-first: _localModelsReady does NOT promote to local while online.
    expect(shouldRouteLocally()).toBe(false);
  });

  it('routes cloud and hybrid locally while offline', () => {
    // QNBS-v3: Offline routing must override cloud-first mode without depending on a real network.
    const online = Object.getOwnPropertyDescriptor(navigator, 'onLine');
    try {
      // QNBS-v3: Force the offline branch so cloud-only mode cannot be misclassified as network-available.
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      setActiveAiMode('cloud');
      expect(shouldRouteLocally()).toBe(true);
      expect(isCloudOnlyMode()).toBe(false);
      setActiveAiMode('hybrid');
      expect(shouldRouteLocally()).toBe(true);
      expect(isCloudOnlyMode()).toBe(false);
    } finally {
      if (online) Object.defineProperty(navigator, 'onLine', online);
      else delete (navigator as { onLine?: boolean }).onLine;
    }
  });
});

describe('notifyLocalModelsReady() / getLocalModelsReady()', () => {
  it('getLocalModelsReady() starts false', () => {
    expect(getLocalModelsReady()).toBe(false);
  });

  it('reflects true after notifyLocalModelsReady(true)', () => {
    notifyLocalModelsReady(true);
    expect(getLocalModelsReady()).toBe(true);
  });

  it('reverts to false after notifyLocalModelsReady(false)', () => {
    notifyLocalModelsReady(true);
    notifyLocalModelsReady(false);
    expect(getLocalModelsReady()).toBe(false);
  });
});

describe('getActiveAiMode() / setActiveAiMode()', () => {
  it('defaults to hybrid', () => {
    expect(getActiveAiMode()).toBe('hybrid');
  });

  it('reflects mode after setActiveAiMode()', () => {
    setActiveAiMode('eco');
    expect(getActiveAiMode()).toBe('eco');
  });
});

describe('isEcoMode() / isCloudOnlyMode()', () => {
  it('isEcoMode() true when eco', () => {
    setActiveAiMode('eco');
    expect(isEcoMode()).toBe(true);
  });

  it('isEcoMode() false for other modes', () => {
    setActiveAiMode('hybrid');
    expect(isEcoMode()).toBe(false);
    setActiveAiMode('cloud');
    expect(isEcoMode()).toBe(false);
  });

  it('isCloudOnlyMode() true for cloud when online', () => {
    setActiveAiMode('cloud');
    expect(isCloudOnlyMode()).toBe(true);
  });

  it('isCloudOnlyMode() false for non-cloud modes', () => {
    setActiveAiMode('hybrid');
    expect(isCloudOnlyMode()).toBe(false);
  });
});

describe('getLocalFallbackModel()', () => {
  it('returns SmolLM2 for eco mode', () => {
    setActiveAiMode('eco');
    expect(getLocalFallbackModel()).toBe('HuggingFaceTB/SmolLM2-135M-Instruct');
  });

  it('returns Llama 3.2 1B for local mode', () => {
    setActiveAiMode('local');
    expect(getLocalFallbackModel()).toBe('Llama-3.2-1B-Instruct-q4f16_1-MLC');
  });

  it('returns Llama 3.2 1B for hybrid mode', () => {
    setActiveAiMode('hybrid');
    expect(getLocalFallbackModel()).toBe('Llama-3.2-1B-Instruct-q4f16_1-MLC');
  });
});

describe('OpenRouter helpers', () => {
  it('shouldUseOpenRouter() false when disabled', () => {
    setOpenRouterConfig(false, 'deepseek/deepseek-r1:free');
    expect(shouldUseOpenRouter()).toBe(false);
  });

  it('shouldUseOpenRouter() true when enabled and mode is hybrid', () => {
    setOpenRouterConfig(true, 'deepseek/deepseek-r1:free');
    setActiveAiMode('hybrid');
    expect(shouldUseOpenRouter()).toBe(true);
  });

  it('shouldUseOpenRouter() false when enabled but mode is local', () => {
    setOpenRouterConfig(true, 'deepseek/deepseek-r1:free');
    setActiveAiMode('local');
    expect(shouldUseOpenRouter()).toBe(false);
  });

  it('getOpenRouterModel() returns configured model', () => {
    setOpenRouterConfig(true, 'meta-llama/llama-3.3-70b-instruct:free');
    expect(getOpenRouterModel()).toBe('meta-llama/llama-3.3-70b-instruct:free');
  });

  it('getOpenRouterModel() defaults to the curated current free model when model empty', () => {
    setOpenRouterConfig(true, '');
    expect(getOpenRouterModel()).toBe(DEFAULT_OPENROUTER_MODEL_ID);
  });

  it('getOpenRouterModel() defaults when the configured model is whitespace-only', () => {
    setOpenRouterConfig(true, '   ');
    expect(getOpenRouterModel()).toBe(DEFAULT_OPENROUTER_MODEL_ID);
  });

  it.each(['eco', 'local'] as const)('falls back to the local engine in %s mode', (mode) => {
    setActiveAiMode(mode);
    expect(getOpenRouterFallbackProvider()).toBe('webllm');
  });

  it('getOpenRouterFallbackProvider() returns gemini for cloud', () => {
    setActiveAiMode('cloud');
    expect(getOpenRouterFallbackProvider()).toBe('gemini');
  });

  it('getOpenRouterFallbackProvider() returns gemini for hybrid', () => {
    setActiveAiMode('hybrid');
    expect(getOpenRouterFallbackProvider()).toBe('gemini');
  });
});

describe('subscribeAiMode', () => {
  it('reports each real change once and stops after unsubscribing', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeAiMode(listener);
    setActiveAiMode('hybrid');
    expect(listener).not.toHaveBeenCalled();
    setActiveAiMode('local');
    setActiveAiMode('local');
    expect(listener.mock.calls).toEqual([['local']]);
    unsubscribe();
    setActiveAiMode('cloud');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('switches the mode and informs the others when one subscriber fails', () => {
    const failing = subscribeAiMode(() => {
      throw new Error('subscriber failed');
    });
    const listener = vi.fn(() => getActiveAiMode());
    const unsubscribe = subscribeAiMode(listener);
    expect(() => setActiveAiMode('local')).not.toThrow();
    expect(listener).toHaveReturnedWith('local');
    failing();
    unsubscribe();
  });
});
