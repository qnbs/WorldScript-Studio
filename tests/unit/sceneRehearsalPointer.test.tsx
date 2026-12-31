import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { describe, expect, it, vi } from 'vitest';
import { setupStore } from '../../app/store';
import { SceneRehearsalModal } from '../../components/manuscript/SceneRehearsalModal';
import { Stage3dViewport } from '../../components/manuscript/Stage3dViewport';

vi.mock('../../hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, language: 'en', dir: 'ltr' }),
}));

/** A second finger, or the edge of a hand, may touch the stage while the first one drags. */
describe('dragging in the scene rehearsal with a second finger on the screen (#1562)', () => {
  it('moves a figure only with the finger that took it', () => {
    render(
      <Provider store={setupStore()}>
        <SceneRehearsalModal
          isOpen
          onClose={() => undefined}
          section={{ id: 's1', title: 'Gate', content: '' }}
          projectIdentity="p1"
        />
      </Provider>,
    );
    const plan = screen.getByRole('region', { name: 'manuscript.rehearsal.plan2dLabel' });
    const [figure, other] = [...plan.querySelectorAll('button')] as HTMLButtonElement[];
    if (!figure || !other) throw new Error('the stage starts with several things on it');
    const place = () => figure.style.left;
    const start = place();

    fireEvent.pointerDown(figure, { pointerId: 1 });
    fireEvent.pointerMove(plan, { pointerId: 1, clientX: 100, clientY: 100 });
    expect(place()).toBe(start); // A plan without a size, before it is laid out.
    plan.getBoundingClientRect = () => new DOMRect(0, 0, 500, 400);

    fireEvent.pointerDown(other, { pointerId: 2 });
    expect(figure).toHaveAttribute('aria-pressed', 'true');
    expect(other).toHaveAttribute('aria-pressed', 'false');
    fireEvent.pointerMove(plan, { pointerId: 2, clientX: 450, clientY: 350 });
    expect(place()).toBe(start);
    fireEvent.pointerUp(plan, { pointerId: 2 });
    fireEvent.pointerMove(plan, { pointerId: 1, clientX: 100, clientY: 100 });
    const moved = place();
    expect(moved).not.toBe(start);
    fireEvent.pointerUp(plan, { pointerId: 1 });
    fireEvent.pointerMove(plan, { pointerId: 1, clientX: 400, clientY: 300 });
    expect(place()).toBe(moved);
  });

  it('turns the 3D view only with the finger that came first', () => {
    const turned = vi.fn();
    const { container } = render(
      <Stage3dViewport
        items={[]}
        selectedId={null}
        preset="perspective"
        orbitYawDeg={0}
        onOrbitDelta={turned}
        onPresetChange={() => undefined}
        onFrameAll={() => undefined}
        onFallbackTo2d={() => undefined}
        loadRendererModule={() => new Promise(() => undefined)}
      />,
    );
    const canvas = container.querySelector('canvas') as HTMLCanvasElement;
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 0 });
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 300 });
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 200 });
    fireEvent.pointerUp(canvas, { pointerId: 2 });
    expect(turned).not.toHaveBeenCalled();
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 0, clientY: 40 });
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 10 });
    expect(turned.mock.calls).toEqual([[5]]);
  });
});
