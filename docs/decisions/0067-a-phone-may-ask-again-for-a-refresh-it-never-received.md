# 0067 — A phone may ask again, once, for a refresh whose answer it never received

**Status:** Accepted · **Date:** 2026-12-11 · **Supersedes:** — · **Superseded by:** —

## Context

A mobile session's refresh token rotates on every use, and a token presented after it was rotated is taken as stolen: the whole session family is revoked and the person is signed out. That rule is what makes a copied refresh token worthless once the real app has refreshed.

It has a cost that showed in testing. A rotation can commit on the server while its answer never reaches the phone: the connection drops, or the gateway's deadline runs out while identity is still working. The app then holds only the old token. Its next attempt is, by the rule, a replay, and a person who did nothing wrong is signed out everywhere.

The browser apps had the same problem from two tabs refreshing at once, and solved it with a ten-second window in which a just-rotated token answers "already rotated" and the tab retries with the cookie it now holds. That answer does not carry to a phone: a phone whose answer was lost holds nothing new, and the successor exists on the server only as a hash, so it cannot be handed out again.

The real alternatives were to keep strict rotation and accept the sign-outs; to accept any just-rotated token for ten seconds, which hands a thief a session after every rotation; or to accept it only from the phone the session lives on.

## Decision

Within ten seconds of a mobile session's rotation (`REFRESH_RACE_GRACE_MS`), the rotated token may be presented again, **once**, and only **with the device token of the install the session is bound to**.

- **The successor nobody received is revoked** with the reason `REISSUED`, and a new successor is opened in the same family with the same `expires_at`. A session is never extended.
- **Only while the successor is live and was never itself rotated.** If it was used, the app did receive it, and the old token coming back is a replay.
- **Without the bound device's token, or with another device's, nothing changes:** it is a replay, the family is revoked, and `REFRESH_TOKEN_REPLAY_DETECTED` is written, as before.
- **A second attempt in the same window is a replay.** So is presenting a successor that was revoked as `REISSUED`.
- **It is audited as its own action,** `REFRESH_TOKEN_REISSUED`, with how long after the rotation it came.
- **A refresh that rotated nothing is not this case.** One that gave up waiting for a lock answers `503` and is simply retried.

The browser apps' rule is unchanged.

## Consequences

- A lost answer no longer signs a person out, provided the app sends its device token with a refresh. Until the app does, a mobile retry gets no grace and behaves exactly as before, so the server can ship first.
- **A copied refresh token alone gains nothing.** The window is open only to someone who also holds the install's device secret, and that person already holds the phone's identity.
- **Someone with both can take a session for a short time.** The real app's successor is then `REISSUED`, so its next refresh, at most one access-token lifetime later, is a replay: the family is revoked and both are signed out. The theft surfaces later than it would have, by up to that lifetime.
- Two values join the stored vocabulary: a session's revoked reason `REISSUED` and the audit action `REFRESH_TOKEN_REISSUED`.
- A mobile refresh is no longer an anonymous call. A phone whose device token has expired must renew it before it can use the window; a plain refresh still works without one.
- The failure mode to watch: `REFRESH_TOKEN_REISSUED` in volume for one account. Once is a lost answer; a steady stream is a client refreshing badly, or someone probing.

## See also

- [0003](./0003-anonymous-device-is-the-primary-identity.md) — the install's own credential, which this rule leans on: a mobile session lives on one device.
- [0043](./0043-access-tokens-are-asymmetrically-signed.md) — the access token whose lifetime bounds how late a theft is noticed.
