# 4. Database design

## ER diagram

```mermaid
erDiagram
  ADMINISTRATIVE_AREA ||--o{ ADMINISTRATIVE_AREA : contains
  ADMINISTRATIVE_AREA ||--o{ USER : "home area"
  ADMINISTRATIVE_AREA ||--o{ COMPLAINT : located_in
  DEPARTMENT }o--o{ ADMINISTRATIVE_AREA : serves
  DEPARTMENT ||--o{ USER : employs
  DEPARTMENT ||--o{ CATEGORY : handles
  DEPARTMENT ||--o{ COMPLAINT : owns
  CATEGORY ||--o{ COMPLAINT : classifies
  USER ||--o{ COMPLAINT : files
  USER ||--o{ SESSION : has
  USER ||--o{ AUTH_TOKEN : has
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ ASSIGNMENT : works
  USER ||--o{ AUDIT_LOG : performs
  COMPLAINT ||--o{ ASSIGNMENT : has
  COMPLAINT ||--o{ STATUS_HISTORY : records
  COMPLAINT ||--o{ WORK_UPDATE : receives
  COMPLAINT ||--o{ FEEDBACK : gets
  COMPLAINT ||--o{ ESCALATION : triggers
```

## Collections

All have `_id`, `createdAt` and `updatedAt`. References are ObjectIds.

### users
`fullName`, `email` (lowercase), `passwordHash` (never selected by default), `phone`, `role`, `profileImage`, `administrativeAreaId`, `departmentId` (officers and staff), `areaScopeIds[]` (officers), `accountStatus` (`active` | `deactivated`), `emailVerified`

### departments
`departmentName`, `description`, `assignedAreas[]`, `departmentAdminId` (head; a department may have more officers), `status`

### categories
`categoryName`, `description`, `departmentId`, `defaultPriority`, `slaOverrides` (hours per priority, optional), `status`

### administrativeAreas
`areaName`, `areaType` (`region` | `zone` | `ward` | `locality`), `parentAreaId`, `ancestorIds[]`, `boundaries` (GeoJSON, optional), `status`

### complaints
| Field | Notes |
|-------|-------|
| `complaintId` | `CT-2026-7F3K9Q`: random, so IDs cannot be guessed in sequence |
| `citizenId`, `categoryId`, `departmentId`, `administrativeAreaId` | |
| `title`, `description`, `address` | |
| `location` | GeoJSON Point, `[longitude, latitude]` |
| `attachments[]` | `publicId`, `type`, `mimeType`, `size` |
| `priority`, `status`, `version` | |
| `acceptedAt`, `rejectionReason`, `duplicateOf` | |
| `assignedEmployeeId` | Current assignee, copied from the active assignment for fast queries |
| `slaStartedAt`, `dueDate`, `isOverdue`, `isEscalated` | |
| `resolvedAt`, `closedAt`, `reopenCount` | |

### assignments
`complaintId`, `employeeId`, `assignedBy`, `assignedAt`, `acceptedAt`, `startedAt`, `completedAt`, `assignmentStatus` (`pending` | `accepted` | `declined` | `reassigned` | `completed`), `deadline`, `reassignmentReason`, `resolution` (`description`, `photos[]`, `submittedAt`)

### workUpdates
`complaintId`, `assignmentId`, `authorId`, `note`, `photos[]`, `visibility` (`public` | `internal`)

### statusHistory (append-only)
`complaintId`, `previousStatus`, `newStatus`, `changedBy` (null for system), `remarks`, `visibility`, `timestamp`

### feedback
`complaintId`, `citizenId`, `rating` (1-5), `comment`, `cycle` (reopen number)

### escalations
`complaintId`, `cycle`, `escalationLevel`, `reason`, `assignedAuthorityId`, `escalationStatus` (`open` | `resolved`), `resolvedAt`

### notifications
`recipientId`, `title`, `message`, `notificationType`, `relatedComplaintId`, `isRead`, `eventKey` (prevents duplicates)

### sessions
`userId`, `tokenHash`, `familyId`, `expiresAt`, `revokedAt`

### authTokens
`userId`, `purpose` (`verify_email` | `reset_password`), `tokenHash`, `expiresAt`, `usedAt`

### auditLogs (append-only)
`actorId`, `action`, `entityType`, `entityId`, `before`, `after`, `ip`

### systemSettings (one document)
`slaHours` per priority, `level2AfterHours`, `autoCloseDays`, `reopenWindowDays`, `maxReopens`

## Indexes

| Collection | Index | Purpose |
|------------|-------|---------|
| users | `email` unique | Login |
| users | `departmentId, role, accountStatus` | Staff lists |
| complaints | `complaintId` unique | Tracking |
| complaints | `citizenId, createdAt` | My complaints |
| complaints | `departmentId, status, createdAt` | Officer queue |
| complaints | `assignedEmployeeId, status` | Staff tasks |
| complaints | `status, dueDate` | SLA sweep |
| complaints | `location` 2dsphere | Map and nearby search |
| assignments | `complaintId` unique where status is `pending` or `accepted` | One active assignee |
| statusHistory | `complaintId, timestamp` | Timeline |
| notifications | `recipientId, isRead, createdAt` | Notification center |
| notifications | `recipientId, eventKey` unique | No duplicates |
| feedback | `complaintId, cycle` unique | One per resolution |
| escalations | `complaintId, cycle, escalationLevel` unique | Repeat-safe sweep |
| sessions, authTokens | `expiresAt` TTL | Cleanup |

## Integrity rules

- Departments, categories, areas and users are deactivated, not deleted, so history stays readable.
- Assign, resolve and reopen each run in one transaction.
- Lists are paginated, 20 per page, 100 maximum.
