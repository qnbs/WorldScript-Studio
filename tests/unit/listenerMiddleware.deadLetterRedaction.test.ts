import { expect, it, vi } from 'vitest';

const { redactStoredDeadLetters, initWorkerBus } = vi.hoisted(() => ({
  redactStoredDeadLetters: vi.fn().mockResolvedValue(undefined),
  initWorkerBus: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@domain/worker-bus', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@domain/worker-bus')>()),
  redactStoredDeadLetters,
}));
vi.mock('../../services/workerBusManager', () => ({ initWorkerBus }));

it('redacts stored dead letters at startup even when the WorkerBus flag is off', async () => {
  const { initWorkerBusOnStartup } = await import('../../app/listenerMiddleware');
  await initWorkerBusOnStartup(false);
  // QNBS-v3: the module is loaded on demand, which takes longer than the default second on a busy machine.
  await vi.waitFor(() => expect(redactStoredDeadLetters).toHaveBeenCalledTimes(1), {
    timeout: 10_000,
  });
  expect(initWorkerBus).not.toHaveBeenCalled();
});
