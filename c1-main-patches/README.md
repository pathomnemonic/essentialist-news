# C1 patches that apply to current main (checked 2026-12-21, main 7d98e87f)

My branch carries earlier web work that main does not have (Pro page, Field view), so cherry-picking the C1 commit as is conflicts in `pro.js`, `sw.js` and the tests. These two patches are the C1 change alone, rebuilt against main:

- `c1-app.patch`: pipeline gate, the two SQL phase files, the probes, tests. `git apply` clean; app tests 340 pass on main.
- `c1-web-claim-for-main.patch`: the client claim (`claimProfile` in `pro.js`, `ensureProfile` in `account.js`), six tests, shell v52 to v53. `git apply` clean; web tests 216 pass, 0 fail, smoke passes.

Order: Phase 1 SQL live, then apply both patches to main, then Phase 4 SQL. The pipeline fails closed without the `is_active` column, so do not land `c1-app.patch` before Phase 1.
