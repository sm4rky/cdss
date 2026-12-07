import { useAuth } from 'react-oidc-context';

export function useLogin() {
    // Get the sign-in function from the AuthProvider in main.tsx.
    const { signinRedirect } = useAuth();

    // Call this when the user clicks a login button.
    function login(returnTo: string) {
        return signinRedirect({
            // Remember where to go after login.
            // The callback reads this value from user.state.
            state: { returnTo },
        });
    }

    return { login };
}