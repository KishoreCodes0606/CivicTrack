# 2. Roles and permissions

| Role | Key | Created by | Data scope |
|------|-----|-----------|------------|
| Citizen | `citizen` | Self-registration | Own complaints |
| Super Admin | `super_admin` | Seed script | Everything |
| Department Officer | `dept_admin` | Super Admin | Own department, limited to assigned areas if any are set |
| Field Staff | `field_staff` | Super Admin | Complaints with an active or past assignment to them |

Public registration always creates a `citizen`. A `role` sent by the client is ignored.

## Permission matrix

`own` = own records, `dept` = own department and areas, `asg` = assigned to them, `all` = everything, `-` = denied.

| Action | Citizen | Officer | Staff | Super Admin |
|--------|---------|---------|-------|-------------|
| Submit complaint | own | - | - | - |
| View complaint | own | dept | asg | all |
| View internal notes | - | dept | asg | all |
| Accept or reject | - | dept | - | all |
| Set priority or deadline | - | dept | - | all |
| Assign or reassign | - | dept | - | all |
| Transfer department | - | request | - | all |
| Accept or decline assignment | - | - | asg | - |
| Start, update, resolve | - | - | asg | - |
| Close | own (by feedback) | dept | - | all |
| Reopen | own | - | - | - |
| Give feedback | own | - | - | - |
| Escalate manually | - | dept | - | all |
| Manage users, departments, areas, categories, settings | - | - | - | all |
| View department staff and workload | - | dept | - | all |
| Analytics and exports | - | dept | - | all |
| Audit log | - | - | - | all |

## Enforcement

1. `authenticate`: valid token and active account.
2. `authorize(roles)`: the role may call the route.
3. Scope filter: the database query itself includes the owner, department or assignee condition.
4. Field allow-list: Zod strips unknown fields, which prevents mass assignment.
5. Response mapper: each role gets only its permitted fields.

A record outside the caller's scope returns `404`, so its existence is not revealed.
