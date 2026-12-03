# Ketav-Li Cloud Sync Security Specification

## Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}`, `/users/{userId}/dna/{dnaDocId}`, `/users/{userId}/courses/{courseId}`, `/users/{userId}/courses/{courseId}/pages/{pageId}`, and `/users/{userId}/vault/{vaultId}` must have `ownerId == userId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. **Parent Gate (Master Gate)**:
   - Subcollection documents under `/users/{userId}/dna/{dnaDocId}`, `/users/{userId}/courses/{courseId}`, `/users/{userId}/courses/{courseId}/pages/{pageId}`, and `/users/{userId}/vault/{vaultId}` verify parent `/users/{userId}` exists and is owned by `request.auth.uid`.
   - Page documents under `/users/{userId}/courses/{courseId}/pages/{pageId}` additionally verify parent `/users/{userId}/courses/{courseId}` exists and is owned by `request.auth.uid` with `courseId` matching the parent path.
3. **Immutable Audit Fields**: `ownerId`, `id`, `courseId` (on pages), and `createdAt` may never change on update; `createdAt` and `updatedAt` must equal `request.time` on write.
4. **Strict Keys & Size Limits**: Unknown shadow keys, arbitrary 1MB string injection, unbounded `notebooks` (> 20), `materials` (> 30), or `strokes` (> 450) lists, invalid `coverType` (`['ml', 'os', 'opto', 'prob', 'custom']`) or `paperStyle` (`['lined', 'grid', 'blank']`) enum values, unencrypted/oversized `vault` ciphertext (> 200,000 chars), weak PBKDF2 iteration counts (< 100,000), or non-matching IDs are rejected before DB reads.

## Dirty Dozen Adversarial Payloads (All Must Fail with PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/uid123` or `/users/uid123/courses/c1/pages/p1`.
2. Verified user A reading/writing `/users/uidB/courses/opto`, `/users/uidB/courses/opto/pages/p1`, or `/users/uidB/vault/private_agent`.
3. Unverified email user writing `/users/uidA`, `/users/uidA/courses/opto/pages/p1`, or `/users/uidA/vault/private_agent`.
4. Creating `/users/uidA` or `/users/uidA/courses/c1/pages/p1` with `ownerId: "uidB"` (Identity Spoofing).
5. Updating `/users/uidA` or `/users/uidA/courses/c1/pages/p1` to change `ownerId`, `courseId`, or `createdAt` (Immortal Field tampering).
6. Creating `/users/uidA`, `/users/uidA/courses/prob`, `/users/uidA/courses/prob/pages/p1`, or `/users/uidA/vault/private_agent` with extra ghost field `isAdmin: true` (Shadow Field injection).
7. Creating `/users/uidA/courses/c1`, `/users/uidA/courses/c1/pages/p1`, or `/users/uidA/vault/private_agent` before parent `/users/uidA` or `/users/uidA/courses/c1` exists (Orphaned write).
8. Passing oversized `title` (> 180 chars on page / > 160 on course), oversized `ciphertextB64` (> 200,000 chars), or non-alphanumeric path ID `../bad`.
9. Updating `/users/uidA/dna/primary` or `/users/uidA/courses/c1/pages/p1` with `updatedAt` forged to past timestamp.
10. Listing `/users/uidB/courses` or `/users/uidB/courses/c1/pages` without `ownerId == request.auth.uid`.
11. Injecting 500 elements into `solvedQuestionIds` (> 200 cap), 25 sub-notebooks into `notebooks` (> 20 cap), 500 strokes (> 450 cap), or setting weak KDF iterations (`< 100000`).
12. Deleting another user's notebook `/users/uidB/courses/c1`, page `/users/uidB/courses/c1/pages/p1`, or vault `/users/uidB/vault/private_agent`.
