# Responsive application layouts and navigation

## Architecture

ApplicationLayout remains the shared route parent that resolves OIDC initialization and the existing application-user query. It now forwards route context through Outlet instead of selecting a shell itself. It remains mounted across normal and focused routes, so shell transitions do not introduce duplicate current-user requests.

Normal routes use RoleBasedLayout: a successfully resolved backend CLINICIAN role selects ClinicianLayout; anonymous users, PUBLIC users, and failed role lookups select PublicLayout. Unresolved authentication or application-user initialization renders no shell. Existing RequireClinician independently enforces protected routes, redirects anonymous visitors to `/calculators`, and renders Forbidden for authenticated users without clinician privileges. Failed background role lookups cannot preserve cached clinician navigation.

FocusedLayout is a sibling of RoleBasedLayout under ApplicationLayout. It renders only the non-interactive CDSS wordmark, an Exit link to `/calculators`, and Outlet. It never renders public or clinician navigation. The existing OIDC callback remains outside ApplicationLayout.

## Route-to-layout mapping

- `/`: replace navigation to `/calculators`.
- `/calculators`: PublicLayout for anonymous/PUBLIC; ClinicianLayout for CLINICIAN.
- `/results/:id`: the same role-based mapping, with the existing shared result placeholder.
- `/calculators/:id/versions/:versionId/questions/:position`: FocusedLayout for all user states.
- `/calculators-management`, `/:id`, `/:id/versions/:versionId`, questionnaire `edit`, model `models/:modelId`, and model `edit`: clinician authorization, then ClinicianLayout.
- `/assessments` and `/assessments/:id`: clinician authorization, then ClinicianLayout.
- `/training`, `/training/new`, and `/training/:id`: clinician authorization, then ClinicianLayout.
- `/auth/callback`: no application shell or application-user lookup.
- Unmatched paths: the existing Not Found page within the normal role-based shell.

There are no duplicate page definitions by role, and no new notification, settings, dashboard, login, questionnaire, or model top-level routes.

## Navigation

`app/src/config/navigation.ts` defines the single list used by the desktop sidebar, mobile bottom navigation, and desktop section label:

- Calculators: `/calculators`, Calculator icon; results also activate this section.
- Manage calculators (mobile label Manage): `/calculators-management`, SlidersHorizontal icon.
- Assessments: `/assessments`, ClipboardList icon.
- Training: `/training`, FlaskConical icon.

React Router matchPath uses segment-aware matching. `/calculators-management` cannot activate Calculators. Nested management, assessment, and training routes activate their parent section. Links expose aria-current on the active item.

PublicNavbar contains only the CDSS link, theme menu, and Sign in/Sign out action. Sign in uses the existing hook with the current pathname, query, and hash as returnTo. Sign out uses the existing Cognito logout hook. Failures show a short message without exposing provider errors.

ClinicianLayout uses the official shadcn SidebarProvider and collapsible Sidebar primitives. The sidebar has the wordmark, four links with collapsed-state tooltips, and the backend user's name/role. The desktop header provides the sidebar toggle, section label, theme menu, disabled notification placeholder, and Sign out. The mobile header replaces the section/toggle with the CDSS wordmark and an account menu containing name, role, and Sign out. There is no fabricated unread count or notifications destination.

Below 768px, AppSidebar does not render, including Sidebar's built-in mobile Sheet. A fixed, four-column bottom bar provides primary navigation. Its padding and reserved content space include the bottom safe-area inset. The normal page uses document scrolling; the shell adds no fixed-height content scroller or global content-width restriction. CalculatorSelectionPage only changes its outer container to flex into the available main area.

The existing next-themes provider is reused. ThemeSwitcher uses DropdownMenu radio items for Light, Dark, and System, closes on selection, persists preference in localStorage, and follows operating-system changes in System mode. TooltipProvider is added once at the existing entrypoint. The shadcn mobile media-query hook uses useSyncExternalStore to avoid an effect-driven extra render and to satisfy the current React lint rule.

## Files

Created:

- `app/src/layouts/role-based-layout.tsx`
- `app/src/layouts/focused-layout.tsx`
- `app/src/components/navigation/public-navbar.tsx`
- `app/src/components/navigation/app-sidebar.tsx`
- `app/src/components/navigation/clinician-header.tsx`
- `app/src/components/navigation/mobile-bottom-navigation.tsx`
- `app/src/components/theme/theme-switcher.tsx`
- `app/src/config/navigation.ts`
- `app/src/hooks/use-mobile.ts`
- `app/src/components/ui/sidebar.tsx`
- `app/src/components/ui/dropdown-menu.tsx`
- `app/src/components/ui/tooltip.tsx`
- `app/src/components/ui/sheet.tsx`
- `docs/application-layouts.md`

Modified:

- `app/src/layouts/application-layout.tsx`
- `app/src/layouts/public-layout.tsx`
- `app/src/layouts/clinician-layout.tsx`
- `app/src/app/routes.tsx`
- `app/src/main.tsx`
- `app/src/pages/calculator-selection-page.tsx` (outer sizing only)
- `app/tests/routing.test.mjs`
- `app/eslint.config.js` (narrow Fast Refresh exception for official sidebar's useSidebar export)
- `docs/frontend-routing.md`

The shadcn CLI added Sidebar, DropdownMenu, Tooltip, and Sheet using the existing Base UI configuration. Sheet and use-mobile are Sidebar registry dependencies; no mobile drawer is used by the application. Existing UI files were preserved. No dependency/package, environment, auth configuration, backend, schema, or migration changes were needed. Account and notification controls stay inside ClinicianHeader because they are only used there; no extra wrappers or providers were introduced for them.

## Verification

- `npm.cmd test` in app: 55 tests pass, including the existing auth, calculator selection, routing and guard tests.
- Added cases cover the three user-state shell mappings, focused-route navigation and return without additional user lookup, sidebar links and collapse/expand, segment-aware active matching, mobile bottom navigation/account content and resize to desktop, sign-in returnTo, and Light/Dark/System persistence and OS changes.
- `npm.cmd run lint` in app: pass.
- `npm.cmd run build` in app: TypeScript and production build pass. Vite warns about the main JavaScript chunk exceeding 500 kB (approximately 819 kB); code splitting was not added in this layout task.
- Chrome native UI inspection: anonymous PublicLayout, live empty calculators response, light and dark appearance, theme selection, and FocusedLayout were observed. Appearance was returned to System afterward.
- React's DOM test runner emits a warning about the next-themes initialization script not executing in a client-rendered component. Theme changes and OS updates are covered through the real provider's effects; the tests do not claim to verify pre-paint behavior.

The DOM tests use synthetic OIDC/application-user fixtures and exercise the real UI primitives. They do not perform a live Cognito sign-in/sign-out round trip. Authenticated clinician appearance, mobile/tablet visual overflow, bottom safe-area behavior, and native keyboard behavior still need a browser/device check with an authenticated clinician. The browser automation host was unavailable; native Chrome inspection was used for the anonymous checks above.

No commit or push was performed.
