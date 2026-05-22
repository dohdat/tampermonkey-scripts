---
name: app-itsi-review
description: Review Splunk ITSI app-itsi GitLab merge requests and branch diffs using the local ITSI review policy, including SUI selector checks, deprecated Splunk UI patterns, coverage expectations, and the required MR review output format.
metadata:
  short-description: Review app-itsi merge requests
---

# App ITSI Review

Use this skill when the user asks for an `app-itsi` code review, MR review, GitLab merge request review, or review findings for a branch diff.

## Workflow

1. Refresh the skill source before reading the prompt when the tampermonkey checkout is available:
   - Windows: `git -C D:\tampermonkey-scripts pull --ff-only`
   - Linux/remote: `git -C ~/git/tampermonkey-scripts pull --ff-only`
2. Work from `C:\Users\datd\Repos\app-itsi` unless the user gives a different checkout.
3. Read `review-prompt.md` in this skill folder and follow it as the review policy and output contract.
4. Determine the branch to review from the user request, current branch, MR context, or launcher prompt.
5. Compare against `origin/develop` unless the user names another base:
   ```powershell
   git fetch origin
   git diff --minimal origin/develop...origin/<branch>
   ```
6. Review the actual changed files with line numbers. Prefer findings that are actionable, reproducible, and grounded in the diff.
7. Return only the markdown structure required by `review-prompt.md`.

## Constraints

- Do not edit files during review unless the user explicitly asks for fixes.
- Do not summarize command output instead of giving findings.
- Skip generated snapshot and locale files as directed by `review-prompt.md`.
- If no findings are justified, say `No findings.` in the required section.
