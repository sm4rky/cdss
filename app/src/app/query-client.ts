import { QueryClient } from '@tanstack/react-query';

// One cache for this application instance, shared across renders.
export const queryClient = new QueryClient();
