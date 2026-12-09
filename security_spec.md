# 拾光工作台 · Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Personal Ownership**: Every document in `/users/{userId}` and all 9 subcollections belongs strictly to `userId == request.auth.uid`. Cross-user reads, lists, writes, or deletes are unconditionally denied.
2. **Verified Identity**: All authenticated reads and writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate Parent Existence**: Subcollection document writes (`create`, `update`) verify the parent `/users/{userId}` document exists and belongs to `request.auth.uid`.
4. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot be altered after creation; `createdAt` and `updatedAt` must equal `request.time` (server timestamps).
5. **Bounded Payload & Strict Keys**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, string `.size()` caps, list `.size()` caps, and `isValidId()` regex validation on document IDs.
6. **Secure List Queries**: Every `allow list` validates `resource.data.ownerId == request.auth.uid` without calling `get()`/`exists()`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/uidA/tasks/t1` with `auth = null`.
2. **Cross-User Read**: `GET /users/uidA/tasks/t1` with `auth.uid = uidB`.
3. **Unverified Email Write**: `CREATE /users/uidA/tasks/t1` with `auth.uid = uidA, email_verified = false`.
4. **Identity Spoofing**: `CREATE /users/uidA/tasks/t1` with `ownerId: "uidB"`.
5. **Shadow / Ghost Field Injection**: `CREATE /users/uidA/tasks/t1` with extra key `isAdmin: true`.
6. **ID Poisoning**: `CREATE /users/uidA/tasks/../../evil` or 200-char ID string.
7. **Client Timestamp Spoofing**: `CREATE /users/uidA/tasks/t1` with client-supplied past `createdAt`.
8. **Immutable Field Tampering**: `UPDATE /users/uidA/tasks/t1` attempting to modify `createdAt` or `ownerId`.
9. **Resource Exhaustion (Oversized String)**: `CREATE /users/uidA/tasks/t1` with 100KB `title`.
10. **Array Overflow**: `CREATE /users/uidA/tasks/t1` with 25 `tags` (cap is 20).
11. **Value Poisoning**: `UPDATE /users/uidA/tasks/t1` setting `priority: "urgent"` (not in enum) or `done: "yes"`.
12. **Orphan Subcollection Write**: `CREATE /users/uidA/tasks/t1` when parent `/users/uidA` does not exist.
