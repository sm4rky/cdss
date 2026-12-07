import type { UserManagerSettings } from 'oidc-client-ts'

export const authConfig = {
    authority: import.meta.env.VITE_COGNITO_ISSUER,
    client_id: import.meta.env.VITE_COGNITO_APP_CLIENT_ID,
    redirect_uri: import.meta.env.VITE_COGNITO_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
} satisfies UserManagerSettings