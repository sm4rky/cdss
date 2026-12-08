import { z } from 'zod';

export const appUserSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  role: z.enum(['PUBLIC', 'CLINICIAN']),
});
