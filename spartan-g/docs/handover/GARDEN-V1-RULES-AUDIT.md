# Garden v1 Firestore rules audit

## Result

The Garden can be enabled as a read-only feature in the Android production
Spark build under the checked-in `origin/main` rules. Those rules permit an
active student to read their own saved Garden and submitted assessment
attempts. Garden creation and reward writes are denied, so the production
build keeps those actions unavailable. No rules or indexes were changed.
The deployed Firebase rules were not inspected or changed.

The previous optional assessment-definition lookup was removed from the
Garden screen: `/assessments/{assessmentId}` is readable only when the
definition is published or belongs to the student, and the Garden does not
need that lookup to display its own saved state.

## Android production operations against checked-in main rules

| Collection/document path | Operation | Signed-in student result | Rule |
| --- | --- | --- | --- |
| `student_gardens/{auth.uid}` | `get` via `getDocFromServer` | Allowed only for an active student reading their own document; an absent document returns the Garden empty state. A present document must carry the same `studentId`. | [`firestore.rules`](../../firebase/firestore.rules#L846) lines 846–850 |
| `assessment_attempts` | Query own records where `studentId == auth.uid` and `status in ['submitted', 'graded']` | Allowed for the student's own attempts only; the rule rejects other students' records. | [`firestore.rules`](../../firebase/firestore.rules#L823) lines 823–826 |
| `student_gardens/{auth.uid}` | Client create, update, delete | Denied by rules and not invoked by the Android production Garden. Watering is disabled and the Spark Garden capability returns unavailable before reward reads/writes. | [`firestore.rules`](../../firebase/firestore.rules#L846) lines 846–850 |

There are no Garden Firestore writes in the Android production runtime.
`GardenScreen`'s watering control is disabled when the Spark backend is
selected; the UI also displays the existing unavailable-rewards message.
There are no planting or other mutation controls in this screen.

## Other code paths checked

- `GardenRepository.createGarden`, `incrementReward`, `applyLevelUp`, and
  `applyWaterReward` target only `student_gardens/{studentId}`. Their create
  and update operations are denied by the checked-in rule and are not called
  in the Android production Spark profile.
- `GardenService.loadGarden` performs a server read only; missing data is
  reported as empty without initialization or reward writes.
- `GardenBackendBoundary.spark.tsx` installs no backend. The production
  Android resolver selects this boundary, `garden-capabilities.spark.ts`, and
  `garden-backend.spark.ts`; it does not select the callable, emulator, or
  external Garden adapters. Those adapters contain no direct Firestore SDK
  reads or writes.
- `garden-module-resolver.cjs` does not replace or stub `GardenScreen` or
  `StudentNavigator`. It substitutes backend/capability modules for Android;
  enabling the Garden flag includes the real Garden screen.
- The referenced historical `docs/garden-*`, production-read-deployment, and
  Garden rules proposal materials were not present in this checkout. This
  audit uses the current mobile source and the checked-out rules, verified
  byte-identical to `origin/main`; deployed rules still need owner confirmation.

## Device/build verification still required

The source change does not establish that the APK works. The production
source-map check must confirm the Garden modules are bundled, and Justin must
install the signed build on a real phone and verify the Garden plus the
existing signup, login, assessment, and appointment flows.
