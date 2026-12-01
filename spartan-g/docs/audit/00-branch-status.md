# 00 — Branch status

Audit date: 2026-11-30 (Asia/Manila). Repository: `C:\xampp\htdocs\Final-Final-Project-G\spartan-g`.

## Required branch checks

| Command | Real output |
|---|---|
| `git branch --show-current` | `app` |
| `git status --short --branch` | `## app...origin/app`; 22 modified tracked paths and 485 untracked paths in the captured snapshot. Full output: [00-working-tree-status.txt](00-working-tree-status.txt). The snapshot includes the audit directory created for this report. |
| `git stash list` | `stash@{0}: WIP on app: 5e5d099 App: Rework and Redesign of the Garden` |
| `git fetch origin` | Exit 0; updated `origin/main` from `5349e12` to `1a20be5`; no merge/pull performed. |
| `git rev-parse HEAD origin/app` | `96a45cd1fd2a9a3a4e0425c9bfdf97ef9ed99940` (both lines) |
| `git rev-list --left-right --count HEAD...origin/app` | `0  0` |

**Origin status:** `app` is current with `origin/app`; this permits the audit to continue. The SDK 53 stash remains untouched. Do not drop it until its contents are identified and the owner confirms it is no longer needed; the current stash subject describes garden redesign work, not SDK 53, so the expected SDK 53 stash was not identified.

## Comparison with `origin/main`

`origin/main` is `1a20be577aa6d624e0f68ea053020a7325b6e4c4`. `git rev-list --left-right --count app...origin/main` returned `108  91`: the branches are diverged, with 108 app-only and 91 main-only commits. The main-only subjects are recorded in [00-main-not-yet-in-app.txt](00-main-not-yet-in-app.txt); the three-dot diffstat is in [00-main-diff-stat.txt](00-main-diff-stat.txt). That diff spans 1,114 paths, with 228,421 insertions and 1,879 deletions. It includes mobile and root manifests/lockfiles, `firebase/firestore.rules`, `firebase/firestore.indexes.json`, `firebase/functions/`, and shared-services/shared-types/shared-ui changes. The diff also contains large committed `analytics/node_modules` content.

**Recommendation: merge main into app before release, after a scoped review and conflict-resolution plan.** The rules/indexes and shared package changes can affect mobile access and compilation; package/lockfile and shared barrel changes create dependency and export risk. Expect conflicts or semantic drift in the root and mobile manifests/lockfiles, shared package entry points, Firestore rules/indexes, and backend code. App also has 108 commits not in main, so this is a two-sided integration, not a safe fast-forward. No merge was attempted.

## Other remote branches

`git branch -r` returned `origin/HEAD -> origin/main`, `origin/app`, `origin/assessment-fix`, `origin/initial`, `origin/main`, `origin/master`, and `origin/web-nbotif`. No mobile-only commits were found on `assessment-fix` or `initial`; `master` has no current mobile tree difference. `web-nbotif` does contain mobile files absent from `app` (three-dot diff: 10 files, 1,318 insertions), including older auth, facilitator dashboard/risk-alert, profile, and student-home screens. Treat that branch as an unreviewed alternate snapshot; do not cherry-pick it without comparing its history and current app implementations.

## Build source and verdict

Audited commit: `96a45cd1fd2a9a3a4e0425c9bfdf97ef9ed99940`. This checkout is not a clean release source. `apps/mobile/eas.json` has no `cli.requireCommit: true`, and no `.easignore` was present. Expo's current default EAS workflow archives the last commit plus the local working tree, including uncommitted and untracked files unless ignore rules exclude them. This checkout has 22 modified tracked paths and hundreds of untracked paths, including generated Android outputs and audit material. Do not start a release build from this checkout; first use a clean reviewed branch and inspect the EAS archive. See [Expo's upload behavior](https://docs.expo.dev/build-reference/project-upload/).

**One-line verdict:** `app` is up to date with `origin/app` (0 ahead / 0 behind), audited at `96a45cd`; it is diverged from `origin/main` (108 app-only / 91 main-only). Recommended next step: complete the audit on this exact commit, then review and integrate the relevant main changes before release; do not build from this dirty checkout as if it were a clean committed release candidate.
