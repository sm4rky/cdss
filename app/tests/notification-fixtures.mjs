import { createECDH, randomBytes } from 'node:crypto';
const key = createECDH('prime256v1'); key.generateKeys();
export const id = '00000000-0000-4000-8000-000000000001';
export const userId = '00000000-0000-4000-8000-000000000002';
export const timestamp = '2026-12-17T12:00:00.000Z';
export const config = { enabled: true, publicKey: key.getPublicKey().toString('base64url') };
export const request = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/test', expirationTime: null,
  keys: { p256dh: config.publicKey, auth: randomBytes(16).toString('base64url') },
};
export const registered = { id, createdAt: timestamp };
export const notification = {
  id, type: 'TRAINING_SUCCEEDED', title: 'Training completed', body: 'Your training results are ready.',
  data: { url: `/training/${id}` }, readAt: null, createdAt: timestamp,
};
export const read = { ...notification, readAt: timestamp };
export const page = { items: [notification], total: 1, page: 1, pageSize: 10, totalPages: 1 };
