import { useEffect, useRef } from 'react';
import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { useCurrentUser } from '@/hooks/use-current-user';
import { trainingKeys } from '@/hooks/use-training';
import {
  streamTrainingEvents,
  TrainingEventsError,
} from '@/api/training-events.api';

export function useTrainingEvents(enabled = true) {
  const auth = useAuth();
  const currentUser = useCurrentUser(false);
  const client = useQueryClient();
  const token = auth.user?.access_token ?? '';
  const subject = auth.user?.profile.sub ?? '';
  const canRefresh = !!auth.user?.refresh_token;
  const renew = auth.signinSilent;
  const allowed =
    enabled &&
    !auth.isLoading &&
    auth.isAuthenticated &&
    !!token &&
    currentUser.isSuccess &&
    currentUser.data.role === 'CLINICIAN';
  const recovery = useRef({ subject, attempted: false });

  useEffect(() => {
    if (!allowed) return;
    if (recovery.current.subject !== subject)
      recovery.current = { subject, attempted: false };
    const controller = new AbortController();
    const { signal } = controller;
    async function refresh(queryKey: QueryKey) {
      if (signal.aborted) return;
      // An initial GET may predate the event; replace it with a fresh read too.
      await client.cancelQueries({ queryKey });
      if (!signal.aborted) await client.invalidateQueries({ queryKey });
    }
    void streamTrainingEvents(
      token,
      {
        onReady: () => {
          if (signal.aborted) return;
          recovery.current.attempted = false;
          void refresh(trainingKeys.lists(subject));
          void refresh(trainingKeys.details(subject));
        },
        onStatusChanged: ({ trainingRunId }) => {
          void refresh(trainingKeys.lists(subject));
          void refresh(trainingKeys.detail(subject, trainingRunId));
        },
      },
      signal,
    ).catch(async (error: unknown) => {
      if (
        signal.aborted ||
        !(error instanceof TrainingEventsError) ||
        error.status !== 401 ||
        !canRefresh ||
        recovery.current.attempted
      )
        return;
      recovery.current.attempted = true;
      try {
        // AuthProvider publishes the renewed user; the token dependency opens a new stream.
        await renew();
      } catch {
        // Stop here; authentication recovery belongs to the existing sign-in flow.
      }
    });
    return () => controller.abort();
  }, [allowed, token, subject, client, canRefresh, renew]);
}
