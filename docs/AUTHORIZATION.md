# Authorization (RBAC)

## Model

- **Designations are not roles.** A staff member's designation (Principal, Bursar, Teacher) is stored on their staff profile; application permissions come only from assigned roles in `user_roles` → `role_permissions` → `permissions`.
- A user may hold **multiple roles**; permissions are the union. One role is marked default/active; `POST /api/v1/auth/switch-role` changes the active role.
- Roles carry a **rank** (higher = more senior). Seniority checks prevent an account from granting itself or others permissions above its own level, and prevent a lower-ranked account from modifying a higher-ranked one.
- **Every request** resolves the user's permissions server-side from the database via their session. Role names, user IDs and permissions sent by the client are never trusted.
- Hidden frontend navigation is never treated as authorization: every route handler re-checks authentication and the required permission.

## Guard layers

1. `requireAuth()` — validates the access token and account status (ACTIVE, not locked).
2. `assertPermission(auth, PERMISSIONS.X)` — permission code check used by services.
3. Resource-ownership and assigned-class scope checks inside services:
   - parents can only read/act on their linked children (via `student_guardians` → `parents.user_id`);
   - class teachers can only act on classes they are currently assigned to (`class_teacher_assignments` with no end date);
   - subject teachers can only enter results for subjects they teach in that class;
   - users can only read their own notifications and sessions.

## Sensitive operations and who may do them

| Operation | Required permission |
| --- | --- |
| Manage roles/permissions | `roles.manage` (effectively principal-level; also rank-checked) |
| Manage users/staff/students | user/staff/student management permissions |
| Fee structures, publish/archive | `fee_structures.manage` |
| Record/allocate/reverse payments | `payments.manage` |
| Verify bank transfers | `payments.verify_bank_transfer` |
| View any student's finances | `students.finances.read_all` |
| View finances of assigned-class students | `students.finances.read_assigned_class` |
| Change payment settings / online payments | `school_settings.payment_details.manage` |
| Approve/pay expenses | expense approval permission + never self-approval |
| Approve/publish results | results approval permission |
| Manage calendar events | `calendar.manage` |
| Manage documents | `documents.manage` |
| Run job worker tick | `jobs.manage` |

Default finance permission grants per system role are seeded in the schema (`SCHOOL_FINANCE_ROLE_PERMISSION_DEFAULTS`) but always act through explicit permission checks, never the designation name.

## IDOR protections

All "by id" endpoints verify the caller's relationship to the resource (ownership, guardianship, assigned class/subject, or a permission) before returning or mutating data. Changing a URL id to another student's/class's resource without the relationship returns `403`.
