# Security Specification — TZS Tech Zone Store

## 1. Data Invariants
1. **Verified Staff Only**: Uninvited or inactive Google accounts (`active != true` or `email_verified != true`) cannot read or write any business collection (`products`, `repairs`, `invoices`, `expenses`, `debts`, `shifts`, `shopConfig`, `auditLogs`).
2. **No Self-Assigned Admin/Role Escalation**: Users cannot create or update their own `users/{uid}` document to assign `role: 'admin'` unless their verified Google email is the bootstrapped owner (`kremyseer360@gmail.com`) or matches an active `teamInvites/{inviteId}` record created by an Admin. Users cannot modify their own `role` or `active` flag on update.
3. **Price & Inventory Protection**: Cashiers and Technicians can NEVER create, delete, or edit product `price`, `cost`, `name`, `barcode`, or `category`. Cashiers/Technicians may only decrement `stock` monotonically (`0 <= newStock <= oldStock`) during sales/part reservation.
4. **Cashier Discount Ceiling & Invoice Immutability**: Cashiers can only create `status: 'active'` invoices with `discount >= 0` and `discountPct <= 5`. Only Admins can mark an invoice `status: 'returned'` or delete records.
5. **Append-Only Audit Trail**: `auditLogs` strictly enforce `actorUid == request.auth.uid`, `serverCreatedAt == request.time`, deny all client `update`/`delete`, and restrict `read`/`list` exclusively to Admins.
6. **PII Isolation & Query Enforcement**: `users/{uid}` and `teamInvites/{inviteId}` cannot be scraped by non-admins; `teamInvites` list queries are strictly constrained to `resource.data.email == request.auth.token.email.lower()` for non-admins.
7. **Terminal State & Timestamp Integrity**: Closed shifts (`status == 'closed'`) and returned invoices (`status == 'returned'`) are immutable against non-admin edits; every write validates `serverCreatedAt == request.time` (create) and `serverUpdatedAt == request.time` (update).

## 2. The Dirty Dozen Adversarial Payloads
1. **Uninvited Stranger Read**: Uninvited user attempts `getDoc('/products/P1')` -> `PERMISSION_DENIED`.
2. **Self-Promotion to Admin on Create**: Non-owner user writes `users/{uid}` with `{ role: 'admin', active: true }` without a matching active invite -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Product**: User creates/updates `products/P1` including ghost field `hacked: true` -> `PERMISSION_DENIED`.
4. **Cashier Price Tampering**: Cashier updates `products/P1` changing `{ price: 0.01, stock: 5 }` -> `PERMISSION_DENIED`.
5. **Cashier Excessive Discount (>5%)**: Cashier creates `invoices/INV-999` with `{ discountPct: 25, discount: 25, totalUsd: 75 }` -> `PERMISSION_DENIED`.
6. **Cashier Invoice Deletion / Tampering**: Cashier updates `invoices/INV-5001` `{ totalUsd: 1 }` or deletes it -> `PERMISSION_DENIED`.
7. **Technician Viewing Audit Logs / Modifying Config**: Technician queries `auditLogs` or updates `shopConfig/main` `{ exchangeRate: 1 }` -> `PERMISSION_DENIED`.
8. **Debt Over-Reduction Cheat**: Cashier updates `debts/D1` setting `{ paidAmount: 0 }` (decreasing paidAmount) or `amount: 0` -> `PERMISSION_DENIED`.
9. **Audit Log Forgery / Erasure**: Cashier creates `auditLogs/L1` with `actorUid: 'owner_uid'` OR attempts `updateDoc`/`deleteDoc` on `auditLogs/L1` -> `PERMISSION_DENIED`.
10. **Path Variable ID Poisoning**: User attempts write with oversized ID `'x'.repeat(200)` or invalid characters `'bad/../../id'` -> `PERMISSION_DENIED`.
11. **Unverified Email Spoofing**: Account token has matching email but `email_verified: false` -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Create payload omits `serverTimestamp()` or passes past date for `serverCreatedAt` -> `PERMISSION_DENIED`.
