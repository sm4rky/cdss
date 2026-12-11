import {
  PageBreadcrumbs,
  type BreadcrumbEntry,
} from '@/components/shared/page-breadcrumbs';

export function CalculatorBreadcrumbs({ items }: { items: BreadcrumbEntry[] }) {
  return (
    <PageBreadcrumbs
      root={{ label: 'Calculators', to: '/calculators-management' }}
      items={items}
    />
  );
}
