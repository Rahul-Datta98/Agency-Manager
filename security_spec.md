# Security Specification & Payload-First Security TDD (Phase 0)

## 1. Data Invariants
1. **Strict Owner Isolation**: Every operational record (`clients`, `deals`, `campaigns`, `tasks`, `teamMembers`, `timeEntries`, `invoices`, `expenses`) MUST store `ownerId == request.auth.uid` on creation, MUST keep `ownerId` and `createdAt` immutable on updates, and MUST restrict `get`, `list`, `update`, and `delete` strictly to the owning verified user (or bootstrapped verified admin).
2. **PII Isolation**: `/users/{userId}` contains user email and agency settings and is strictly restricted to `request.auth.uid == userId` or verified admin. No blanket `isSignedIn()` reads exist anywhere.
3. **Referential Integrity**: Creating a `campaign`, `task`, `timeEntry`, or `invoice` requires that the referenced `clientId` exists (or is being atomically created in the same batch via `existsAfter`) and belongs to the same `ownerId`. Creating a `timeEntry` also verifies the referenced `memberId` exists (or `existsAfter`).
4. **Temporal Integrity**: All `createdAt` fields on create and `updatedAt` fields on create/update MUST strictly equal `request.time`.
5. **Terminal State Locking**: Once an `invoice` reaches `status == 'paid'` or `status == 'void'`, standard owners cannot mutate it further (only a verified admin override can correct accounting errors).
6. **Volumetric & Array Bounds**: Every string has explicit `.size()` caps matching `firebase-blueprint.json`; every document ID matches `^[a-zA-Z0-9_\-]+$` and `<= 128` chars; arrays (`serviceLines <= 8`, `lineSummary <= 10`) have strict size and element type checks.

## 2. The "Dirty Dozen" Adversarial Payloads (All MUST return PERMISSION_DENIED)
1. **Identity Spoofing**: Creating a client with `ownerId: "victim_uid"` while authenticated as `"attacker_uid"`.
2. **Shadow Field Injection**: Creating/updating a client with an unexpected ghost field `isAdmin: true` or `creditLimit: 999999`.
3. **Unverified Email Write**: Writing any document when `request.auth.token.email_verified == false`.
4. **Email Spoofing Admin Bypass**: Reading another user's `/users/{victimId}` with admin email but `email_verified: false`.
5. **ID Poisoning**: Creating `/clients/<200-char-junk-id-with-slashes-or-spaces>` violating `isValidId()`.
6. **Orphaned Campaign Write**: Creating a campaign referencing a non-existent `clientId: "ghost_client_999"`.
7. **Timestamp Forgery**: Creating a deal with client-backdated `createdAt` instead of `request.time`.
8. **Immutable Field Tampering**: Updating a client's `ownerId` or `createdAt`.
9. **Terminal Invoice Tampering**: Updating an invoice whose existing `status == 'paid'` to change `totalAmount` or revert `status` to `'draft'` as a non-admin.
10. **Array Flood / Type Poisoning**: Creating a deal with 25 `serviceLines` or `serviceLines: [12345]`.
11. **Value Poisoning on Update**: Updating a campaign's `budget` to `-5000` or a 5,000-char string in `name`.
12. **Blanket Collection Scraping**: Running `list` on `/clients` without matching `ownerId == request.auth.uid` (attempting to list another tenant's records).
