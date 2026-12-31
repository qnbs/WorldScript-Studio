import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CharacterGraphView } from '../../components/CharacterGraphView';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// ForceGraph2D uses Canvas/WebGL which jsdom doesn't support
type DrawNode = (node: object, ctx: CanvasRenderingContext2D, scale: number) => void;
const graph = vi.hoisted(() => ({ draw: null as unknown, characters: { ids: [], entities: {} } }));
vi.mock('react-force-graph-2d', () => ({
  default: ({ nodeCanvasObject }: { nodeCanvasObject: DrawNode }) => {
    graph.draw = nodeCanvasObject;
    return <div data-testid="force-graph-mock" />;
  },
}));

vi.mock('../../app/hooks', () => ({
  useAppDispatch: vi.fn(() => vi.fn()),
  useAppSelector: vi.fn((selector: (s: unknown) => unknown) =>
    selector({
      settings: { theme: 'dark', appearancePreset: 'default' },
      project: {
        present: {
          data: {
            title: 'Test Story',
            manuscript: [],
            outline: [],
            characters: graph.characters,
            worlds: { ids: [], entities: {} },
            relationships: [],
          },
        },
      },
    }),
  ),
}));

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (k: string) => k, language: 'en' }),
}));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('CharacterGraphView', () => {
  it('renders without throwing', () => {
    expect(() => render(<CharacterGraphView />)).not.toThrow();
  });

  it('shows graph title', () => {
    render(<CharacterGraphView />);
    expect(screen.getByText('characterGraph.title')).toBeTruthy();
  });

  it('shows graph and table view toggle buttons', () => {
    render(<CharacterGraphView />);
    expect(screen.getByText('characterGraph.view.graph')).toBeTruthy();
    expect(screen.getByText('characterGraph.view.table')).toBeTruthy();
  });

  it('shows legend section', () => {
    render(<CharacterGraphView />);
    expect(screen.getByText('characterGraph.legend')).toBeTruthy();
  });

  it('shows empty-characters fallback inside graph area', () => {
    render(<CharacterGraphView />);
    // With no characters the ForceGraph sub-component shows the noCharacters message
    expect(screen.getByText('charGraph.noCharacters')).toBeTruthy();
  });

  describe('colors of the drawing', () => {
    /** Draws one figure and returns the fill colors in order: circle, initials, name. */
    function fillColors(): unknown[] {
      const used: unknown[] = [];
      const ctx = {
        fillStyle: '',
        beginPath: vi.fn(),
        arc: vi.fn(),
        stroke: vi.fn(),
        fill: () => used.push(ctx.fillStyle),
        fillText: () => used.push(ctx.fillStyle),
      };
      const draw = graph.draw as DrawNode;
      draw({ name: 'Mara' }, ctx as unknown as CanvasRenderingContext2D, 1);
      return used;
    }

    beforeEach(() => {
      const mara = { id: 'c1', name: 'Mara', characterArc: '' };
      Object.assign(graph, { draw: null, characters: { ids: ['c1'], entities: { c1: mara } } });
    });
    afterEach(() => {
      Object.assign(graph, { characters: { ids: [], entities: {} } });
      document.body.removeAttribute('style');
    });

    it('come from the theme', async () => {
      document.body.style.setProperty('--sc-accent', '#123456');
      document.body.style.setProperty('--sc-text-on-accent', '#fefefe');
      document.body.style.setProperty('--sc-text-secondary', '#abcdef');
      render(<CharacterGraphView />);
      await screen.findByTestId('force-graph-mock');
      expect(fillColors()).toEqual(['#123456', '#fefefe', '#abcdef']);
    });

    it('are the night colors of the atlas when the theme has none, never violet', async () => {
      render(<CharacterGraphView />);
      await screen.findByTestId('force-graph-mock');
      expect(fillColors()).toEqual(['#6cc6d9', '#111322', '#c3c7e6']);
    });
  });
});
