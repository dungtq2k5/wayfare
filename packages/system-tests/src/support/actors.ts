import { LEGAL_DOCUMENT_VERSIONS } from '@wayfare/contracts';
import { RUN, SYSTEM } from './env';
import { Client } from './http';
import { mailToken } from './mailpit';

/** The super admin `pnpm system:prepare` bootstraps, signed in on the console. */
export async function superAdmin(): Promise<Client> {
  const admin = new Client('console');
  await admin.call('the super admin signs in', 'POST', '/auth/login', {
    body: SYSTEM.superAdmin,
  });
  return admin;
}

/** A newly registered device, its bearer set, as the app holds it. */
export async function newDevice(
  what: string,
): Promise<Client & { deviceId: string; secret: string }> {
  const device = new Client('mobile');
  const registered = await device.data<{
    deviceId: string;
    deviceSecret: string;
    accessToken: string;
  }>(`${what}: register a device`, 'POST', '/devices', {
    status: 201,
    body: {
      platform: 'ANDROID',
      appVersion: SYSTEM.appVersion,
      contentLocale: 'en',
      privacyPolicyVersion: LEGAL_DOCUMENT_VERSIONS.PRIVACY_POLICY,
    },
  });
  device.bearer = registered.accessToken;
  return Object.assign(device, { deviceId: registered.deviceId, secret: registered.deviceSecret });
}

const PASSWORD = 'correct horse battery';

/** A console account that signed up and confirmed its email from the mail Mailpit caught. */
export async function newVerifiedUser(
  what: string,
  label: string,
): Promise<Client & { email: string }> {
  const email = `system-${label}-${RUN}@example.com`;
  const user = new Client('console');
  await user.call(`${what}: sign up`, 'POST', '/auth/register', {
    status: 201,
    body: {
      email,
      password: PASSWORD,
      preferredLocale: 'en',
      termsVersion: LEGAL_DOCUMENT_VERSIONS.TERMS_OF_SERVICE,
    },
  });
  const token = await mailToken(email, /Confirm your email/, `${what}: the verification mail`);
  await user.call(`${what}: verify the email`, 'POST', '/auth/email/verify', { body: { token } });
  // The verified-email claim rides the next access token.
  await user.call(`${what}: refresh after verifying`, 'POST', '/auth/refresh');
  return Object.assign(user, { email });
}

/** Signs `email` in afresh, on a new console client. */
export async function signIn(what: string, email: string): Promise<Client> {
  const user = new Client('console');
  await user.call(`${what}: sign in`, 'POST', '/auth/login', {
    body: { email, password: PASSWORD },
  });
  return user;
}
