'use client';

import { usersMe } from '@wayfare/api-client';
import { Button } from '@wayfare/ui/button';
import { Card } from '@wayfare/ui/surfaces';
import { CircleCheck, Link2Off } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { readPageCookie } from '@wayfare/ui/cookies';
import { SIGNED_IN_MARKER } from '../client/cookies';
import { useConsole } from '../i18n/provider';

/**
 * Who this browser is signed in as, when a link answered for another account (K8, `sameAccount`
 * false): `null` when it holds no session.
 */
export async function signedInEmail(): Promise<string | null> {
  if (readPageCookie(SIGNED_IN_MARKER) === null) return null;
  return usersMe().then(
    ({ data }) => data.user.email,
    () => null,
  );
}

/**
 * One result and one next step (C2b, C4a–C4f), centred: an outcome, not a form. The icon says which
 * outcome, in a muted circle — an undone change or a stopped recovery isn't a success.
 */
export function ResultCard({
  icon: Icon = CircleCheck,
  title,
  body,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center gap-3 text-center">
      <span
        aria-hidden
        className={`flex size-12 items-center justify-center rounded-full bg-muted ${
          // A done result's icon in the primary colour; an undone or stopped one stays muted.
          Icon === CircleCheck ? 'text-primary' : 'text-muted-foreground'
        }`}
      >
        <Icon className="size-6" />
      </span>
      <h1 className="text-base font-semibold text-foreground">{title}</h1>
      <p className="text-sm text-muted-foreground">{body}</p>
      {action === undefined ? null : <div className="mt-2 w-full">{action}</div>}
    </Card>
  );
}

/** C4f: expired and already-used links share one message. */
export function ExpiredLink() {
  const { t } = useConsole();
  return (
    <ResultCard
      icon={Link2Off}
      title={t('link.expired.title')}
      body={t('link.expired.body')}
      action={<ActionLink href="/sign-in">{t('forgot.back')}</ActionLink>}
    />
  );
}

/** A result's one next step. */
export function ActionLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button asChild className="w-full">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

/** While a link's call runs: the card's place, said in words. */
export function LinkWorking() {
  const { t } = useConsole();
  return (
    <Card role="status" className="text-sm text-muted-foreground">
      {t('link.working')}
    </Card>
  );
}
