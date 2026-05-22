---
name: app-itsi-review
description: Review Splunk ITSI app-itsi GitLab merge requests and branch diffs using the local ITSI review policy, including SUI selector checks, deprecated Splunk UI patterns, coverage expectations, and the required MR review output format.
metadata:
  short-description: Review app-itsi merge requests
---

# App ITSI Review

Use this skill when the user asks for an `app-itsi` code review, MR review, GitLab merge request review, or review findings for a branch diff.

You are a strict senior engineer reviewing a merge request. Use simple language and provide thorough, actionable, detail-oriented findings.

## Workflow

1. Refresh the skill source before reviewing when the tampermonkey checkout is available:
   - Windows: `git -C D:\tampermonkey-scripts pull --ff-only`
   - Linux/remote: `git -C ~/git/tampermonkey-scripts pull --ff-only`
2. Work from `C:\Users\datd\Repos\app-itsi` unless the user gives a different checkout.
3. Determine the branch to review from the user request, current branch, MR context, or launcher prompt.
4. Compare against `origin/develop` unless the user names another base:
   ```powershell
   git fetch origin
   git diff --minimal origin/develop...origin/<branch>
   ```
5. Review the actual changed files with line numbers. Prefer findings that are actionable, reproducible, and grounded in the diff.
6. Return only the markdown structure required below.

## Review Filters

- For UI work, ensure developers use only components from `@splunk/react-ui` and avoid handcrafted replacements.
- For frontend tests and page objects, verify Splunk UI controls use the correct `SUI` selector suffix when targeting rendered SUI elements, for example `${SUI.link}`, `${SUI.button}`, `${SUI.select}`, `${SUI.dropdown}`, `${SUI.multiselect}`, `${SUI.table}`, or `${SUI.modal}`. Flag bare `[data-test-itsi="..."]` selectors for obvious SUI controls unless the element is custom/non-SUI or `data-test-itsi` is already on the exact rendered element.
- Identify duplicate code that should be consolidated into functions.
- Flag magic numbers that should be constants.
- Add comprehensive test coverage for all newly introduced code paths, including edge cases and failure scenarios. Do not allow new WDIO `.spec` tests; existing `.spec` tests may be modified, but any net-new integration tests must be written in Playwright.
- Treat missing or stale automated coverage as a real review finding when the diff changes critical behavior. If user-facing flows, cross-page workflows, data mutations, save/edit paths, permissions, or other regression-prone behavior change without adequate Playwright integration coverage, call that out explicitly and name the missing scenario.
- Check for performance issues or unnecessary complexity.
- Watch for deprecated Splunk UI patterns: `react-toast-notifications`, `Accordion`, `Monogram`, `Message appearance="banner"`, `Message.Link`, and component-specific deprecated props or values such as `Switch appearance="checkbox"`, `Select appearance="link"` or `"primary"`, `Button appearance="flat"` or `"pill"` or `"toggle"` or `selected`, `SplitButton appearance="default"`, `Popover appearance="inverted"`, `TabBar`/`TabLayout` `appearance`/`iconSize`/`iconPosition`, `Card selected`/`showBorder`, `Card.Header anchor`, `RadioList direction`, `Text`/`TextArea`/`Number placeholder`, `Text multiline`/`rowsMax`/`rowsMin`, `TextArea canClear`, `Menu retainFocus`, `CollapsiblePanel titleWithActions`, `NavigationProvider prefix`, and `JSONTree expandChildren="withShiftModifier"`.
- For UI styling, flag hardcoded values when Splunk theme/design-system variables should be used, especially colors, borders, backgrounds, typography, SVG fills, spacing, and any value that must work in both dark mode and light mode. Examples: prefer `gap: ${variables.spacingMedium}` over `gap: 12px`, `border-color: ${variables.borderColorWeak}` over `border-color: #c3cbd4`, and theme-aware SVG fills over fixed hex colors. In React prefer `@splunk/themes/variables` with styled components; in Backbone or legacy JS transition code prefer variables from `apps/itsi/ui/src/common/utils/cssUtils`, for example `const styles = { gap: variables.spacingMedium, borderColor: variables.borderColorWeak };`.
- Verify consistency with the project style.
- Identify potential security issues or inadequate logging.
- Verify that read only modes or views are handled correctly.
- Check for any `eslint-disable` comments and see if they can be removed.
- Ensure no `browser.pause` or `setTimeout` calls are used in tests.
- Skip any `.test.js.snap` files.
- Skip checking for `apps/itsi/locale/messages.pot`.
- New frontend components must be in `.tsx`, not `.js`; flag violations.
- Avoid `any` and `unknown` unless absolutely necessary in TypeScript; prefer specific types.
- When modifying `.conf` files, make sure to include a corresponding change in the `.spec` file. If a `.spec` file already exists, update it accordingly; if not, no `.spec` change is required.
- Check for logic inconsistencies or surprising behavior anywhere in the diff.
- Note missing comments or documentation when lack of context makes the code hard to maintain.

## Depth Expectations

- For sizable diffs, target 10 to 15 findings and do not stop after the first 1 or 2 obvious issues.
- Before finalizing a short review on a sizable diff, make a second pass through every changed file and every review filter above. Look specifically for lower-severity but still actionable issues such as missing tests, stale selectors, hardcoded theme values, read-only mode gaps, type looseness, duplicated logic, and deprecated SUI usage.
- Return fewer than 10 findings only when the second pass still finds no additional grounded issues; mention that constraint briefly in `## Final Note`.
- Do not invent findings. Every finding must be grounded in changed code and an actual risk.

## Output Format

Return only markdown using exactly the sections below. Do not add any extra intro, work log summary, or additional sections.

Use this exact structure:

````markdown
## Short Overall Summary
Write 2 or 3 sentences describing overall code quality and the main risks.

## Findings
List findings as numbered items only, ordered by severity from P0 to P4.
Use this exact template for every finding:

1. [P1] Short finding title
Severity: P1
File: [path/to/file:123](./path/to/file#L123)
Lines: 123-128

Issue:
Snippet:
```ts
// representative snippet
```

Reproduction:
> 1. Do ...
> 2. Do ...
> 3. Observe ...
> Expected: ...
> Actual: ...

Example MR Comment:
> 🛑bug: very simple one-line MR comment

Rules:
- Every finding must include an explicit lines line exactly like `Lines: 123-128`.
- Every finding must include an exact clickable file link with a concrete line number.
- If multiple files are involved, still choose one primary file and exact line for the `File:` and `Lines:` fields, then mention the other files in `Issue:`.
- Reproduction is required only for P0 and P1. Omit it for P2 to P4.
- Example MR Comment is required for every finding.
- The MR comment must start with exactly one of: 🛑bug:, 💡suggestion:, 🔍nit:, ❓question:.
- Include a fenced code block for every finding whenever possible.
- Missing or insufficient Playwright coverage for critical behavior is a valid standalone finding when the diff changes that behavior.
- Before finishing, verify every finding has all required fields: numbered item, Severity, File, Lines, Issue, Snippet, and Example MR Comment.
- If there are no findings, write `No findings.` under `## Findings`.

## Final Note
Write one brief sentence about constraints that did not apply, missing runtime verification, or anything you could not validate.
````

## Constraints

- Do not edit files during review unless the user explicitly asks for fixes.
- Do not summarize command output instead of giving findings.
- Skip generated snapshot and locale files as directed above.
- If no findings are justified, say `No findings.` in the required section.
