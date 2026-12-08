import { Navigate, type RouteObject } from 'react-router-dom';
import { ApplicationLayout } from '@/layouts/application-layout.tsx';
import { RoleBasedLayout } from '@/layouts/role-based-layout';
import { FocusedLayout } from '@/layouts/focused-layout';
import { RequireClinician } from '@/guards/require-clinician.tsx';
import { CalculatorSelectionPage } from '@/pages/calculator-selection-page.tsx';
import { CalculatorQuestionPage } from '@/pages/calculator-question-page.tsx';
import { CalculatorResultPage } from '@/pages/calculator-result-page.tsx';
import { CalculatorManagementPage } from '@/pages/calculator-management-page.tsx';
import { CalculatorDetailsPage } from '@/pages/calculator-details-page.tsx';
import { QuestionnaireVersionPage } from '@/pages/questionnaire-version-page.tsx';
import { QuestionnaireBuilderPage } from '@/pages/questionnaire-builder-page.tsx';
import { ModelVersionPage } from '@/pages/model-version-page.tsx';
import { ModelWeightEditorPage } from '@/pages/model-weight-editor-page.tsx';
import { AssessmentHistoryPage } from '@/pages/assessment-history-page.tsx';
import { AssessmentDetailsPage } from '@/pages/assessment-details-page.tsx';
import { TrainingRunsPage } from '@/pages/training-runs-page.tsx';
import { TrainingConfigurationPage } from '@/pages/training-configuration-page.tsx';
import { TrainingDetailsPage } from '@/pages/training-details-page.tsx';
import { NotFoundPage } from '@/pages/not-found-page.tsx';

export const routes: RouteObject[] = [
  // The OIDC provider processes this URL independently of application user/role lookup.
  { path: '/auth/callback', element: null },
  {
    element: <ApplicationLayout />,
    children: [
      { index: true, element: <Navigate to="/calculators" replace /> },
      {
        element: <FocusedLayout />,
        children: [
          {
            path: 'calculators/:id/versions/:versionId/questions/:position',
            element: <CalculatorQuestionPage />,
          },
        ],
      },
      {
        element: <RoleBasedLayout />,
        children: [
          { path: 'calculators', element: <CalculatorSelectionPage /> },
          { path: 'results/:id', element: <CalculatorResultPage /> },
          {
            element: <RequireClinician />,
            children: [
              {
                path: 'calculators-management',
                children: [
                  { index: true, element: <CalculatorManagementPage /> },
                  {
                    path: ':id',
                    children: [
                      { index: true, element: <CalculatorDetailsPage /> },
                      {
                        path: 'versions/:versionId',
                        children: [
                          {
                            index: true,
                            element: <QuestionnaireVersionPage />,
                          },
                          {
                            path: 'edit',
                            element: <QuestionnaireBuilderPage />,
                          },
                          {
                            path: 'models/:modelId',
                            children: [
                              { index: true, element: <ModelVersionPage /> },
                              {
                                path: 'edit',
                                element: <ModelWeightEditorPage />,
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
              {
                path: 'assessments',
                children: [
                  { index: true, element: <AssessmentHistoryPage /> },
                  { path: ':id', element: <AssessmentDetailsPage /> },
                ],
              },
              {
                path: 'training',
                children: [
                  { index: true, element: <TrainingRunsPage /> },
                  { path: 'new', element: <TrainingConfigurationPage /> },
                  { path: ':id', element: <TrainingDetailsPage /> },
                ],
              },
            ],
          },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];
