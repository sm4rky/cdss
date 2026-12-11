import { useParams } from 'react-router-dom';
import { z } from 'zod';
import { getApiStatus } from '@/api/api-client';
import { useAssessment } from '@/hooks/use-assessments';
import { AssessmentOverview } from '@/components/assessments/assessment-overview';
import { AssessmentAnswers } from '@/components/assessments/assessment-answers';
import { AssessmentFeedbackSummary } from '@/components/assessments/assessment-feedback-summary';
import { ClinicalFeedbackSection } from '@/components/assessments/clinical-feedback-section';
import { AssessmentBreadcrumbs } from '@/components/assessments/assessment-breadcrumbs';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';

export function AssessmentDetailsPage() {
  const { id = '' } = useParams();
  const valid = z.uuid().safeParse(id).success;
  const query = useAssessment(valid ? id : '');
  const assessment = query.data;
  const status = getApiStatus(query.error);
  const missing = !valid || status === 404;
  const forbidden = status === 401 || status === 403;
  return (
    <div className="mx-auto w-full min-w-0 max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <div className="space-y-4">
        <AssessmentBreadcrumbs />
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {missing
              ? 'Assessment not found'
              : forbidden
                ? 'Assessment unavailable'
                : 'Assessment details'}
          </h1>
          {assessment && !query.isError && (
            <p className="text-sm leading-6 text-muted-foreground break-words">
              {assessment.modelVersion.calculatorVersion.calculator.name}
            </p>
          )}
        </header>
      </div>
      {missing || query.isError ? (
        <div role="alert" className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {missing
              ? 'This assessment could not be found.'
              : forbidden
                ? 'You do not have access to this assessment.'
                : 'The assessment could not be loaded. Please try again.'}
          </p>
          {!missing && !forbidden && (
            <Button
              variant="outline"
              disabled={query.isFetching}
              onClick={() => void query.refetch()}
            >
              Try again
            </Button>
          )}
        </div>
      ) : assessment ? (
        <Tabs
          key={assessment.id}
          defaultValue="overview"
          className="min-w-0 gap-6"
        >
          <div className="min-w-0 overflow-x-auto border-b">
            <TabsList
              variant="line"
              className="gap-2 p-0 group-data-horizontal/tabs:h-12"
            >
              {['Overview', 'Answers', 'Feedback'].map((tab) => (
                <TabsTrigger
                  key={tab}
                  value={tab.toLowerCase()}
                  className="h-12 flex-none rounded-none px-3"
                >
                  {tab}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <TabsContent value="overview" className="min-w-0">
            <AssessmentOverview assessment={assessment} />
          </TabsContent>
          <TabsContent value="answers" className="min-w-0">
            <AssessmentAnswers assessment={assessment} />
          </TabsContent>
          <TabsContent value="feedback" className="min-w-0 max-w-3xl space-y-6">
            <div className="max-w-3xl">
              <ClinicalFeedbackSection
                id={assessment.id}
                assessment={assessment}
                loading={query.isFetching}
                error={query.error}
                retry={() => void query.refetch()}
                separated={false}
              />
            </div>
            <AssessmentFeedbackSummary assessment={assessment} />
          </TabsContent>
        </Tabs>
      ) : (
        <div
          role="status"
          aria-label="Loading assessment"
          className="space-y-6"
        >
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      )}
    </div>
  );
}
