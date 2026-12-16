import { TrainingEventsService } from '@/training/training-events.service';
import type { MessageEvent } from '@nestjs/common';

describe('Training SSE subscriptions', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('registers before ready, broadcasts minimal changes, and heartbeats every 20 seconds', () => {
    const service = new TrainingEventsService();
    const received: MessageEvent[] = [];
    const subscription = service
      .stream(Date.now() + 60_000)
      .subscribe((event) => {
        received.push(event);
        if (event.type === 'ready') service.statusChanged('run', 'RUNNING');
      });
    expect(received).toEqual([
      { type: 'ready', data: {} },
      {
        type: 'training-run.status-changed',
        data: { trainingRunId: 'run', status: 'RUNNING' },
      },
    ]);
    jest.advanceTimersByTime(20_000);
    expect(received.at(-1)).toEqual({ type: 'heartbeat', data: {} });
    subscription.unsubscribe();
    expect(jest.getTimerCount()).toBe(0);
    service.statusChanged('run', 'SUCCEEDED');
    expect(received).toHaveLength(3);
  });

  it('expires the connection and removes timers/subscriptions', () => {
    const service = new TrainingEventsService();
    const complete = jest.fn();
    const subscription = service
      .stream(Date.now() + 1_000)
      .subscribe({ complete });
    jest.advanceTimersByTime(1_000);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(subscription.closed).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('does not replay missed events; reconnect starts with ready, shutdown completes clients', () => {
    const service = new TrainingEventsService();
    service.statusChanged('run', 'SUCCEEDED');
    const received: MessageEvent[] = [];
    const first = service
      .stream(Date.now() + 60_000)
      .subscribe((e) => received.push(e));
    const second = service.stream(Date.now() + 60_000).subscribe();
    expect(received).toEqual([{ type: 'ready', data: {} }]);
    service.beforeApplicationShutdown();
    expect(first.closed).toBe(true);
    expect(second.closed).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });
});
