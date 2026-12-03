"""End of run gate: a run with a skipped account step must not look green.

The RSS, digest and push runners are wrapped by accounts_io.guarded_main so
that a rejected key or a database outage cannot stop the news from being
committed and published. Each skip is recorded in a ledger file. This gate is
the last step of the job: it runs after everything has published, reads the
ledger, and fails the job if any account step was skipped, so the run shows
red in the Actions list and the scheduler's retry and staleness logic can see
it. An empty or missing ledger means every account step either ran or was
legitimately gated off, and the gate passes.

Usage: python -m src.pipeline.account_gate
"""

from __future__ import annotations

import os
import sys

from .accounts_io import skip_ledger_path


def main(argv: list[str]) -> int:
    path = skip_ledger_path()
    if path is None or not path.exists():
        print("Account steps: no skips recorded.")
        return 0
    lines = [ln.strip() for ln in path.read_text(encoding="utf-8").splitlines() if ln.strip()]
    if not lines:
        print("Account steps: no skips recorded.")
        return 0
    title = f"{len(lines)} account step(s) skipped"
    print(f"::error title={title}::The news published, but readers' account "
          "features did not run. Details below.")
    for ln in lines:
        print(f"  - {ln}")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as fh:
            fh.write(f"## Run failed: {title}\n")
            fh.write("The site was published, but these account steps did not run:\n\n")
            for ln in lines:
                fh.write(f"- {ln}\n")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
