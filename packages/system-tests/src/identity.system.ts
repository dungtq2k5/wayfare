// identity through the gateway: a device registers and trades its secret for a token; a person
// signs up, confirms the email identity sent through Mailpit, and signs in with the account.
import { describe, expect, it } from 'vitest';
import { newDevice, newVerifiedUser, signIn } from './support/actors';
import { Client } from './support/http';

describe('identity', () => {
  it('registers a device and exchanges its secret for a token', async () => {
    const device = await newDevice('device');
    const exchange = new Client('mobile');
    const token = await exchange.data<{ accessToken: string }>(
      'device: exchange the secret',
      'POST',
      '/devices/token',
      {
        body: { deviceId: device.deviceId, deviceSecret: device.secret },
      },
    );
    expect(token.accessToken).toMatch(/^ey/);
  });

  it('signs up, confirms the email from the mail it sent, and signs in', async () => {
    const user = await newVerifiedUser('sign-up', 'identity');
    const me = await user.data<{ user: { email: string; isEmailVerified: boolean } }>(
      'sign-up: read me',
      'GET',
      '/users/me',
    );
    expect(me.user).toMatchObject({ email: user.email, isEmailVerified: true });
    const again = await signIn('sign-in', user.email);
    const meAgain = await again.data<{ user: { email: string } }>(
      'sign-in: read me',
      'GET',
      '/users/me',
    );
    expect(meAgain.user.email).toBe(user.email);
  });
});
