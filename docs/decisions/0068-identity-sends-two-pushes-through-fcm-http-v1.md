# 0068 — Identity sends two kinds of push, straight to FCM's HTTP v1 API

**Status:** Accepted · **Date:** 2026-12-18 · **Supersedes:** — · **Superseded by:** —

## Context

The Android app shows local notifications already: the walk's ongoing notice and a pack download's progress. Nothing reaches a phone from the server. `devices.push_token` exists and `PATCH /devices/me` accepts one, but the app never sends a token and no service sends a push.

Two notices need the server. Only the server knows when an area's offline pack has changed, and only the server knows when an account was used somewhere else. A third planned notice, "you are near a place you saved", is the phone's own business and stays local.

There were two real ways to send:

- **Expo's push service** takes an Expo token and forwards to FCM. It is one HTTP call and gives receipts, but every message passes through a third party, and the FCM key has to live in EAS.
- **FCM's HTTP v1 API** takes the device's own FCM token and a short-lived OAuth token minted from a service account. Nobody sits in between, and there is no EAS dependency. The cost is our own token-minting and error handling.

The text has to be in the person's language. A notification message is drawn by the system even when the app is killed, which matters on phones such as MIUI that are quick to kill apps. A data-only message needs the app's JavaScript to wake up and draw it. A notification message, though, has to be written in the right language before it is sent, and the server only knows `content_locale`, which is the narration language and is never used for the UI.

## Decision

- **The sender is identity,** because it owns the devices, their tokens and the account events. It calls `https://fcm.googleapis.com/v1/projects/<FCM_PROJECT_ID>/messages:send` with an access token from a service account (`FCM_SERVICE_ACCOUNT_JSON`, a secret). It sends one request per token, a few at a time.
- **The token is the FCM registration token,** from `expo-notifications`' `getDevicePushTokenAsync()`. The app sends it in `PATCH /devices/me` once notifications are allowed, and again whenever it changes. A send that answers `UNREGISTERED`, or `INVALID_ARGUMENT` on the token, clears it.
- **Notification messages, written by the server** in the device's **UI language** (`devices.ui_locale`, which the app sets). If that is missing or not a launch language, the message is in English. Each message carries a data part (`{ kind, … }`) that the app uses to route a tap.
- **The two kinds**, each on its own Android channel, so a person can turn either off in the system settings without a setting of ours:
  - **`pack-update`** (channel `pack-updates`): an area whose offline pack is on the phone has a newer map pack or content dataset. The phone reports which areas it holds (`PUT /devices/me/packs`). A daily job at 09:00 sends one notice per area that changed since the last notice for it. The job's first run for an area only records where it stands and sends nothing.
  - **`account-security`** (channel `account-security`): the account signed in on another device, or its password changed. It goes to the account's other Android devices that have a token. It is never sent to the device that caused it.
- **Only unrevoked devices are pushed.** A security notice goes to a device whose current claim is the account at the time of sending.

## Consequences

- No third party sees a message. We own the token-minting, the per-token error handling and a fake sender for development and tests.
- The server learns which areas' packs a phone holds. That is new personal data, kept with the device and deleted with it, and the privacy text has to say so.
- One request per token is fine at pilot scale, but a large audience needs FCM topics or batching. This is marked `ponytail:` at the sender.
- The firebase project, its `google-services.json` and the service account are the product owner's to create. Without them, a development build registers no token and nothing is sent.
- A phone that kills background apps may still miss pushes. The notice is a convenience: the pack screen and the account's devices list stay the truth.

## See also

- [0003](./0003-anonymous-device-is-the-primary-identity.md) — the device row the token and packs hang on.
- [0049](./0049-transactional-email-via-resend-metadata-only.md) — email, the other channel; a security notice is in addition to the emails identity already sends, never in place of them.
