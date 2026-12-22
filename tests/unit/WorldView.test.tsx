import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appStoreRef } from '../../app/storeRef';
import { WorldView } from '../../components/WorldView';
import { storageService } from '../../services/storageService';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const baseContextValue = {
  t: (k: string) => k,
  worlds: [],
  selectedWorld: null,
  setSelectedWorld: vi.fn(),
  isAtlasOpen: false,
  setIsAtlasOpen: vi.fn(),
  isAiModalOpen: false,
  setIsAiModalOpen: vi.fn(),
  aiConcept: '',
  setAiConcept: vi.fn(),
  isGeneratingProfile: false,
  isRegeneratingField: null,
  isGeneratingImage: false,
  isRefiningImage: false,
  refinementPrompt: '',
  setRefinementPrompt: vi.fn(),
  worldToDelete: null,
  setWorldToDelete: vi.fn(),
  handleAddNewManually: vi.fn(),
  handleAddNewWithAI: vi.fn(),
  handleGenerateProfile: vi.fn(),
  handleSelect: vi.fn(),
  handleFieldChange: vi.fn(),
  handleRegenerateField: vi.fn(),
  handleGenerateImage: vi.fn(),
  handleRefineImage: vi.fn(),
  handleDelete: vi.fn(),
  confirmDelete: vi.fn(),
  addTimelineEvent: vi.fn(),
  deleteTimelineEvent: vi.fn(),
  handleTimelineChange: vi.fn(),
  addLocation: vi.fn(),
  deleteLocation: vi.fn(),
  handleLocationChange: vi.fn(),
};

const mockProjectState = {
  settings: { editorFont: 'serif', fontSize: 16, lineSpacing: 1.5 },
  project: {
    present: { data: { id: 'p1' }, generation: 0 },
  },
};

vi.mock('../../hooks/useWorldView', () => ({
  useWorldView: vi.fn(() => baseContextValue),
}));

vi.mock('../../app/hooks', () => ({
  useAppDispatch: vi.fn(() => vi.fn()),
  useAppSelector: vi.fn((selector: (s: unknown) => unknown) => selector(mockProjectState)),
}));

vi.mock('../../hooks/useSpeechRecognition', () => ({
  useSpeechRecognition: vi.fn(() => ({
    isSupported: true,
    isListening: false,
    transcript: '',
    toggleListening: vi.fn(),
    setTranscript: vi.fn(),
  })),
}));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'en' }),
}));

vi.mock('../../services/storageService', () => ({
  storageService: {
    getImage: vi.fn().mockResolvedValue(null),
  },
}));

beforeEach(() => {
  mockProjectState.project.present = { data: { id: 'p1' }, generation: 0 };
  appStoreRef.current = {
    getState: () => mockProjectState,
    dispatch: vi.fn(),
  } as never;
});

afterEach(async () => {
  const { useWorldView } = await import('../../hooks/useWorldView');
  vi.mocked(useWorldView).mockImplementation(() => baseContextValue as never);
  appStoreRef.current = null;
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('WorldView', () => {
  it('renders without throwing', () => {
    expect(() => render(<WorldView />)).not.toThrow();
  });

  it('shows add world manually button', () => {
    render(<WorldView />);
    expect(screen.getByText('worlds.addNewManually')).toBeTruthy();
  });

  it('shows add world with AI button', () => {
    render(<WorldView />);
    expect(screen.getByText('worlds.addNewWithAI')).toBeTruthy();
  });

  it('shows world card when worlds exist', async () => {
    const { useWorldView } = await import('../../hooks/useWorldView');
    vi.mocked(useWorldView).mockReturnValueOnce({
      ...baseContextValue,
      worlds: [
        {
          id: 'w1',
          name: 'Middle Earth',
          description: 'A fantasy world',
          geography: 'Mountains and plains',
          magicSystem: 'None',
          notes: '',
          hasImage: false,
          locations: [],
          timeline: [],
        },
      ],
    } as never);
    render(<WorldView />);
    expect(screen.getByText('Middle Earth')).toBeTruthy();
  });

  it('shows empty state when no worlds', () => {
    render(<WorldView />);
    // Only the two AddNewCard buttons visible
    const addBtns = screen.getAllByText(/worlds\.addNew/);
    expect(addBtns.length).toBeGreaterThanOrEqual(2);
  });

  // ── useStoredImage (QNBS-v3: storageService-backed, MIME-preserving) ──────

  it('renders a data:image/-prefixed ambiance image as-is, without re-wrapping it as PNG', async () => {
    vi.mocked(storageService.getImage).mockResolvedValueOnce('data:image/jpeg;base64,abc123');
    const { useWorldView } = await import('../../hooks/useWorldView');
    vi.mocked(useWorldView).mockReturnValueOnce({
      ...baseContextValue,
      worlds: [
        {
          id: 'w-jpeg',
          name: 'Aetheria',
          description: '',
          geography: '',
          magicSystem: '',
          notes: '',
          hasAmbianceImage: true,
          locations: [],
          timeline: [],
        },
      ],
    } as never);
    render(<WorldView />);
    const img = await waitFor(() => screen.getByAltText('Aetheria'));
    expect(img).toHaveAttribute('src', 'data:image/jpeg;base64,abc123');
  });

  it('falls back to a PNG data URL for a legacy raw-base64 ambiance image with no MIME prefix', async () => {
    vi.mocked(storageService.getImage).mockResolvedValueOnce('legacyRawBase64Payload');
    const { useWorldView } = await import('../../hooks/useWorldView');
    vi.mocked(useWorldView).mockReturnValueOnce({
      ...baseContextValue,
      worlds: [
        {
          id: 'w-legacy',
          name: 'Boralis',
          description: '',
          geography: '',
          magicSystem: '',
          notes: '',
          hasAmbianceImage: true,
          locations: [],
          timeline: [],
        },
      ],
    } as never);
    render(<WorldView />);
    const img = await waitFor(() => screen.getByAltText('Boralis'));
    expect(img).toHaveAttribute('src', 'data:image/png;base64,legacyRawBase64Payload');
  });

  it('keeps the placeholder icon instead of throwing when storageService.getImage rejects', async () => {
    vi.mocked(storageService.getImage).mockRejectedValueOnce(new Error('read failed'));
    const { useWorldView } = await import('../../hooks/useWorldView');
    vi.mocked(useWorldView).mockReturnValueOnce({
      ...baseContextValue,
      worlds: [
        {
          id: 'w-broken',
          name: 'Cindralis',
          description: '',
          geography: '',
          magicSystem: '',
          notes: '',
          hasAmbianceImage: true,
          locations: [],
          timeline: [],
        },
      ],
    } as never);
    render(<WorldView />);
    // QNBS-v3: id now leads, projectId trails, matching the reordered getImage signature.
    await waitFor(() => expect(storageService.getImage).toHaveBeenCalledWith('w-broken', 'p1'));
    expect(screen.queryByAltText('Cindralis')).toBeNull();
  });

  // QNBS-v3: [Grund: deferred read identity fence / Impact: reject stale image completion / Kreativer Mehrwert: keep a replacement incarnation visually isolated]
  it('does not apply a deferred ambiance read after the project incarnation changes', async () => {
    let resolveInitialImage!: (value: string) => void;
    vi.mocked(storageService.getImage).mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveInitialImage = resolve;
      }),
    );
    const { useWorldView } = await import('../../hooks/useWorldView');
    vi.mocked(useWorldView).mockReturnValue({
      ...baseContextValue,
      worlds: [
        {
          id: 'w-stable',
          name: 'Stable Ambiance',
          description: '',
          geography: '',
          magicSystem: '',
          notes: '',
          hasAmbianceImage: true,
          locations: [],
          timeline: [],
        },
      ],
    } as never);
    const { rerender } = render(<WorldView />);
    await waitFor(() => expect(storageService.getImage).toHaveBeenCalledWith('w-stable', 'p1'));
    await act(async () => {
      resolveInitialImage('data:image/png;base64,INITIAL');
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByAltText('Stable Ambiance')).toBeTruthy());

    let resolveStaleImage!: (value: string) => void;
    vi.mocked(storageService.getImage).mockReturnValueOnce(
      new Promise<string>((resolve) => {
        resolveStaleImage = resolve;
      }),
    );
    vi.mocked(useWorldView).mockReturnValueOnce({
      ...baseContextValue,
      worlds: [
        {
          id: 'w-stale',
          name: 'Stale Ambiance',
          description: '',
          geography: '',
          magicSystem: '',
          notes: '',
          hasAmbianceImage: true,
          locations: [],
          timeline: [],
        },
      ],
    } as never);
    rerender(<WorldView />);
    await waitFor(() => expect(storageService.getImage).toHaveBeenCalledWith('w-stale', 'p1'));
    mockProjectState.project.present.generation = 1;
    await act(async () => {
      resolveStaleImage('data:image/png;base64,STALE');
      await Promise.resolve();
    });

    expect(screen.queryByAltText('Stale Ambiance')).toBeNull();
  });
});
