import axios from 'axios';
import { z } from 'zod';
const responseSchema = z.object({
  code: z.string().optional(),
  reason: z.string().optional(),
  field: z.string().optional(),
  message: z.union([z.string(), z.array(z.string())]),
});
export interface CalculatorApiError {
  status?: number;
  field?: string;
  messages: string[];
}
// Keep the backend's row path for future form-level error mapping. Do not wrap
// Axios failures in API functions: callers may need status, headers and cancellation.
export function getCalculatorApiError(error: unknown): CalculatorApiError {
  if (error instanceof z.ZodError)
    return {
      messages: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  if (axios.isAxiosError(error)) {
    const parsed = responseSchema.safeParse(error.response?.data);
    if (parsed.success)
      return {
        status: error.response?.status,
        field: parsed.data.field,
        messages: [
          ...(Array.isArray(parsed.data.message)
            ? parsed.data.message
            : [parsed.data.message]),
          ...(parsed.data.code === 'INVALID_BASE_MODEL_SCORING' &&
          parsed.data.reason
            ? [parsed.data.reason]
            : []),
        ],
      };
    return {
      status: error.response?.status,
      messages: ['The request could not be completed. Please try again.'],
    };
  }
  return {
    messages: ['The request could not be completed. Please try again.'],
  };
}
