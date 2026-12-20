# Security Specification — RAVEN | NOVA AI

## 1. Data Invariants
1. Every `UserProfile`, `Conversation`, and `ChatMessage` document is strictly owned by `request.auth.uid` with `request.auth.token.email_verified == true`.
2. Users cannot list `/users`, preventing cross-account PII enumeration (`email`, `displayName`, `photoURL`).
3. Every `Conversation` under `/users/{userId}/conversations/{conversationId}` must have `userId == request.auth.uid == path.userId`, immutable `createdAt`, and server-enforced `request.time` timestamps.
4. Every `ChatMessage` under `/users/{userId}/conversations/{conversationId}/messages/{messageId}` must verify parent conversation ownership via `getAfter(...)`, bind `conversationId` to the path parameter, enforce `role in ['user', 'assistant']`, and enforce `content.size() <= 64000`.
5. All document IDs (`userId`, `conversationId`, `messageId`) must satisfy `^[a-zA-Z0-9_\-]+$` and length `<= 128`.
6. No shadow fields are permitted (`hasAll` + `hasOnly` on `create`, `affectedKeys().hasOnly(...)` on `update`).

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/write**: `request.auth == null` reading `/users/u1/conversations/c1`.
2. **Unverified email**: `request.auth.token.email_verified == false` writing a conversation.
3. **Cross-user read (PII leak)**: User `u2` calling `get` on `/users/u1` or `/users/u1/conversations/c1`.
4. **Cross-user list scraping**: User `u2` calling `list` on `/users` or `/users/u1/conversations`.
5. **Identity spoofing on create**: User `u1` creating `/users/u1/conversations/c1` with `userId: "u2"`.
6. **Shadow field injection**: User `u1` creating a `UserProfile` with extra field `isAdmin: true`.
7. **Owner mutation on update**: User `u1` updating `/users/u1/conversations/c1` changing `userId` to `"u2"`.
8. **CreatedAt tampering on create/update**: User `u1` setting `createdAt` to a past client timestamp instead of `request.time`.
9. **ID poisoning**: Creating a document with `conversationId` containing spaces, slashes, or 2KB junk text.
10. **Denial-of-wallet oversize content**: Creating a `ChatMessage` with `content` > 64,000 chars or `title` > 140 chars.
11. **Invalid role enum**: Creating a `ChatMessage` with `role: "system"` or `role: "admin"`.
12. **Orphan message injection**: Creating a `ChatMessage` under a non-existent `conversationId`.
