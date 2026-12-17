import { z } from 'zod';

const publicKey = z.string().regex(/^[A-Za-z0-9_-]{87}$/);
export const pushConfigSchema = z.discriminatedUnion('enabled', [
  z.object({ enabled: z.literal(false), publicKey: z.null() }),
  z.object({ enabled: z.literal(true), publicKey }),
]);
export const pushEndpointSchema = z.strictObject({
  endpoint: z
    .url()
    .max(2048)
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          url.protocol === 'https:' &&
          !url.username &&
          !url.password &&
          !value.includes('#')
        );
      } catch {
        return false;
      }
    }, 'A HTTPS push endpoint without credentials or fragments is required'),
});
export const registerPushSubscriptionSchema = pushEndpointSchema.extend({
  expirationTime: z.number().int().nonnegative().nullable().optional(),
  keys: z.strictObject({
    p256dh: publicKey,
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});
export const registeredPushSubscriptionSchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type PushConfig = z.infer<typeof pushConfigSchema>;
export type PushEndpointRequest = z.infer<typeof pushEndpointSchema>;
export type RegisterPushSubscriptionRequest = z.infer<
  typeof registerPushSubscriptionSchema
>;
export type RegisteredPushSubscription = z.infer<
  typeof registeredPushSubscriptionSchema
>;
