export function getPostLoginDestination(
  state: unknown,
  origin: string,
): string {
  const destination = new URL('/calculators', origin);
  const returnTo =
    typeof state === 'object' && state !== null && 'returnTo' in state
      ? state.returnTo
      : undefined;
  if (typeof returnTo !== 'string' || !returnTo.startsWith('/'))
    return destination.href;

  try {
    const target = new URL(returnTo, origin);
    if (target.origin !== origin || target.pathname === '/auth/callback')
      return destination.href;
    if (target.pathname === '/') target.pathname = '/calculators';
    return target.href;
  } catch {
    return destination.href;
  }
}
