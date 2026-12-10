import { useEffect } from 'react';
import { useAuth } from 'react-oidc-context';
import { useQueryClient } from '@tanstack/react-query';
import {
  Outlet,
  useBlocker,
  useNavigate,
  useOutletContext,
} from 'react-router-dom';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ApplicationRouteContext } from '@/types/auth';
import { useAssessmentWorkflow } from '@/stores/assessment-workflow';
import { assessmentKeys } from '@/hooks/use-assessments';
import { isWorkflowPath } from '@/lib/assessment-workflow';
import { ExitAssessmentDialog } from '@/components/questionnaire/exit-assessment-dialog';
export function FocusedLayout() {
  const context = useOutletContext<ApplicationRouteContext>();
  const auth = useAuth();
  const subject = auth.isAuthenticated
    ? (auth.user?.profile.sub ?? 'pending')
    : 'anonymous';
  const active = useAssessmentWorkflow((s) => s.active);
  const navigate = useNavigate();
  const client = useQueryClient();
  const blocker = useBlocker(({ nextLocation }) => {
    const workflow = useAssessmentWorkflow.getState().active;
    return (
      !!workflow &&
      workflow.subject === subject &&
      (workflow.submitting ||
        (Object.keys(workflow.answers).length > 0 &&
          !isWorkflowPath(nextLocation.pathname, workflow)))
    );
  });
  function clear() {
    const workflow = useAssessmentWorkflow.getState().active;
    if (workflow)
      client.removeQueries({
        queryKey: assessmentKeys.workflowForm(
          workflow.subject,
          workflow.calculatorId,
          workflow.workflowId,
        ),
      });
    useAssessmentWorkflow.getState().clear();
  }
  useEffect(() => {
    if (active && active.subject !== subject) {
      useAssessmentWorkflow.getState().clear(active.workflowId);
      client.removeQueries({
        queryKey: assessmentKeys.workflowForm(
          active.subject,
          active.calculatorId,
          active.workflowId,
        ),
      });
    }
  }, [active, subject, client]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      const workflow = useAssessmentWorkflow.getState().active;
      if (
        workflow &&
        (workflow.submitting || Object.keys(workflow.answers).length)
      ) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);
  useEffect(() => {
    if (blocker.state === 'blocked' && active?.submitting) blocker.reset();
  }, [blocker, active?.submitting]);
  return (
    <div
      className="flex min-h-svh flex-col bg-background text-foreground"
      data-layout="focused"
    >
      <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between border-b bg-background px-6">
        <span className="text-lg font-semibold tracking-tight">CDSS</span>
        <Button
          variant="ghost"
          className="h-11"
          disabled={active?.submitting}
          onClick={() => {
            if (!active || !Object.keys(active.answers).length) clear();
            void navigate('/calculators');
          }}
        >
          <X aria-hidden="true" /> Exit
        </Button>
      </header>
      <main
        id="main-content"
        className="flex min-w-0 flex-1 flex-col px-5 sm:px-6"
      >
        <Outlet context={context} />
      </main>
      <ExitAssessmentDialog
        open={blocker.state === 'blocked' && !active?.submitting}
        onContinue={() => {
          if (blocker.state === 'blocked') blocker.reset();
        }}
        onExit={() => {
          clear();
          if (blocker.state === 'blocked') blocker.proceed();
        }}
      />
    </div>
  );
}
