import { z } from 'zod';

export const publicCalculatorSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1),
  calculatorVersionId: z.uuid(),
  version: z.number().int().positive(),
  modelVersionId: z.uuid(),
});

export const publicCalculatorsSchema = z.array(publicCalculatorSchema);

export type PublicCalculator = z.infer<typeof publicCalculatorSchema>;
