import {
  Injectable,
  type MessageEvent,
  type BeforeApplicationShutdown,
} from '@nestjs/common';
import { Observable, Subject } from 'rxjs';
import type { TrainingStatus } from '@/generated/prisma/client';
import type { NewNotification } from '@/push/notifications.service';

export interface TrainingStatusChanged {
  trainingRunId: string;
  status: TrainingStatus;
}

export function trainingNotification(run: {
  id: string;
  requestedById: string;
  status: 'SUCCEEDED' | 'FAILED';
}): NewNotification {
  const succeeded = run.status === 'SUCCEEDED';
  return {
    userId: run.requestedById,
    type: `TRAINING_${run.status}`,
    title: `Training ${run.id.slice(0, 8)} ${succeeded ? 'completed' : 'failed'}`,
    body: succeeded
      ? 'Your training results are ready.'
      : 'Your training run failed. Open the run for details.',
    url: `/training/${run.id}`,
  };
}

// In-process invalidation notifications, not a durable event log.
@Injectable()
export class TrainingEventsService implements BeforeApplicationShutdown {
  private readonly events = new Subject<MessageEvent>();

  statusChanged(trainingRunId: string, status: TrainingStatus): void {
    this.events.next({
      type: 'training-run.status-changed',
      data: { trainingRunId, status } satisfies TrainingStatusChanged,
    });
  }

  stream(expiresAt: number): Observable<MessageEvent> {
    return new Observable((subscriber) => {
      // Register before ready: clients can now refetch to cover disconnected changes.
      subscriber.add(
        this.events.subscribe({
          next: (event) => subscriber.next(event),
          complete: () => subscriber.complete(),
        }),
      );
      const heartbeat = setInterval(() => {
        subscriber.next({ type: 'heartbeat', data: {} });
      }, 20_000);
      const expiry = setTimeout(
        () => subscriber.complete(),
        Math.max(0, Math.min(expiresAt - Date.now(), 2_147_483_647)),
      );
      subscriber.add(() => {
        clearInterval(heartbeat);
        clearTimeout(expiry);
      });
      subscriber.next({ type: 'ready', data: {} });
    });
  }

  beforeApplicationShutdown(): void {
    this.events.complete();
  }
}
