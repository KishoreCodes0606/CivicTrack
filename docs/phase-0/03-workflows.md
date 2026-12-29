# 3. Workflows

## Use-case diagram

```mermaid
flowchart LR
  C([Citizen])
  O([Department Officer])
  S([Field Staff])
  A([Super Admin])
  V([Public visitor])
  T([Scheduler])

  subgraph CivicTrack
    U1((Register and log in))
    U2((Report issue))
    U3((Track complaint))
    U4((Feedback or reopen))
    U5((Review complaint))
    U6((Assign employee))
    U7((Monitor and escalate))
    U8((Work on task))
    U9((Submit evidence))
    U10((Manage users and departments))
    U11((Configure categories, areas, SLA))
    U12((View analytics))
    U13((Explore public issues))
    U14((Detect overdue, auto-close))
  end

  C --- U1 & U2 & U3 & U4
  O --- U1 & U5 & U6 & U7 & U12
  S --- U1 & U8 & U9
  A --- U1 & U7 & U10 & U11 & U12
  V --- U3 & U13
  T --- U14
```

## DFD level 0

```mermaid
flowchart LR
  C[Citizen] -->|complaint, feedback| S((CivicTrack))
  S -->|ID, status, notifications| C
  O[Department Officer] -->|review, assignment, priority| S
  S -->|queue, reports, alerts| O
  F[Field Staff] -->|progress, evidence| S
  S -->|tasks, locations, deadlines| F
  A[Super Admin] -->|configuration, accounts| S
  S -->|analytics, escalations| A
  V[Public] -->|tracking ID, filters| S
  S -->|privacy-safe issue data| V
```

## DFD level 1

```mermaid
flowchart TB
  C[Citizen]
  O[Officer]
  F[Field Staff]
  A[Super Admin]

  P1((1 Authenticate))
  P2((2 Register complaint))
  P3((3 Review and assign))
  P4((4 Resolve))
  P5((5 Close, feedback, reopen))
  P6((6 Notify))
  P7((7 SLA and escalation))
  P8((8 Configure and report))

  D1[(D1 Users)]
  D2[(D2 Complaints)]
  D3[(D3 Assignments)]
  D4[(D4 Status history)]
  D5[(D5 Configuration)]
  D6[(D6 Notifications)]
  D7[(D7 Feedback)]
  D8[(D8 Escalations)]

  C & O & F & A -->|credentials| P1
  P1 <--> D1
  C -->|details, photos, location| P2
  D5 -->|category, area| P2
  P2 --> D2 & D4
  O -->|decision, priority, assignee| P3
  P3 <--> D2
  P3 --> D3 & D4
  F -->|updates, evidence| P4
  D3 --> P4
  P4 --> D2 & D4
  C -->|rating, reopen reason| P5
  P5 --> D7 & D2 & D4
  P2 & P3 & P4 & P5 & P7 -->|events| P6
  P6 --> D6
  P6 -->|alerts| C & O & F
  D2 --> P7
  D5 -->|deadlines, rules| P7
  P7 --> D8 & D2
  A -->|settings| P8
  P8 <--> D5
  D2 & D3 & D8 --> P8
  P8 -->|reports| A & O
```

## Complaint status rules

```mermaid
stateDiagram-v2
  [*] --> Submitted
  Submitted --> UnderReview: officer opens review
  UnderReview --> Rejected: reject with reason
  UnderReview --> Assigned: accept, then assign
  Assigned --> UnderReview: staff declines
  Assigned --> Assigned: reassign
  Assigned --> InProgress: staff starts work
  InProgress --> Assigned: reassign
  InProgress --> Resolved: evidence submitted
  Resolved --> Closed: feedback, officer, or 7 days
  Resolved --> Reopened: citizen
  Closed --> Reopened: citizen, within window
  Reopened --> Assigned: officer assigns
  Rejected --> [*]
  Closed --> [*]
```

A transfer to another department returns the complaint to `Submitted` and ends any assignment.

Any transition not shown is refused with `409`. Every transition writes a `statusHistory` record in the same transaction.

| To | Actor | Required |
|----|-------|----------|
| Under Review | Officer | - |
| Rejected | Officer | Reason; `duplicateOf` if a duplicate |
| Assigned | Officer | `acceptedAt` set, active staff in the same department |
| Under Review (decline) | Assigned staff | Reason |
| In Progress | Assigned staff | Assignment accepted |
| Resolved | Assigned staff | Description, at least one "after" photo |
| Closed | Citizen, officer, system | - |
| Reopened | Owning citizen | Reason, within 7 days, fewer than 2 previous reopens |

The citizen may leave one feedback per resolution while the complaint is `Resolved` or `Closed`, including after an officer or the system closed it.

## Priority, SLA and escalation

- Priority at submission is the category's default. The officer may change it.
- Defaults (configurable): Low 7 days, Medium 5 days, High 2 days, Critical 24 hours. These are calendar time.
- `dueDate` = SLA start + duration. SLA start is submission, or the latest reopening.
- Changing priority recalculates from the same start. A manual deadline replaces the calculated one and is audited.
- The clock stops at `Resolved` or `Rejected`. A late resolution stays marked as breached.
- The sweep finds open complaints past `dueDate`, sets `isOverdue`, notifies the officer and creates a level 1 escalation (officer). If still open after a further configurable interval, it creates level 2 (Super Admin).
- A unique index on complaint + level + SLA cycle means a repeated sweep cannot duplicate escalations.
- A new deadline in the future clears the overdue flag, closes the escalations and starts a new cycle. Resolving or rejecting also closes them.
- An officer's manual escalation goes straight to level 2.
