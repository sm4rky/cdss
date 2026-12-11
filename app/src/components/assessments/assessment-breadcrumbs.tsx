import { PageBreadcrumbs } from '@/components/shared/page-breadcrumbs';

export function AssessmentBreadcrumbs() {
  return (
    <PageBreadcrumbs
      root={{ label: 'Assessments', to: '/assessments' }}
      items={[{ label: 'Assessment details' }]}
    />
  );
}
