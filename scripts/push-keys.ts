/**
 * Prints a new key pair for push notifications, as lines for .env:
 *
 *   npm run push:keys >> .env        then restart the app
 *
 * The public key is what browsers subscribe with; the private key signs
 * what the server sends. Generate them once per installation and keep them:
 * a new pair signs out every device from notifications (each one subscribes
 * again, by itself, the next time the app is opened on it).
 */
import { generateVapidKeys } from "../packages/services/src/web-push";

const { publicKey, privateKey } = generateVapidKeys();
console.log(`# ---- Push notifications (generated ${new Date().toISOString().slice(0, 10)}) ----`);
console.log(`VAPID_PUBLIC_KEY="${publicKey}"`);
console.log(`VAPID_PRIVATE_KEY="${privateKey}"`);
