# Known issues

- Students cannot cancel accepted appointments themselves. The deployed-source
  `origin/main` Firestore rules permit student cancellation only while an
  appointment is `requested`; accepted appointments require counselor/facilitator
  assistance. The mobile app explains this and the service returns the same
  guidance instead of exposing a permission error.
- The `apps/web` workspace is a stale fork (166 files differ from `origin/main`)
  and no longer typechecks since `2efd42f` changed `saveDraftSnapshot`. Reconcile
  it with `main` during consolidation; it is not part of the mobile release.
  Root `node_modules` also still contains a stale Expo 53.0.27 copy while mobile
  uses SDK 54.
