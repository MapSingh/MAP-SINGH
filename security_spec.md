# Security Specification — AtlasQuiz

## 1. Data Invariants
1. **Student Profile Ownership & PII Isolation**: Every `/users/{userId}` document contains the student's `email` and aggregate quiz totals. Only the authenticated owner (`request.auth.uid == userId`) with a verified email (`request.auth.token.email_verified == true`) can create, update, or delete their profile, and only the owner can read it.
2. **Attempt Scoping & Master Gate**: Every `/users/{userId}/attempts/{attemptId}` document belongs exclusively to the parent student profile `/users/{userId}`. An attempt cannot exist without its parent profile (`existsAfter` supports atomic profile + attempt batch creation).
3. **Immutability & Free-Map Limit Protection**: Once recorded, a quiz attempt (`QuizAttempt`) cannot be modified (`allow update: if false`). On `StudentProfile`, `uid`, `email`, and `createdAt` are immutable after creation. Deleting an attempt may decrement the 6 KPI totals by exactly one attempt (`Action 4`), while `practicedMapIds` stays monotonically non-shrinking so users cannot delete attempts to bypass the 5-map free limit.
4. **Cross-Device Pro Entitlement Integrity**: `/users/{userId}/billing/subscription` only stores the server-signed HMAC-SHA256 `entitlementToken` plus display metadata. The backend strictly verifies the token's cryptographic signature, matching `uid`, and expiry before granting Pro access—editing the Firestore document directly cannot forge Pro.
5. **Server Timestamps**: `createdAt`, `updatedAt`, and `completedAt` must equal `request.time` on write. Client-supplied fake timestamps are rejected.
6. **Bounded Values & Strict Schema**: All strings enforce explicit `.size()` limits, all IDs match `^[a-zA-Z0-9_\-]+$`, numeric scores/counts satisfy logical invariants (`0 <= score <= maxScore`, `0 <= accuracy <= 100`, `0 <= correctCount <= totalQuestions`, `0 <= firstTryCount <= correctCount`, `classLevel == 0 || (classLevel >= 7 && classLevel <= 12)`), and extra shadow fields are rejected via `hasOnly()`.

## 2. Dirty Dozen Adversarial Payloads
1. **Cross-user profile read**: User A attempts `get /users/userB`. → `PERMISSION_DENIED`
2. **Cross-user attempt write**: User A attempts `create /users/userB/attempts/att1` with `userId: 'userB'`. → `PERMISSION_DENIED`
3. **Identity spoofing**: User A creates `/users/userA/attempts/att1` with `userId: 'userB'`. → `PERMISSION_DENIED`
4. **Shadow field injection on profile**: User A creates `/users/userA` with extra field `isAdmin: true`. → `PERMISSION_DENIED`
5. **Shadow field injection on billing doc**: User A writes `/users/userA/billing/subscription` with extra field `isPremium: true`. → `PERMISSION_DENIED`
6. **Score inflation**: User A creates attempt with `score: 9999, maxScore: 500`. → `PERMISSION_DENIED`
7. **Invalid accuracy**: User A creates attempt with `accuracy: 150`. → `PERMISSION_DENIED`
8. **Fake client timestamp**: User A creates attempt with `completedAt: Timestamp(2020-01-01)`. → `PERMISSION_DENIED`
9. **Free-map limit bypass on delete**: User A calls `Action 4` trying to shrink `practicedMapIds`. → `PERMISSION_DENIED`
10. **Forged Pro billing doc**: User A writes a fake `entitlementToken` string to `/users/userA/billing/subscription` and calls `/api/billing/status` or `/api/coach`. → Server rejects HMAC signature, returns `isPremium: false`.
11. **ID poisoning**: User A creates attempt or billing doc with 200-character or special-char ID (`"../evil$id"` or wrong docId). → `PERMISSION_DENIED`
12. **Unverified email write**: Unverified user (`email_verified: false`) attempts to write profile, attempt, or billing doc. → `PERMISSION_DENIED`

## 3. Red Team Audit Summary
- **Identity Spoofing**: Closed via `isOwner(userId)` + `data.uid == request.auth.uid` / `data.userId == request.auth.uid`.
- **Shadow Update / Ghost Fields**: Closed via `hasAll` + `hasOnly` in `isValidStudentProfile`, `isValidQuizAttempt`, and `isValidBillingSubscription`, plus `affectedKeys().hasOnly(...)` on every update action.
- **Email Spoofing**: No admin email checks inside Firestore rules; writes require `request.auth.token.email_verified == true` and `data.email == request.auth.token.email`.
- **PII Blanket Read**: Closed; no blanket `isSignedIn()` read exists.
- **Query Trust / List Scraping**: `allow list` on `/users/{userId}/attempts` strictly enforces `isOwner(userId) && resource.data.userId == request.auth.uid`. `/users` and `/users/{userId}/billing` have `allow list: if false`.
- **Value Poisoning**: Validation helpers wrap every `create` and `update` rule before action checks.
- **Resource Poisoning**: `isValidId` applied to all single-doc path variables; explicit `.size()` bounds on every string.
- **Cross-Device Forged Entitlement**: Closed; backend verifies HMAC-SHA256 signature and `uid` binding on every request.
