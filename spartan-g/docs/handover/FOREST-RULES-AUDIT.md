# Forest v1 Firestore rules audit

## Result

Scope **b — read-only Forest**. An active student may read their own submitted
and graded assessment attempts. The previous Forest screen also read each
attempt's assessment definition, which is not guaranteed readable, and read
and wrote `forest_notes`, which has no matching rule in the checked-in
`origin/main` rules. The definition lookup and note controls are removed from
the production Forest. The Forest now derives neutral instrument labels from
question IDs in the student's saved answers and performs no Firestore writes.
No rules or indexes were changed.

The checked-out `firebase/firestore.rules` and `firebase/firestore.indexes.json`
were verified identical to `origin/main`. This audit is against checked-in
rules; deployed Firebase rules were not inspected.

## Operations and rules

| Collection/document path | Operation | Signed-in student result | Rule |
| --- | --- | --- | --- |
| `assessment_attempts` | Query where `studentId == auth.uid` and `status in ['submitted', 'graded']` via `assessmentService.getAttemptsByStudent(session.uid)` | **Allowed** for the current student's own records. The query uses the authenticated session UID; the student rule does not permit another student's private attempts. This is the only Forest Firestore operation retained. | [`firestore.rules`](../../firebase/firestore.rules#L824) lines 824–826 |
| `assessments/{assessmentId}` | Document `get` for each attempt's definition (previous behavior; **removed**) | **Conditional**: allowed to an active student only when the definition belongs to that student, or is published and has no `studentId`. A private/unpublished definition belonging to another student is denied. Forest no longer needs this read; question IDs come from the already-readable attempt. | [`firestore.rules`](../../firebase/firestore.rules#L732) lines 732–739 |
| `forest_notes/{attemptId}` | Document `get` when opening a tree (previous behavior; **removed**) | **Denied**: no matching `forest_notes` rule exists. Firestore rules deny unmatched paths by default. | No matching rule; the only recursive collection match is the unrelated analytics rule at [`firestore.rules`](../../firebase/firestore.rules#L855) |
| `forest_notes/{attemptId}` | `get` followed by `create` or `update` when saving a note (previous behavior; **removed**) | **Denied**: the preliminary read and the write have no matching rule. The note editor and save action are removed. | No matching rule; default deny |
| `forest_notes/{attemptId}` | `update` from repository `clearNote` method (not called by the Forest UI) | **Denied**: no matching rule. This repository helper remains unused by Forest. | No matching rule; default deny |
| Forest runtime | No direct Firestore writes after the read-only change | **None**: no write request is made. | N/A |

Forest has no other Firestore reads or writes: charts, dates, streaks, tree
placement, sharing, and period filters use the returned owner-scoped attempts
or local data. It does not read analytics, aggregates, Garden documents, or
another student's data.

The visible **Start a check-in** and **View my results** controls navigate to
the existing Assessments screen; they do not themselves issue a Forest
Firestore operation. The assessment flow uses the published-assessment and
owner-scoped attempt paths separately.

## Production UI and module resolution

- Tree details continue to show date, time, place, streak, neutral check-in
  label, and time spent. Instead of offering note read/edit/save actions, the
  sheet says: “Tree names and notes are unavailable in this read-only build.”
- The preview slider is now development-only; production has no inert preview
  control. Share and navigation do not write to Firestore.
- `StudentNavigator` and `navigation/linking.ts` expose Forest only when
  `V1_FEATURES.forest` is enabled. The flag is enabled; Garden remains enabled,
  while Sparty, AI summaries, and overrides remain disabled.
- `garden-module-resolver.cjs` substitutes only Garden backend modules;
  staging and production-notification resolvers have no Forest replacement.
  The route uses the real `ForestScreen` and Forest components. A resolver
  regression test checks the Android production resolution of the main Forest
  source files.

The older `docs/audit/A-blockers.md` and `docs/audit/D-architecture.md`
describe a different `app`-branch rules snapshot and say `forest_notes` was
allowed there. They are stale for this release: the current checked-in main
rules contain no `forest_notes` match. The specifically requested
`docs/assessment-submission-v25/garden-forest-visual-preparation-20261031`
directory is absent from this checkout; the older working-tree snapshot lists
it as untracked. The v34 quality-review tests do cover Forest timeout,
retry, and account-switch behavior.

## Verification

- Mobile TypeScript check: passed with zero errors.
- Focused Forest/Garden screen tests: 5/5 passed, including own-UID query,
  no assessment-definition read, no note backend calls, and read-only details.
- Garden service tests: 10/10 passed.
- Firestore rules suites: 25/25 passed in the emulator against the checked-in
  rules, which are identical to `origin/main`.
- Android production resolver tests: 12/12 passed; staging resolver production
  passthrough test: 1/1 passed.
- Broader historical suites were also attempted but are not clean in this
  checkout: the full mobile screen run has an unrelated appointment mock
  failure, and legacy phase6a/staging runs rely on absent credential/snapshot
  fixtures and stale module mocks. Those unrelated suites were not changed.

The Android bundle/source-map check was not run: this machine has Java 25, not
the required JDK 21, and does not have `C:\temp\check-map.cjs`. Justin must run
the bundle and source-map checks on the build PC, then install the signed APK
on a real phone. This audit is not a claim of device verification.

Expected real Forest sources in the Android source map include:

- `apps/mobile/src/screens/student/ForestScreen.tsx`
- `apps/mobile/src/screens/student/components/forest/TreeDetailSheet.tsx`
- `apps/mobile/src/screens/student/components/forest/ForestTree.tsx`
- `apps/mobile/src/screens/student/components/forest/ForestIsland.tsx`
- `apps/mobile/src/screens/student/components/forest/ForestCanvas.tsx`
- `apps/mobile/src/screens/student/components/forest/ForestSkeleton.tsx`
- `apps/mobile/src/screens/student/components/forest/ForestStats.tsx`
- `apps/mobile/src/screens/student/components/forest/MilestoneToast.tsx`
- `apps/mobile/src/screens/student/components/forest/ActivityChart.tsx`
- `apps/mobile/src/screens/student/components/forest/PeriodTabs.tsx`
- `apps/mobile/src/screens/student/components/forest/forestUtils.ts`
- `apps/mobile/src/screens/student/components/forest/forestLayout.ts`
- `apps/mobile/src/screens/student/components/forest/forestMocks.ts`
