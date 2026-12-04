# Security Specification & Dirty Dozen TDD Audit

## 1. Data Invariants
1. **Strict Ownership & Verified Identity**: Only an authenticated, email-verified user (`request.auth.uid == userId && request.auth.token.email_verified == true`) can create, read, update, or delete documents under `/users/{userId}/...`.
2. **PII Isolation**: Email addresses exist exclusively under `/users/{userId}/private/profile` with no `list` access and owner-only `get`.
3. **Immutable Identity & Temporal Integrity**: `uid`, `ownerUid`, `accountId`, `workspaceId`, `stateId`, `initialBalance`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Bounded Collections**: `positions` <= 50, `orders` <= 100, `watchlist` <= 60, `indicators` <= 12, `drawings` <= 120, `alerts` <= 60, `notes` <= 80, `customFormula` <= 240 chars to prevent document size abuse.

## 2. Dirty Dozen Malicious Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/uid1/private/profile`.
2. Authenticated non-owner read/list on `/users/uid1/accounts`.
3. Create account with spoofed `ownerUid: "victim_uid"`.
4. Create workspace with unverified email token (`email_verified: false`).
5. Create account with shadow field (`isAdmin: true`).
6. Update account trying to mutate `initialBalance` or `ownerUid`.
7. Update profile with client-forged `updatedAt` != `request.time`.
8. Document ID poisoning (`/users/uid1/accounts/bad id with spaces and 1500 chars...`).
9. Create account with invalid enum `accountType: "unlimited_admin"`.
10. Create account with `balance: -500` or `balance: 999999999999`.
11. Create account with oversized string `name` > 60 chars.
12. Write to `/test/connection` from any client.
