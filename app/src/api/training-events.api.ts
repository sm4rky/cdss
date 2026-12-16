import {
  fetchEventSource,
  EventStreamContentType,
} from '@microsoft/fetch-event-source';
import { apiClient } from '@/api/api-client';
import {
  trainingStatusChangedSchema,
  type TrainingStatusChanged,
} from '@/schemas/training.schema';

export class TrainingEventsError extends Error {
  readonly status: number;
  constructor(status: number) {
    super(`Training event stream rejected (${status})`);
    this.status = status;
  }
}

export function streamTrainingEvents(
  token: string,
  handlers: {
    onReady: () => void;
    onStatusChanged: (event: TrainingStatusChanged) => void;
  },
  signal: AbortSignal,
): Promise<void> {
  if (!token.trim()) return Promise.reject(new TrainingEventsError(401));
  if (signal.aborted) return Promise.resolve();
  let failures = 0;
  return fetchEventSource(apiClient.getUri({ url: '/training-runs/events' }), {
    headers: {
      Authorization: `Bearer ${token}`,
      accept: EventStreamContentType,
    },
    signal,
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    fetch: (url, init) => globalThis.fetch(url, init),
    async onopen(response) {
      if (!response.ok) {
        if (
          response.status >= 400 &&
          response.status < 500 &&
          response.status !== 429
        )
          throw new TrainingEventsError(response.status);
        throw new Error('Training events temporarily unavailable');
      }
      if (
        !response.headers
          .get('content-type')
          ?.toLowerCase()
          .startsWith(EventStreamContentType)
      )
        throw new TrainingEventsError(response.status);
    },
    onmessage(message) {
      if (signal.aborted) return;
      if (message.event === 'ready') {
        failures = 0;
        handlers.onReady();
      } else if (message.event === 'training-run.status-changed') {
        let value: unknown;
        try {
          value = JSON.parse(message.data);
        } catch {
          return;
        }
        const parsed = trainingStatusChangedSchema.safeParse(value);
        if (parsed.success) handlers.onStatusChanged(parsed.data);
      }
    },
    onclose() {
      // EOF includes token expiry and backend restart; reconnect through authentication.
      throw new Error('Training event stream closed');
    },
    onerror(error: unknown) {
      if (error instanceof TrainingEventsError) throw error;
      return Math.min(1_000 * 2 ** Math.min(failures++, 5), 30_000);
    },
  });
}
