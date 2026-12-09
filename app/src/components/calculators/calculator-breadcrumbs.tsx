import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';

interface BreadcrumbEntry {
  label: string;
  to?: string;
}

// Add questionnaire/model entries after the calculator on deeper pages.
export function CalculatorBreadcrumbs({ items }: { items: BreadcrumbEntry[] }) {
  const entries = [
    { label: 'Calculators', to: '/calculators-management' },
    ...items,
  ];
  const parent = entries.at(-2) ?? entries[0];
  return (
    <>
      <Link
        to={parent.to ?? '/calculators-management'}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground md:hidden"
      >
        <ArrowLeft className="size-4" strokeWidth={1.5} aria-hidden />
        {parent.label}
      </Link>
      <Breadcrumb className="hidden md:block">
        <BreadcrumbList>
          {entries.map((entry, index) => (
            <Fragment key={entry.to ?? entry.label}>
              {index > 0 && <BreadcrumbSeparator />}
              <BreadcrumbItem>
                {entry.to ? (
                  <BreadcrumbLink render={<Link to={entry.to} />}>
                    {entry.label}
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage>{entry.label}</BreadcrumbPage>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
    </>
  );
}
