# Security Specification — Dropship OS Firestore Rules

## 1. Authentication & Identity Baseline
- All access (except zero-access default deny) requires `request.auth != null && request.auth.token.email_verified == true`.
- Bootstrapped super-admin: `fahrul.property@gmail.com` or UID present in `/admins/{uid}`.

## 2. Collection Access Matrix
- `/test/{docId}`: Read-only connectivity probe (`allow get: if isSignedIn()`). Writes denied.
- `/admins/{adminId}`: Read-only for self (`request.auth.uid == adminId`) or bootstrapped admin; client writes denied.
- `/users/{userId}`:
  - Read/Create/Update strictly by owner (`request.auth.uid == userId`).
  - `uid` immutable after creation; `createdAt` immutable and equal to `request.time` on creation.
  - Delete denied.
- `/workspaces/{workspaceId}`:
  - Get/List: Workspace owner (`resource.data.ownerId == request.auth.uid`) or verified workspace member (`isWorkspaceMember(workspaceId)`). Note: list queries filter by `ownerId == request.auth.uid` or membership check.
  - Create: Authenticated user where `incoming().ownerId == request.auth.uid` and `isValidId(workspaceId)`.
  - Update: Workspace owner (`resource.data.ownerId == request.auth.uid`) or `Operations Lead` for `activeBusinessId`/`syncRevision`/`updatedAt` only; `ownerId` and `createdAt` immutable.
  - Delete: Workspace owner only.
- `/workspaces/{workspaceId}/members/{memberUid}`:
  - Read: Workspace owner or workspace members (or self `request.auth.uid == memberUid`).
  - Create/Update/Delete: Workspace owner only (`isWorkspaceOwner(workspaceId)`). Role must be one of `Owner`, `Operations Lead`, `CS & Order Admin`, `Marketing Specialist`, `Finance Officer`.
- `/workspaces/{workspaceId}/orders/{orderId}`:
  - Read/List: Workspace members (`isWorkspaceMember(workspaceId) && resource.data.workspaceId == workspaceId`).
  - Create/Update: `Owner`, `Operations Lead`, `CS & Order Admin`, `Finance Officer` (Finance/Owner required for `REFUNDED` terminal transition or payment confirmation lock). Immutable `id`, `workspaceId`, `ownerId`. Terminal statuses (`COMPLETED`, `CANCELLED`, `REFUNDED`) cannot revert back to `NEW` or `VERIFICATION`.
  - Delete: `Owner` only.
- `/workspaces/{workspaceId}/transactions/{txId}`:
  - Read/List: `Owner`, `Finance Officer`, `Operations Lead`.
  - Create/Update: `Owner` or `Finance Officer` ONLY (`canManageFinance(workspaceId)`).
  - Delete: `Owner` only.
- `/workspaces/{workspaceId}/{products|suppliers|customers|purchaseOrders|shipments|webhooks|buckets|productResearches|supplierCandidates|marketplaceSettlements|marketplaceSkuMappings|marketplaceOrderQueue|outboxQueue}/{docId}`:
  - Read/List: `isWorkspaceMember(workspaceId) && resource.data.workspaceId == workspaceId`.
  - Create/Update: `Owner` or authorized operational roles (`Operations Lead`, `CS & Order Admin`, `Marketing Specialist` for buckets/campaigns, `Finance Officer` for buckets/settlements).
  - Delete: `Owner` or `Operations Lead` (Owner only for `buckets`).
- `/workspaces/{workspaceId}/approvalRequests/{reqId}`:
  - Read/List: `isWorkspaceMember(workspaceId) && resource.data.workspaceId == workspaceId`.
  - Create: Any workspace member.
  - Update (Resolve): `Owner`, `Finance Officer`, or `Operations Lead` ONLY.
  - Delete: Denied (`false`).
- `/workspaces/{workspaceId}/auditLogs/{logId}`:
  - Read/List: `isWorkspaceMember(workspaceId) && resource.data.workspaceId == workspaceId`.
  - Create: Authenticated workspace member (`request.resource.data.entityType == 'auditLog'`, `updatedAt == request.time`).
  - Update/Delete: **Strictly denied (`false`)** — append-only immutable audit trail.

## 3. Data Validation & DoS Bounds
- `isValidId(id)` enforces `1..128` chars matching `^[a-zA-Z0-9._-]+$`.
- `payloadJson` bounded (`<= 200000` for orders, `<= 450000` for entities) to prevent 1MB exhaustion.
- `updatedAt == request.time` enforced on writes using `serverTimestamp()`.
- `affectedKeys().hasOnly(...)` enforced on all update operations.
