export function getCognitoLogoutUrl(
  domain: string,
  clientId: string,
  logoutUri: string,
): string {
  const url = new URL(domain);
  if (
    url.protocol !== 'https:' ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password
  ) {
    throw new Error('Cognito domain must be an HTTPS origin.');
  }
  if (!clientId.trim()) throw new Error('Cognito app client ID is required.');
  const destination = new URL(logoutUri);
  if (
    !['http:', 'https:'].includes(destination.protocol) ||
    destination.username ||
    destination.password
  ) {
    throw new Error('Invalid sign-out return URL.');
  }
  url.pathname = '/logout';
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('logout_uri', destination.href);
  return url.href;
}
