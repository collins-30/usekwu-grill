# Acceptance tests

From the project test plan. Each test ID is referenced in the automated tests (API: `services/api/tests`,
app: `apps/mobile/test`) so it is easy to see what covers it.

## Shopping

| ID      | Test                                                | Expected result                                                                | Notes                                                                               |
| ------- | --------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| SHOP-01 | Open each business line and browse products.        | Only active, available products are shown.                                     | Business line = menu category for now.                                              |
| SHOP-02 | Select sizes, proteins and extras.                  | Correct variants and add-on prices appear in the total.                        | No soups yet: test with grill sizes plus Extra Chips.                               |
| SHOP-03 | Change a product price after adding it to the cart. | Checkout refreshes the total and requires customer confirmation if it changed. | `POST /orders` returns `409 PRICE_CHANGED` with the new quote; no order is created. |
| SHOP-04 | Submit an address outside enabled delivery zones.   | Checkout is blocked or the customer is offered a valid alternative.            | `422 ZONE_UNAVAILABLE`.                                                             |
| SHOP-05 | Tamper with the amount sent from the app.           | Backend ignores the supplied total and recalculates it.                        |                                                                                     |
| SHOP-06 | Attempt checkout with an unavailable item.          | The order cannot proceed until the cart is corrected.                          | `422 CART_INVALID` listing each problem line.                                       |

## Auth

| ID      | Test                                               | Expected result                                   | Notes                                                  |
| ------- | -------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------ |
| AUTH-03 | Try to access another customer's address or order. | Access is denied and no private data is returned. | The API answers `404`, as if the record did not exist. |

## Payments

API tests: `card-payments`, `monnify-webhook`, `payment-checks`, `transfer-payments` and `admin-payments` in
`services/api/tests` (Monnify is replaced by a fake that signs webhooks like the real one). App tests:
`apps/mobile/test/payments`.

| ID     | Test                                       | Expected result                                                                                                                                  | Notes                                                                                                                                        |
| ------ | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| PAY-01 | Complete a successful card payment.        | The server verifies amount, currency and reference; the order becomes paid once.                                                                 | The webhook body is never trusted: the API asks Monnify for the status first. Manual check below.                                            |
| PAY-02 | Complete a successful bank transfer.       | The verified confirmation (manager enters the POS receipt reference and amount) updates the payment and order; the order enters the staff queue. | A receipt reference can be used once (`409 RECEIPT_ALREADY_USED`); every confirmation and refusal is logged with the manager's name.         |
| PAY-03 | Close the app before the payment callback. | The webhook (or the API's own check) still verifies the payment and confirms the order.                                                          | If the webhook is also lost, the background check finds the payment within minutes. Manual check below.                                      |
| PAY-04 | Send a forged webhook.                     | It is rejected (`401`), logged as `WEBHOOK_REJECTED`, and nothing changes.                                                                       | HMAC-SHA512 over the exact request bytes; optional IP allow-list (`MONNIFY_WEBHOOK_IPS`, `403`).                                             |
| PAY-05 | Deliver the same webhook several times.    | The order is confirmed exactly once, with one history row and one success event.                                                                 | Also covers the webhook and the status check arriving at the same moment.                                                                    |
| PAY-06 | Pay the wrong amount or currency.          | The order is not confirmed; the payment is flagged for review.                                                                                   | Shows as **Needs review** in admin. A transfer amount that doesn't match is refused (`422 TRANSFER_AMOUNT_MISMATCH`).                        |
| PAY-07 | Leave an order unpaid past its deadline.   | The order is cancelled automatically, once, with a history note.                                                                                 | 30 minutes (card; up to 70 while a checkout link is open) or 2 hours (transfer). Monnify is asked first, so a paid order is never cancelled. |
| PAY-08 | Pay after the order was cancelled.         | The money is recorded, flagged as a late payment for a refund, and the order is never fulfilled.                                                 | Same for a second payment on an already-paid order.                                                                                          |
| PAY-09 | Payment provider is unreachable.           | Nothing is marked paid or failed; the app shows "pending"; the payment is confirmed once the provider is back.                                   | The background check retries with back-off (1, 2, 4 … 60 minutes). Manual check below.                                                       |
| PAY-10 | Refund a late payment.                     | A manager refunds it once; the payment becomes `REFUNDED` when Monnify confirms.                                                                 | Only late card payments can be refunded. Needs refunds enabled on the Monnify account (not yet tested against the sandbox).                  |

## Release

| ID     | Test                                                  | Expected result                                                 | Notes                                                                                               |
| ------ | ----------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| REL-04 | Return from the payment page without the server's OK. | The app never shows success until the API confirms the payment. | Coming back from the card page or a network error shows "pending", never "confirmed". Widget tests. |

## Manual checks against the Monnify sandbox

Run these with the **release** Android build pointing at the hosted API. Test card: `4111 1111 1111 1111`, expiry
`10/27`, CVV `123`, PIN `1234`.

**PAY-01: card payment**

1. Place an order in the app and tap **Pay with card**. Pay with the test card.
2. The app shows **Payment confirmed**; in admin the order is **Confirmed** with one card payment.
3. Railway > api > Logs shows `Monnify webhook handled` with `outcome: confirmed`.

**PAY-03: app closed before the callback**

1. Place an order, tap **Pay with card** and enter the card details.
2. As soon as you submit, before the page returns to the app, swipe the app away (close it fully).
3. Wait a minute and check admin: the order is **Confirmed**. Reopen the app: My Orders shows it as paid.

**PAY-09: provider outage**

1. Place an order and tap **Pay with card**. Wait for the checkout page, but don't pay yet.
2. In Railway > api > Variables, change `MONNIFY_BASE_URL` to `https://sandbox.monnify.invalid` and deploy. Wait
   until the new deploy is Active. The API can no longer ask Monnify anything.
3. Now pay on the checkout page. The app shows **Payment pending**, never confirmed; admin still shows the order as
   awaiting payment.
4. Start a card payment for another new order: the app says "We couldn't reach the card payment service. Please try
   again." and nothing is marked paid.
5. Put `MONNIFY_BASE_URL` back to `https://sandbox.monnify.com` and deploy. Within a few minutes the order from
   step 3 is **Confirmed** (Monnify's webhook retry or the background check).

### Results

| Date       | Build                               | Test                                              | Result |
| ---------- | ----------------------------------- | ------------------------------------------------- | ------ |
| 2026-12-28 | Android release 0.1.0+1, hosted API | PAY-01 card payment (sandbox)                     | Passed |
| 2026-12-28 | Android release 0.1.0+1, hosted API | PAY-02 transfer confirmed with a POS receipt      | Passed |
| 2026-12-28 | Android release 0.1.0+1, hosted API | Reusing the same receipt on another order refused | Passed |
| 2026-12-28 | Android release 0.1.0+1, hosted API | PAY-03 app closed before the callback             | To do  |
| 2026-12-28 | Android release 0.1.0+1, hosted API | PAY-09 provider outage                            | To do  |

## Extra tests (not in the official plan)

- **Order snapshot:** a placed order is created in `PENDING_PAYMENT` with name and price snapshots, totals and the
  first status-history row.
- **Idempotency:** sending `POST /orders` again with the same `Idempotency-Key` from the same customer returns the
  original order instead of creating a second one.
