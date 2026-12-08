import type { z } from 'zod';
import type { appUserSchema } from '@/schemas/auth.schema';

export type AppUser = z.infer<typeof appUserSchema>;

export interface ApplicationRouteContext {
  isAuthenticated: boolean;
  user: AppUser | undefined;
}
