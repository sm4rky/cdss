import {
  Calculator,
  ClipboardList,
  FlaskConical,
  SlidersHorizontal,
} from 'lucide-react';
import { matchPath } from 'react-router-dom';

export const clinicianNavigation = [
  {
    label: 'Calculators',
    mobileLabel: 'Calculators',
    href: '/calculators',
    icon: Calculator,
  },
  {
    label: 'Manage calculators',
    mobileLabel: 'Manage',
    href: '/calculators-management',
    icon: SlidersHorizontal,
  },
  {
    label: 'Assessments',
    mobileLabel: 'Assessments',
    href: '/assessments',
    icon: ClipboardList,
  },
  {
    label: 'Training',
    mobileLabel: 'Training',
    href: '/training',
    icon: FlaskConical,
  },
] as const;

export function isNavigationItemActive(
  item: (typeof clinicianNavigation)[number],
  pathname: string,
) {
  return (
    !!matchPath({ path: item.href, end: false }, pathname) ||
    (item.href === '/calculators' && !!matchPath('/results/:id', pathname))
  );
}
