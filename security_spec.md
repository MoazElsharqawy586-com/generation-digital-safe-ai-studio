# Security Specification — Safe Digital Generation Cloud Vault

## 1. Data Invariants
1. **Default-Deny Baseline**: Every path not explicitly matched is denied (`allow read, write: if false;`).
2. **PII Isolation & Zero Blanket Reads**: `cloud_members`, `cloud_cards`, `cloud_applications`, `cloud_audit`, `cloud_meta`, `cloud_committees`, and `admins` contain sensitive PII (national IDs, phones, emails) or RBAC governance state. All `get` and `list` access requires `isAdmin()` with verified email (`request.auth.token.email_verified == true`).
3. **Zero Permanent Deletion in Cloud Vault**: `cloud_members`, `cloud_cards`, `cloud_applications`, `cloud_audit`, `cloud_committees`, and `cloud_meta` strictly forbid client `delete` (`allow delete: if false;`). Soft archiving uses `status: 'archived'` / `isArchived: true` + `archivedAt` + `archivedBy` + `archiveReason`.
4. **Immutable Audit Trail**: `cloud_audit` allows `create` only for `isAdmin()` with `syncedAt == request.time`, and forbids both `update` and `delete`.
5. **Anti-Update-Gap & Strict Keys**: Every `create` validates exact `keys().hasAll(...)` and `keys().hasOnly(...)`; every `update` validates `isValid[Entity](incoming())`, `affectedKeys().hasOnly(...)`, and `updatedAt == request.time`.
6. **ID Poisoning & Denial-of-Wallet Guard**: Every document path parameter `{docId}` / `{memberKey}` / `{cardKey}` / `{appKey}` / `{auditKey}` / `{submissionKey}` / `{lookupKey}` must satisfy `isValidId(id)` (`^[a-zA-Z0-9_\\-]+$`, length `<= 128`), and every string field enforces explicit `.size() <= MAX`.
7. **Email Spoofing Guard**: Bootstrapped admin emails (`moazmahmoud586@gmail.com`, `generationdigitalsafe@gmail.com`, and `engmoazmahmoudelsharqawy@gmail.com`) are accepted ONLY when `request.auth.token.email_verified == true`.
8. **Write-Once Public Intake & Non-PII Verification Mirror**: `public_join_inbox` allows `create` only with strict schema validation and `submittedAt == request.time`, forbids `update`/`delete`, and restricts `get`/`list` strictly to `isAdmin()`. `public_cards_index` contains zero PII (no phone/email/nationalId), forbids `list` to non-admins (`allow list: if isAdmin();`), and only allows `isAdmin()` writes.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Member Read**: `GET /cloud_members/000001` with `auth = null` -> `PERMISSION_DENIED`.
2. **Non-Admin Authenticated Member List**: `LIST /cloud_members` with `auth = { uid: 'user1', token: { email: 'member@example.com', email_verified: true } }` -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof**: `GET /cloud_members/000001` with `auth = { uid: 'attacker', token: { email: 'generationdigitalsafe@gmail.com', email_verified: false } }` -> `PERMISSION_DENIED`.
4. **Privilege Self-Promotion**: `CREATE /admins/user1` with `{ uid: 'user1', email: 'user1@example.com', role: 'super_admin' }` by non-admin -> `PERMISSION_DENIED`.
5. **Shadow Ghost Field Injection**: `CREATE /cloud_members/000099` by admin including `{ ..., shadowAdminFlag: true }` -> `PERMISSION_DENIED` (blocked by `keys().hasOnly(...)`).
6. **Hard Delete Attempt on Member**: `DELETE /cloud_members/000001` even by super admin -> `PERMISSION_DENIED` (`allow delete: if false;`).
7. **Audit Log Tampering**: `UPDATE /cloud_audit/audit_1` or `DELETE /cloud_audit/audit_1` even by super admin -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: `CREATE /cloud_members/000010` with `updatedAt` set to past ISO/Timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **ID Poisoning / Oversized Doc Key**: `CREATE /cloud_members/${'A'.repeat(200)}` or `/cloud_members/bad$id!` -> `PERMISSION_DENIED` (`isValidId`).
10. **Denial-of-Wallet 1MB String Payload**: `CREATE /cloud_members/000010` with `fullName: 'x'.repeat(100000)` -> `PERMISSION_DENIED` (`fullName.size() <= 200`).
11. **Invalid Enum Status Injection**: `UPDATE /cloud_members/000001` setting `status: 'deleted_forever'` -> `PERMISSION_DENIED` (`status in ['active', 'suspended', 'expired', 'archived']`).
12. **Owner UID Spoofing**: `CREATE /cloud_cards/CARD-2026-0005` by admin `uid1` with `ownerUid: 'someone_else'` -> `PERMISSION_DENIED` (`ownerUid == request.auth.uid`).
13. **Public Inbox Read/Enumerate Attempt**: `GET /public_join_inbox/APP-1` or `LIST /public_join_inbox` by non-admin -> `PERMISSION_DENIED`.
14. **Public Card Index Spoofing or Enumeration**: `LIST /public_cards_index` or `CREATE /public_cards_index/CARD-FAKE` by non-admin -> `PERMISSION_DENIED`.
15. **Unauthorized CMS Section Read/Write or Unknown Section Key**: `GET /cloud_site_content/settings` by non-admin, `CREATE /cloud_site_content/arbitrary_key` by admin, or `itemsJson.size() > 350000` -> `PERMISSION_DENIED`; `DELETE /cloud_site_content/settings` even by super admin -> `PERMISSION_DENIED`.

