import { SYSTEM } from './env';
import { waitFor } from './wait';

interface MailSummary {
  readonly ID: string;
  readonly Subject: string;
  readonly To: readonly { Address: string }[];
}

/** The token in the newest mail to `address` whose subject matches, from its link's `#token=`. */
export async function mailToken(address: string, subject: RegExp, what: string): Promise<string> {
  return waitFor(`${what}: a mail to ${address} matching ${subject}`, async () => {
    const list = (await (
      await fetch(
        `${SYSTEM.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=50`,
      )
    ).json()) as {
      messages: MailSummary[];
    };
    const mail = list.messages.find((message) => subject.test(message.Subject));
    if (mail === undefined) return undefined;
    const full = (await (await fetch(`${SYSTEM.mailpit}/api/v1/message/${mail.ID}`)).json()) as {
      Text: string;
    };
    return /#token=([^\s&]+)/.exec(full.Text)?.[1];
  });
}
