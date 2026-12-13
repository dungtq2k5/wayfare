import { newId } from '@wayfare/contracts';

// Where the stack answers: the dev ports by default, so the suite runs as-is against the images
// (`docker compose --profile apps up`) or services booted on the host from dist.
const read = (name: string, fallback: string): string => process.env[name] ?? fallback;

/** The gateway's origin (no prefix), Mailpit's and the NATS monitor's. */
export const SYSTEM = {
  gateway: read('SYSTEM_GATEWAY_URL', 'http://localhost:13000'),
  mailpit: read('SYSTEM_MAILPIT_URL', 'http://localhost:8025'),
  natsMonitor: read('SYSTEM_NATS_MONITOR_URL', 'http://localhost:18222'),
  /** The five services' ops ports, for `/health/ready`. */
  ops: {
    identity: read('SYSTEM_IDENTITY_OPS_URL', 'http://localhost:3101'),
    catalog: read('SYSTEM_CATALOG_OPS_URL', 'http://localhost:3102'),
    narration: read('SYSTEM_NARRATION_OPS_URL', 'http://localhost:3103'),
    billing: read('SYSTEM_BILLING_OPS_URL', 'http://localhost:3104'),
    analytics: read('SYSTEM_ANALYTICS_OPS_URL', 'http://localhost:3105'),
  },
  /** The super admin `bootstrap:super-admin` made (`pnpm system:prepare`). */
  superAdmin: {
    email: read('BOOTSTRAP_SUPER_ADMIN_EMAIL', 'superadmin@wayfare.local'),
    password: read('BOOTSTRAP_SUPER_ADMIN_PASSWORD', 'super admin pass 1'),
  },
  /** The app version a mobile client declares; at or above the gateway's floor. */
  appVersion: read('SYSTEM_APP_VERSION', '9.9.9'),
  /** An origin the gateway's CORS list allows: the socket handshake checks it. */
  socketOrigin: read('SYSTEM_SOCKET_ORIGIN', 'http://localhost:5173'),
} as const;

/** Unique within a run and across runs on the same stack: names, emails and codes never collide. */
export const RUN = newId().slice(-12);
