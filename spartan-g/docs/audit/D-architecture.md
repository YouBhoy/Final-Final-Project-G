# Phase D — architecture and completeness

Scope: read-only source review of the `app` branch at `96a45cd`. Firebase access below describes the checked-in `firebase/firestore.rules`, not rules deployed in a remote project. The full current mobile query inventory is in `docs/audit/firestore-query-call-sites.txt`.

Evidence tags: repository map, navigation, Zustand store definitions, and the collection matrix are **VERIFIED** against the cited local source. Remote Firebase rules and deployed service behavior are **UNVERIFIED**. Feature status means source-present, not device-acceptance-tested.

## Repository map

- `apps/mobile/`: Expo / React Native client, navigation, role screens, native config and assets.
- `apps/web/`: web portal, including the administration experience used by roles that cannot enter the mobile portal.
- `packages/shared-services/`: Firebase adapters, repositories, application services and shared Zustand stores.
- `packages/shared-types/` and `packages/shared-ui/`: shared models, route types and presentation primitives.
- `firebase/`: Firestore rules, indexes and Firebase project configuration.
- `functions/`: Firebase Cloud Functions, including notification-related triggers that are not confirmed deployed.
- `services/assessment-finalizer/`: Netlify-based assessment finalization endpoint required by the mobile submission flow.

The app and `origin/main` are diverged. The comparison and integration recommendation are recorded in `docs/audit/00-branch-status.md` and `docs/audit/A-blockers.md`; this report does not recommend a blind merge.

## Navigation by role

`apps/mobile/src/navigation/RootNavigator.tsx:31-43` shows the routing boundary:

- Unauthenticated users enter `AuthNavigator` (`Welcome`, `Login`, `Register`).
- Facilitators enter `FacilitatorNavigator`.
- Students enter `StudentNavigator`.
- Roles for which `requiresWebPortal(role)` is true are shown `WebOnlyScreen`; the screen text identifies super-admin access as web-only.

**Student tabs and routes** (`apps/mobile/src/navigation/StudentNavigator.tsx:48-99,108-151`): home/dashboard; facilitator discovery; assessments; Garden; appointments; messages; resources; profile; notifications; conversation detail; assessment wizard; booking; Forest. `CourseDetail` and `AssignmentDetail` route to `PlaceholderScreen` (`:126-130`).

**Facilitator tabs and routes** (`apps/mobile/src/navigation/FacilitatorNavigator.tsx:45-85,96-144`): dashboard; appointments; messages; work hours; assessment overrides/student list; profile; notifications; assessment list; students; slots; conversation detail; student detail. `AppointmentDetail`, `ManageCourse` and `GradeSubmission` route to `PlaceholderScreen` (`:125-138`).

**Auth** (`apps/mobile/src/navigation/AuthNavigator.tsx:10-23`): welcome, sign-in and create-account screens; web-only redirect is a placeholder route. The mobile app is not a full admin portal.

## Zustand and local state

- `packages/shared-services/src/store/auth.store.ts:16-34,211`: `useAuthStore` holds auth status/session, initialization, platform, errors, runtime-only session provenance and credential proof; it exposes initialize/sign-in/register/sign-out/password-reset actions. Firebase Auth persistence is handled by the platform adapter, not Zustand persistence.
- `packages/shared-services/src/store/app.store.ts:12-18`: `useAppStore` holds theme mode and online state.
- `apps/mobile/src/notifications/capability-store.ts`: notification capability state is a separate small store; it is not one of the shared Zustand stores.

## Firestore collection readers and writers — checked-in rules

“Facilitator/admin” means any active facilitator or active `super_admin` under the local helper functions. Several rules grant staff-wide rather than assigned-student access. This matrix is the rule-level permission summary; it does not claim the remote Firebase project has these rules. Rule blocks are in `firebase/firestore.rules`.

| Collection | Readers | Writers |
|---|---|---|
| `users` | Owner, facilitator/admin; active students may read active facilitator user records. | Create permits student/facilitator/super-admin with `isActive:true` without binding document ID to caller; owner updates except role/active; super-admin updates/deletes. |
| `profiles` | Owner, facilitator/admin; active students may read active facilitator profiles. | Owner or super-admin create/update; super-admin delete. |
| `courses` | Active users read published courses; facilitator/admin can read all. | Facilitator/admin create/update/delete. |
| `enrollments` | Owning student or facilitator/admin. | Student creates own and may update own; facilitator/admin update/delete. |
| `assignments` | Any active user. | Facilitator/admin create/update/delete. |
| `submissions` | Owning student or facilitator/admin. | Student creates own and may update own without changing score/feedback; facilitator/admin update/delete. |
| `notifications` | Owner; owner may update. | Any authenticated user can create for any `userId`; owner or super-admin deletes. |
| `device_tokens` | Owner, super-admin, and users with matching conversation/link documents. | Authenticated user creates/updates own UID token; owner or super-admin deletes. |
| `announcements` | Active users when active, targeted to their role, or facilitator/admin. | Facilitator/admin create/update/delete. |
| `audit_logs` | Super-admin only. | Facilitator/admin create; no update/delete. |
| `risk_alerts` | Facilitator/admin or owning student. | Facilitator/admin create/update; super-admin delete. |
| `assessment_overrides` | Facilitator/admin or owning student. | Facilitator/admin create/update subject to attempt bounds; super-admin delete. |
| `appointments` | Facilitator/admin; students read own plus all requested/accepted appointment documents with a string facilitator ID. | Student creates own request and may cancel/resubmit own allowed statuses; facilitator/admin update; super-admin delete. |
| `facilitator_student_links` | Facilitator/admin or owning student. | Facilitator/admin; student creates own and updates own pending link; super-admin delete. |
| `conversations` | Active participants; existence-check reads are allowed for missing documents. | Any active user can create a conversation containing self; participants update selected metadata; super-admin deletes. |
| `messages` | Active sender, super-admin, or participant in referenced conversation. | Any active user can create with self as sender, without checking conversation membership at create time; participants may update constrained read metadata; super-admin deletes. |
| `work_hours_schedules` | Facilitator/admin and any active user when document has a non-null facilitator ID. | Facilitator creates/updates/deletes own schedules. |
| `appointment_slots` | Any active user reads available slots; facilitators read own slots. | Facilitators create/manage own available slots; students may update available slot to reserved with a string appointment ID. |
| `assessment_templates` | Active users read active templates; facilitator/admin read all. | Facilitator/admin create/update/delete. |
| `assessment_questions` | Any active user. | Facilitator/admin create/update/delete. |
| `assessments` | Active users read own, published, or facilitator/admin-visible assessments. | Student creates own; super-admin may create; facilitator/admin update/delete; student updates own in-progress record. |
| `assessment_responses` | Owning student or facilitator/admin. | Student creates/updates own; facilitator/admin delete. |
| `assessment_ai_summaries` | Facilitator/admin. | Facilitator/admin create/update; super-admin delete. |
| `assessment_attempts` | Facilitator/admin or owning student. | Student creates own in-progress attempt and may update own in-progress attempt under status/score guards; facilitator/admin update/delete. |
| `student_gardens` | Owner and facilitator/admin. | Student creates own initial garden and updates own except `studentId`; super-admin deletes. |
| `assistant_usage` | Owner and facilitator/admin. | Student creates/updates own usage record; super-admin deletes. |
| `forest_notes` | Owning student and facilitator/admin. | Student creates/updates own note subject to immutable owner/attempt IDs; super-admin deletes. |
| `resources` | **No matching rule in local `firestore.rules`; default deny.** | **No matching rule in local `firestore.rules`; default deny.** |

The local rules’ 27 collection blocks are enumerated at `firebase/firestore.rules:44-400`; the exception is `resources`, which the mobile reader queries at `apps/mobile/src/screens/student/resources-reader.ts:7` but for which no rule block exists. Rule line ranges for sensitive authorization findings are detailed in the A3 matrix in `A-blockers.md`. In particular, role escalation via `users` create, cross-student appointment reads, unbound conversation/message creation, spoofable notification creation, and broad staff reads remain release risks until corrected and verified against deployed rules.

## Feature inventory and completeness

**VERIFIED source-present student flows:** welcome/auth/register; dashboard; assessment list/wizard; appointment booking/list; facilitator discovery; messages/conversations; resources and offline educational guides; Garden/Forest; notifications screen; profile and local security settings. **VERIFIED source dependency:** submission finalization requires the configured remote finalizer described in A4. **VERIFIED source:** push token registration is disabled in the default mobile messaging adapter (A7).

**VERIFIED source-present facilitator flows:** dashboard; student list/detail; assessment views and overrides; appointments; work-hour/slot management; messages/conversations; profile; notifications.

**VERIFIED source:** super-admin is explicitly directed to the web portal from mobile, not an implemented mobile admin experience.

**VERIFIED source gaps:** placeholder mobile routes listed above; native push registration returns `null`; no app-account deletion flow; bundled policy remains a draft; no crisis contact/response service in the mobile resource copy; resource-library query has no local Firestore rule. **UNVERIFIED deployment:** assessment finalizer availability. These are source/release findings, not claims that every listed screen was tested on a device.

## Dead-code lead

`apps/mobile/src/screens/student/components/GardenTree.tsx:97` exports `GardenTree`. A source search for `GardenTree` under `apps/mobile/src/screens/student` found only that export and an unrelated comment in `forest/ForestTree.tsx`; no import or render use was found. **VERIFIED as an unreferenced component by source search; inferred dead code** (external/dynamic loading was not exhaustively disproven).

## Stash inspection

`git stash show --stat 'stash@{0}'` was run read-only; output is preserved in `docs/audit/D-stash-stat.txt`. The stash changes nine paths, with 3,096 insertions and 5,395 deletions. It includes Android styles/Gradle files, mobile/web package manifests, and a large root `package-lock.json` change; it is not merely the Garden UI based on this summary. The stash was not applied, changed or dropped.
