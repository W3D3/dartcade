# Supporter badge

A badge for people who donated. The owner's words: "it is not a purchase, it just shows that you donated,
nothing more". No price, no tiers, nothing in a game. Behind `support.badge.enabled` (admins by default).

## The badge

- Perk kind `badge` in `backend/src/shared/progression.ts`: `badge.none` (everyone's default) and
  `badge.supporter`, unlocked by `{ grant: 'supporter' }`, which play never reaches. Not `obtainable`, so
  only a holder sees it listed.
- Held as a `user_unlocks` row, worn as `Equipped.badge`. Nobody is shown as a donor until they wear it
  (Customise → Badge). Worn, a chip sits next to the name wherever the card's look shows (profile card,
  Profile page, account menu).
- Given and taken in one place, `grantSupporter` / `revokeSupporter` (`backend/src/db/progression.ts`).
  Taking it back also takes it off the card.

## Ways to get it

1. **An admin gives it** on `#/admin/users` with a note (audit `user.supporter.grant` / `.remove`).
2. **A webhook reports a payment** whose email is a verified account's (case-insensitive). The account
   gets the badge at once.
3. **The donor claims it** from Settings → Profile when they paid with another email. They type the
   address. If an unmatched donation has it, a one-time link (valid an hour, stored hashed, tied to the
   signed-in account that asked) is mailed there. The answer is the same either way, so the form tells
   nobody whether an address donated. The mail never names the account that asked. Five requests an
   hour per account.
4. **An admin hands an unmatched donation** to an account on `#/admin/donations` (masked email, kind,
   provider, date; never the amount). Audit `user.supporter.assign`.

Any payment of any amount counts, once (unique per provider and its payment id). There is no refund
webhook, so taking the badge back after a refund is the admin's job (1).

## Storage (migration 097)

- `supporter_donations`: provider, external id (unique per provider), kind, email (lower case, only
  while unmatched: a match drops it), amount in cents and currency (admins' bookkeeping only), received
  at, matched account (cascade on delete) and when.
- `supporter_claims`: token hash, account, email, expiry.
- The 5-minute sweep deletes unmatched donations after 12 months and expired claim links.
- `backend/src/legal/defaults/privacy.md` says what is stored, why and for how long. Operators who
  override `LEGAL_DIR` must add the same.

## Providers

`DonationProvider` (`backend/src/supporters/provider.ts`) reads one platform's request into a
`Donation`; storing it and giving the badge are the same for every platform. Only Ko-fi is built.
Adding PayPal or Patreon is a provider, its route in `api/supporters.ts` and its spec entry.

## Ko-fi

Source: Ko-fi's "How to use Webhooks" help article,
https://help.ko-fi.com/hc/en-us/articles/360004162298. Ko-fi's help site refuses automated reads, so
the field list was checked against public integrations of the same webhook (for example
https://github.com/LEv145/Ko-Fi-WebHook-Alerts-For-Discord/blob/main/webhook.py and
https://apis.io/apis/ko-fi/ko-fi-webhook/). Check the article before relying on a field not listed here.

- A `POST`, `application/x-www-form-urlencoded`, one field `data` holding the event as JSON.
- Fields used: `verification_token` (the creator's token from the webhook settings: the only proof the
  request is Ko-fi's), `message_id`, `kofi_transaction_id` (the payment, our idempotency key), `type`
  (`Donation`, `Subscription`, `Shop Order`, `Commission`), `email`, `amount` (a string like `"3.00"`),
  `currency`. Others (`from_name`, `message`, `is_public`, `is_subscription_payment`, `shop_items`, …)
  are ignored and not stored.
- Ko-fi expects a 200-range answer and retries otherwise. The route answers 204 at once.

Route `POST /api/webhooks/kofi`:

- 404 while `KOFI_WEBHOOK_TOKEN` is unset.
- The token is compared in constant time (both sides hashed first), before the rest of the shape is
  checked; a wrong one is 401 `{ "error": "unauthorized" }`, nothing more.
- A body that isn't Ko-fi's shape (strict zod parse) is 400. Body limit 64 KB, rate limited per IP.
- The log line names the provider, the kind and whether it was new and matched; never the email or the
  token.
