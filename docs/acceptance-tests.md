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

## Extra tests (not in the official plan)

- **Order snapshot:** a placed order is created in `PENDING_PAYMENT` with name and price snapshots, totals and the
  first status-history row.
- **Idempotency:** sending `POST /orders` again with the same `Idempotency-Key` from the same customer returns the
  original order instead of creating a second one.
