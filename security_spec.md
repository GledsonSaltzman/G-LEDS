# G-leds Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Verified Identity Gate**: Every read or write requires an authenticated user with `request.auth.token.email_verified == true`.
2. **Registered Seller Consistency**: No quote, customer, boleto, or custom product may be created unless the caller has a valid seller profile at `/sellers/$(request.auth.uid)` and `sellerId == request.auth.uid`.
3. **Zero Privilege Escalation**: A non-admin seller creating `/sellers/{uid}` MUST have `role == 'vendedor'` and `active == true`, and can NEVER alter `role`, `active`, `uid`, or `createdAt` on update.
4. **PII Isolation**: Seller profiles (`/sellers`), customer records (`/customers`), quotes (`/quotes`), and boletos (`/boletos`) contain PII (`email`, `phone`, `document`, `address`) and are strictly restricted to the owning seller (`sellerId == request.auth.uid`) or verified admin (`isAdmin()`).
5. **Terminal State Locking**: Once a quote reaches `status == 'aprovado'` or a boleto reaches `status == 'pago'`, non-admin sellers cannot overwrite or reopen it; only verified admins may correct terminal records.
6. **Strict Schema & Bounds**: All strings enforce `.size()` bounds, all arrays (`items <= 120`, `installmentDays <= 24`) enforce size + element type checks, all IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), and all timestamps enforce `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Unverified Admin Email Spoof**: User with `email == 'rodrigo.flavio57@gmail.com'` and `email_verified == false` attempts to read `/sellers` or write `/companySettings/default` -> MUST FAIL (`PERMISSION_DENIED`).
2. **Self-Assigned Admin Role**: Seller creates `/sellers/{uid}` with `{ role: 'admin', ... }` -> MUST FAIL.
3. **Role Escalation via Update**: Seller updates `/sellers/{uid}` attempting to change `role` from `'vendedor'` to `'admin'` -> MUST FAIL.
4. **Shadow Ghost Field Injection**: Seller creates/updates `/quotes/{id}` with extra field `isVerified: true` -> MUST FAIL via `hasOnly`.
5. **Identity Spoofing on Quote**: Seller A creates `/quotes/{id}` with `sellerId: 'seller-B'` -> MUST FAIL.
6. **Cross-Seller PII Read**: Seller A attempts `get` or `list` on Seller B's `/customers/{id}` or `/quotes/{id}` -> MUST FAIL.
7. **Orphaned Quote Without Seller Profile**: Newly authenticated user without `/sellers/{uid}` attempts to create `/quotes/{id}` -> MUST FAIL via `exists(/sellers/{uid})`.
8. **ID Poisoning Attack**: Attacker writes `/quotes/../../../etc/passwd` or 500-char ID -> MUST FAIL via `isValidId()`.
9. **Terminal Quote Tampering**: Non-admin seller attempts to edit `items` or revert `status` on an `'aprovado'` quote -> MUST FAIL.
10. **Terminal Boleto Reopening**: Non-admin seller attempts to revert a `'pago'` boleto back to `'em_aberto'` -> MUST FAIL.
11. **Backdated Timestamp Forgery**: Seller sends client timestamp `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()` -> MUST FAIL via `incoming().createdAt == request.time`.
12. **Array Overflow / Value Poisoning**: Seller sends 200 items in `quote.items` or a string instead of a map at `items[0]` -> MUST FAIL via size & element type guard.
