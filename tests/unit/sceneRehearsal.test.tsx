import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { describe, expect, it, vi } from 'vitest';
import { type RootState, setupStore } from '../../app/store';
import { ManuscriptView } from '../../components/ManuscriptView';
import { SceneRehearsalModal } from '../../components/manuscript/SceneRehearsalModal';
import type { Webgl2RendererModule } from '../../components/manuscript/Stage3dViewport';
import { ToastProvider } from '../../components/ui/Toast';
import { projectActions } from '../../features/project/projectSlice';
import {
  addStageProp,
  centerStageItem,
  computeCameraPose,
  computeRotatedHalfExtents,
  createInitialStageState,
  MAX_STAGE_ITEMS,
  moveStageItem,
  ROOM_HALF_D,
  ROOM_HALF_W,
  removeStageProp,
  resetStage,
  resolveStagePlaceLabel,
  rotateStageItem,
  selectStageItem,
  undoStage,
} from '../../features/sceneRehearsal/stageModel';
import { createWebgl2StageRenderer } from '../../features/sceneRehearsal/webgl2StageRenderer';
import { settingsActions } from '../../features/settings/settingsSlice';
import type { Webgl2CanvasOptions } from '../../features/webgl/webgl2Canvas';
import type { Character, StorySection, World } from '../../types';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en', dir: 'ltr' }),
}));

function makeSection(overrides: Partial<StorySection> = {}): StorySection {
  return {
    id: 'sec-1',
    title: 'Negotiation at North Gate',
    content: 'Mira looked across the oak table toward Rowan.',
    act: 1,
    status: 'draft',
    ...overrides,
  };
}

function makeCharacter(id: string, name: string): Character {
  return {
    id,
    name,
    backstory: '',
    motivation: '',
    appearance: '',
    personalityTraits: '',
    flaws: '',
    notes: '',
    characterArc: '',
    relationships: '',
  };
}

function makeWorld(id: string, name: string, locId: string, locName: string): World {
  return {
    id,
    name,
    description: '',
    geography: '',
    magicSystem: '',
    culture: '',
    notes: '',
    timeline: [],
    locations: [{ id: locId, name: locName, description: '', type: 'other' }],
  };
}

describe('stageModel', () => {
  it('projects linked cast plus table, supports move/rotate/add/remove/undo/reset, and clamps bounds', () => {
    const mira = makeCharacter('c-1', 'Mira');
    const rowan = makeCharacter('c-2', 'Rowan');
    const section = makeSection({ povCharacterId: 'c-1', characterIds: ['c-2'] });

    let state = createInitialStageState({
      projectIdentity: 'p1',
      section,
      characters: [mira, rowan],
      fallbackActorLabels: ['Actor 1', 'Actor 2'],
      defaultTableLabel: 'Table',
    });

    expect(state.items.map((item) => item.label)).toEqual(['Table', 'Mira', 'Rowan']);
    expect(state.items.find((item) => item.id === 'char:c-1')?.rotationDeg).toBe(270);
    expect(state.items.find((item) => item.id === 'char:c-2')?.rotationDeg).toBe(90);
    expect(state.isDirty).toBe(false);

    state = moveStageItem({ state, id: 'char:c-1' }, { dx: 50, dz: -50 });
    const moved = state.items.find((item) => item.id === 'char:c-1');
    expect(moved).toBeDefined();
    if (moved) {
      const extents = computeRotatedHalfExtents(moved, moved.rotationDeg);
      expect(moved.x + extents.halfW).toBeLessThanOrEqual(ROOM_HALF_W);
      expect(moved.z - extents.halfD).toBeGreaterThanOrEqual(-ROOM_HALF_D);
    }
    expect(state.isDirty).toBe(true);

    // Rotating a rectangular table near a wall re-clamps it inside the room bounds
    state = moveStageItem({ state, id: 'prop:table-0' }, { dx: 0, dz: 50 });
    state = rotateStageItem({ state, id: 'prop:table-0' }, 90);
    const rotatedTable = state.items.find((item) => item.id === 'prop:table-0');
    expect(rotatedTable).toBeDefined();
    if (rotatedTable) {
      const extents = computeRotatedHalfExtents(rotatedTable, rotatedTable.rotationDeg);
      expect(rotatedTable.z + extents.halfD).toBeLessThanOrEqual(ROOM_HALF_D);
    }

    state = rotateStageItem({ state, id: 'char:c-1' }, -400);
    expect(state.items.find((item) => item.id === 'char:c-1')?.rotationDeg).toBeGreaterThanOrEqual(
      0,
    );

    state = centerStageItem({ state, id: 'char:c-1' });
    expect(state.items.find((item) => item.id === 'char:c-1')?.x).toBe(0);

    state = selectStageItem(state, 'prop:table-0');
    expect(state.selectedId).toBe('prop:table-0');

    state = addStageProp(state, { propType: 'chair', label: 'Chair' });
    const chairId = state.selectedId ?? '';
    expect(state.items.some((item) => item.id === chairId)).toBe(true);

    state = removeStageProp({ state, id: chairId });
    expect(state.items.some((item) => item.id === chairId)).toBe(false);

    state = resetStage(state);
    expect(state.items).toEqual(state.initialItems);
    expect(state.isDirty).toBe(false);

    state = undoStage(state);
    expect(state.isDirty).toBe(true);
  });

  it('falls back to two temporary actors when cast is empty and caps total props', () => {
    let state = createInitialStageState({
      projectIdentity: null,
      section: makeSection(),
      characters: [],
      fallbackActorLabels: ['Actor 1', 'Actor 2'],
      defaultTableLabel: 'Table',
    });
    expect(state.items.map((i) => i.label)).toEqual(['Table', 'Actor 1', 'Actor 2']);

    for (let i = 0; i < MAX_STAGE_ITEMS + 5; i += 1) {
      state = addStageProp(state, { propType: 'pillar', label: 'Pillar' });
    }
    expect(state.items.length).toBe(MAX_STAGE_ITEMS);
  });

  it('resolves unique place label without fabricating missing or ambiguous places and frames cameras', () => {
    const world = makeWorld('w-1', 'Northlands', 'loc-1', 'North Gate');
    const location = world.locations?.[0];
    expect(location).toBeDefined();
    if (!location) return;
    expect(
      resolveStagePlaceLabel({
        resolution: { status: 'unique', match: { world, location, occurrenceKey: 'k' } },
        fallbackRoomLabel: 'Neutral room',
        untitledLocationLabel: 'Untitled',
      }),
    ).toBe('North Gate · Northlands');
    expect(
      resolveStagePlaceLabel({
        resolution: { status: 'unassigned' },
        fallbackRoomLabel: 'Neutral room',
        untitledLocationLabel: 'Untitled',
      }),
    ).toBe('Neutral room');

    const state = createInitialStageState({
      projectIdentity: 'p1',
      section: makeSection(),
      characters: [],
      fallbackActorLabels: ['A', 'B'],
      defaultTableLabel: 'Table',
    });
    for (const preset of ['perspective', 'overhead', 'front', 'corner'] as const) {
      const pose = computeCameraPose({ preset, items: state.items, orbitYawDeg: 30 });
      expect(pose.eye).toHaveLength(3);
      expect(pose.target).toHaveLength(3);
    }
  });
});

describe('SceneRehearsalModal and Manuscript integration', () => {
  it('supports arranging actors/props, undo/reset, dirty discard guard, and chapter isolation without mutating project', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const sectionA = makeSection({ id: 'sec-a', title: 'Scene A' });
    const sectionB = makeSection({ id: 'sec-b', title: 'Scene B' });
    store.dispatch(projectActions.setManuscript([sectionA, sectionB]));
    const beforeProject = (store.getState() as RootState).project;

    const onClose = vi.fn();
    const { rerender } = render(
      <Provider store={store}>
        <SceneRehearsalModal isOpen onClose={onClose} section={sectionA} projectIdentity="proj-1" />
      </Provider>,
    );

    // Move, rotate, add prop, undo, and trigger dirty-exit confirmation
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.moveEast' }));
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.turnRight' }));
    await user.click(screen.getByRole('button', { name: '+ manuscript.rehearsal.prop.chair' }));
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.removeProp' }));
    await user.click(screen.getByRole('button', { name: 'common.undo' }));

    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.backToManuscript' }));
    expect(screen.getByRole('alert')).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();

    // A second Escape or close request while dirty keeps the discard bar open and blocks host drawers
    const hostDrawerEscape = vi.fn();
    window.addEventListener('keydown', hostDrawerEscape);
    try {
      await user.keyboard('{Escape}');
      expect(screen.getByRole('alert')).toBeVisible();
      expect(onClose).not.toHaveBeenCalled();
      expect(hostDrawerEscape).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', hostDrawerEscape);
    }

    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.keepEditing' }));
    expect(screen.queryByRole('alert')).toBeNull();

    // Reset returns to clean state; switching chapter resets isolated state cleanly
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.reset' }));
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.moveNorth' }));
    rerender(
      <Provider store={store}>
        <SceneRehearsalModal isOpen onClose={onClose} section={sectionB} projectIdentity="proj-1" />
      </Provider>,
    );

    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.backToManuscript' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect((store.getState() as RootState).project).toBe(beforeProject);
  });

  it('opens from Manuscript Details and restores editor focus, scroll, and selection without editing', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    store.dispatch(
      projectActions.setManuscript([
        makeSection({
          id: 'sec-1',
          title: 'Chapter 1',
          content: 'Line one.\nLine two.\nLine three.',
        }),
      ]),
    );
    const beforeProject = (store.getState() as RootState).project;

    // QNBS-v3: force wide desktop breakpoints in jsdom so the docked Details column mounts beside the editor.
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('min-width: 768px') || query.includes('min-width: 1024px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));

    try {
      render(
        <Provider store={store}>
          <ToastProvider>
            <ManuscriptView onNavigate={vi.fn()} />
          </ToastProvider>
        </Provider>,
      );

      const editor = screen.getByTestId('manuscript-editor-textarea') as HTMLTextAreaElement;
      editor.focus();
      editor.setSelectionRange(5, 9, 'backward');
      editor.scrollTop = 42;
      fireEvent.scroll(editor);

      await user.click(screen.getByRole('button', { name: 'manuscript.inspector.title' }));
      await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.openButton' }));

      await waitFor(
        () =>
          expect(screen.getByRole('heading', { name: 'manuscript.rehearsal.title' })).toBeVisible(),
        { timeout: 5000 },
      );

      await user.click(
        screen.getByRole('button', { name: 'manuscript.rehearsal.backToManuscript' }),
      );

      await waitFor(() => expect(editor).toHaveFocus());
      expect(editor.selectionStart).toBe(5);
      expect(editor.selectionEnd).toBe(9);
      expect(editor.selectionDirection).toBe('backward');
      expect(editor.scrollTop).toBe(42);
      expect((store.getState() as RootState).project).toBe(beforeProject);

      // Disabling Scene rehearsal in Advanced Editor hides the entry without affecting the project or editor
      store.dispatch(settingsActions.setAdvancedEditor({ sceneRehearsal: false }));
      await waitFor(() =>
        expect(
          screen.queryByRole('button', { name: 'manuscript.rehearsal.openButton' }),
        ).toBeNull(),
      );
      expect(editor).toHaveValue('Line one.\nLine two.\nLine three.');
      expect((store.getState() as RootState).project).toBe(beforeProject);

      // Re-enabling restores the button cleanly; hydrating legacy settings without sceneRehearsal backfills true
      const currentSettings = (store.getState() as RootState).settings;
      const { sceneRehearsal: _omitted, ...legacyAdvancedEditor } = currentSettings.advancedEditor;
      store.dispatch(
        settingsActions.setSettings({
          ...currentSettings,
          advancedEditor: legacyAdvancedEditor,
        }),
      );
      expect((store.getState() as RootState).settings.advancedEditor.sceneRehearsal).toBe(true);
      await waitFor(() =>
        expect(
          screen.getByRole('button', { name: 'manuscript.rehearsal.openButton' }),
        ).toBeVisible(),
      );
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

function createMockWebgl2Context() {
  const loseContext = vi.fn();
  const gl = {
    VERTEX_SHADER: 0x8b31,
    FRAGMENT_SHADER: 0x8b30,
    COMPILE_STATUS: 0x8b81,
    LINK_STATUS: 0x8b82,
    ARRAY_BUFFER: 0x8892,
    STATIC_DRAW: 0x88e4,
    FLOAT: 0x1406,
    DEPTH_TEST: 0x0b71,
    COLOR_BUFFER_BIT: 0x4000,
    DEPTH_BUFFER_BIT: 0x0100,
    TRIANGLES: 0x0004,
    LINES: 0x0001,
    createShader: vi.fn(() => ({})),
    shaderSource: vi.fn(),
    compileShader: vi.fn(),
    getShaderParameter: vi.fn(() => true),
    getShaderInfoLog: vi.fn(() => ''),
    deleteShader: vi.fn(),
    createProgram: vi.fn(() => ({})),
    attachShader: vi.fn(),
    linkProgram: vi.fn(),
    getProgramParameter: vi.fn(() => true),
    getProgramInfoLog: vi.fn(() => ''),
    deleteProgram: vi.fn(),
    useProgram: vi.fn(),
    getUniformLocation: vi.fn(() => ({})),
    createVertexArray: vi.fn(() => ({})),
    bindVertexArray: vi.fn(),
    deleteVertexArray: vi.fn(),
    createBuffer: vi.fn((): Record<string, never> | null => ({})),
    bindBuffer: vi.fn(),
    bufferData: vi.fn(),
    deleteBuffer: vi.fn(),
    enableVertexAttribArray: vi.fn(),
    vertexAttribPointer: vi.fn(),
    viewport: vi.fn(),
    enable: vi.fn(),
    clearColor: vi.fn(),
    clear: vi.fn(),
    uniformMatrix4fv: vi.fn(),
    uniform3f: vi.fn(),
    uniform1f: vi.fn(),
    drawArrays: vi.fn(),
    getExtension: vi.fn(() => ({ loseContext })),
  };
  return { gl, loseContext };
}

describe('webgl2StageRenderer and Stage3dViewport resilience', () => {
  it('renders on demand, pauses while hidden, handles context loss/restore, and disposes deterministically', () => {
    const canvas = document.createElement('canvas');
    const { gl, loseContext } = createMockWebgl2Context();
    vi.spyOn(canvas, 'getContext').mockImplementation(
      (() => gl) as unknown as typeof canvas.getContext,
    );
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      width: 800,
      height: 600,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });

    const onContextLost = vi.fn();
    const onContextRestored = vi.fn();
    const renderer = createWebgl2StageRenderer({ canvas, onContextLost, onContextRestored });
    expect(renderer).not.toBeNull();
    if (!renderer) return;

    const state = createInitialStageState({
      projectIdentity: 'p1',
      section: makeSection(),
      characters: [],
      fallbackActorLabels: ['Actor 1', 'Actor 2'],
      defaultTableLabel: 'Table',
    });

    renderer.render({
      items: state.items,
      selectedId: state.selectedId,
      preset: 'perspective',
      orbitYawDeg: 0,
    });
    expect(gl.drawArrays).toHaveBeenCalled();

    const drawsBeforeHidden = gl.drawArrays.mock.calls.length;
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    try {
      renderer.render({
        items: state.items,
        selectedId: state.selectedId,
        preset: 'overhead',
        orbitYawDeg: 15,
      });
      expect(gl.drawArrays.mock.calls.length).toBe(drawsBeforeHidden);
    } finally {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    }

    const lostEvent = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lostEvent);
    expect(lostEvent.defaultPrevented).toBe(true);
    expect(onContextLost).toHaveBeenCalledTimes(1);

    const programsBeforeRestore = gl.createProgram.mock.calls.length;
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(onContextRestored).toHaveBeenCalledTimes(1);
    expect(gl.createProgram.mock.calls.length).toBe(programsBeforeRestore + 1);

    // High-DPI uniform scaling preserves 5:4 aspect ratio when height cap (720) binds before width cap (1280)
    const origDpr = window.devicePixelRatio;
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({
      width: 600,
      height: 480,
      top: 0,
      left: 0,
      right: 600,
      bottom: 480,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    try {
      renderer.resize();
      expect(canvas.width).toBe(900);
      expect(canvas.height).toBe(720);
    } finally {
      Object.defineProperty(window, 'devicePixelRatio', { value: origDpr, configurable: true });
    }

    renderer.dispose();
    renderer.dispose();
    expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
    expect(gl.deleteBuffer).toHaveBeenCalledTimes(2);
    expect(gl.deleteVertexArray).toHaveBeenCalledTimes(2);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('releases partially allocated GPU resources and loses context when renderer init throws', () => {
    const canvas = document.createElement('canvas');
    const { gl, loseContext } = createMockWebgl2Context();
    let bufferCalls = 0;
    gl.createBuffer = vi.fn(() => {
      bufferCalls += 1;
      return bufferCalls === 1 ? {} : null;
    });
    vi.spyOn(canvas, 'getContext').mockImplementation(
      (() => gl) as unknown as typeof canvas.getContext,
    );

    expect(() => createWebgl2StageRenderer({ canvas, onContextLost: vi.fn() })).toThrow(
      /allocate WebGL2 buffers/,
    );
    expect(gl.deleteProgram).toHaveBeenCalledTimes(1);
    expect(gl.deleteBuffer).toHaveBeenCalledTimes(1);
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('keeps the live canvas mounted across context loss and renders again on restore, and distinguishes init errors from chunk errors', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const section = makeSection();
    store.dispatch(projectActions.setManuscript([section]));

    // 1. Live canvas context loss -> fallback overlay -> context restore -> redraws on same canvas
    const holder: {
      canvas: HTMLCanvasElement | null;
      callbacks: { onContextLost: () => void; onContextRestored?: () => void } | null;
    } = { canvas: null, callbacks: null };
    const renderSpy = vi.fn();
    const restoreLoader = vi.fn(async () => ({
      createWebgl2StageRenderer: vi.fn((opts: Webgl2CanvasOptions) => {
        holder.canvas = opts.canvas;
        holder.callbacks = {
          onContextLost: opts.onContextLost,
          ...(opts.onContextRestored ? { onContextRestored: opts.onContextRestored } : {}),
        };
        return { render: renderSpy, resize: vi.fn(), dispose: vi.fn() };
      }),
    }));

    const first = render(
      <Provider store={store}>
        <SceneRehearsalModal
          isOpen
          onClose={vi.fn()}
          section={section}
          projectIdentity="p1"
          loadRendererModule={restoreLoader}
        />
      </Provider>,
    );
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.view3d' }));
    await waitFor(() => expect(renderSpy).toHaveBeenCalledTimes(1));
    expect(holder.canvas).not.toBeNull();
    const liveCanvas = holder.canvas;

    holder.callbacks?.onContextLost();
    await waitFor(() =>
      expect(screen.getByText('manuscript.rehearsal.errorContextLost')).toBeVisible(),
    );
    expect(document.contains(liveCanvas)).toBe(true);

    const drawsBeforeRestore = renderSpy.mock.calls.length;
    holder.callbacks?.onContextRestored?.();
    await waitFor(() =>
      expect(screen.queryByText('manuscript.rehearsal.errorContextLost')).toBeNull(),
    );
    await waitFor(() => expect(renderSpy.mock.calls.length).toBeGreaterThan(drawsBeforeRestore));
    first.unmount();

    // 2. Renderer initialization error maps to no-webgl (not chunk-error)
    const initThrowLoader = vi.fn(async () => ({
      createWebgl2StageRenderer: vi.fn(() => {
        throw new Error('shader compile failed');
      }),
    }));
    const second = render(
      <Provider store={store}>
        <SceneRehearsalModal
          isOpen
          onClose={vi.fn()}
          section={section}
          projectIdentity="p1"
          loadRendererModule={initThrowLoader}
        />
      </Provider>,
    );
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.view3d' }));
    await waitFor(() =>
      expect(screen.getByText('manuscript.rehearsal.errorNoWebgl')).toBeVisible(),
    );
    second.unmount();
  });

  it('switches between 2D and 3D preserving layout, handles camera presets/orbit, and disposes on repeated switches', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const section = makeSection();
    store.dispatch(projectActions.setManuscript([section]));

    const renderSpy = vi.fn();
    const disposeSpy = vi.fn();
    const loader = vi.fn(async () => ({
      createWebgl2StageRenderer: vi.fn(() => ({
        render: renderSpy,
        resize: vi.fn(),
        dispose: disposeSpy,
      })),
    }));

    render(
      <Provider store={store}>
        <SceneRehearsalModal
          isOpen
          onClose={vi.fn()}
          section={section}
          projectIdentity="p1"
          loadRendererModule={loader}
        />
      </Provider>,
    );

    // 3D module is not loaded while on default 2D plan
    expect(loader).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.moveEast' }));

    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.view3d' }));
    await waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(renderSpy).toHaveBeenCalled());

    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.cameraOverhead' }));
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.orbitRight' }));
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.frameAll' }));
    expect(renderSpy.mock.calls.at(-1)?.[0]).toMatchObject({
      preset: 'overhead',
      orbitYawDeg: 0,
    });

    // Switch back to 2D disposes 3D context and preserves dirty state
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.view2d' }));
    expect(disposeSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'manuscript.rehearsal.reset' })).toBeEnabled();
  });

  it('falls back cleanly to 2D on unsupported WebGL2, offline chunk error, and cancels stale async imports', async () => {
    const user = userEvent.setup();
    const store = setupStore();
    const section = makeSection();
    store.dispatch(projectActions.setManuscript([section]));

    // 1. Unsupported WebGL2
    const noWebglLoader = vi.fn(async () => ({
      createWebgl2StageRenderer: vi.fn(() => null),
    }));
    const first = render(
      <Provider store={store}>
        <SceneRehearsalModal
          isOpen
          onClose={vi.fn()}
          section={section}
          projectIdentity="p1"
          loadRendererModule={noWebglLoader}
        />
      </Provider>,
    );
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.view3d' }));
    await waitFor(() =>
      expect(screen.getByText('manuscript.rehearsal.errorNoWebgl')).toBeVisible(),
    );
    first.unmount();

    // 2. Blocked/offline optional 3D chunk
    const failingLoader = vi.fn(async () => {
      throw new Error('offline chunk failed');
    });
    const second = render(
      <Provider store={store}>
        <SceneRehearsalModal
          isOpen
          onClose={vi.fn()}
          section={section}
          projectIdentity="p1"
          loadRendererModule={failingLoader}
        />
      </Provider>,
    );
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.view3d' }));
    await waitFor(() =>
      expect(screen.getByText('manuscript.rehearsal.errorChunkLoad')).toBeVisible(),
    );
    second.unmount();

    // 3. Stale async import cancelled before resolution never initializes WebGL2
    const pending: { resolve?: (mod: Webgl2RendererModule) => void } = {};
    const createSpy = vi.fn(() => null);
    const pendingLoader = vi.fn(
      () =>
        new Promise<Webgl2RendererModule>((resolve) => {
          pending.resolve = resolve;
        }),
    );
    const third = render(
      <Provider store={store}>
        <SceneRehearsalModal
          isOpen
          onClose={vi.fn()}
          section={section}
          projectIdentity="p1"
          loadRendererModule={pendingLoader}
        />
      </Provider>,
    );
    await user.click(screen.getByRole('button', { name: 'manuscript.rehearsal.view3d' }));
    third.unmount();
    pending.resolve?.({ createWebgl2StageRenderer: createSpy });
    await Promise.resolve();
    expect(createSpy).not.toHaveBeenCalled();
  });
});
