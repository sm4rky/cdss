import { z } from 'zod';
import {
  paginatedSchema,
  paginationQuerySchema,
} from '@/schemas/pagination.schema';

const timestamp = z.iso.datetime({ offset: true });
export const notificationSchema = z.object({
  id: z.uuid(),
  type: z.string(),
  title: z.string(),
  body: z.string(),
  data: z.json(),
  readAt: timestamp.nullable(),
  createdAt: timestamp,
});
export const readNotificationSchema = notificationSchema.extend({
  readAt: timestamp,
});
export const notificationsQuerySchema = paginationQuerySchema;
export const notificationsPageSchema = paginatedSchema(notificationSchema);
export type AppNotification = z.infer<typeof notificationSchema>;
export type NotificationsQuery = z.input<typeof notificationsQuerySchema>;
export type NotificationsPage = z.infer<typeof notificationsPageSchema>;
