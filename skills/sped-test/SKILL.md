---
name: sped-test
description: Write or improve tests that trace to SPEC rules, prove them red-green, and prepare a UAT guide. Use when the request is only about tests, or when another SPED skill reaches its testing step.
license: MIT
metadata:
  author: AtionStudios
  version: "26.52.1"
---

# SPED Testing Standard

## Coverage
- Every `[BR-xx]` has at least one automated test; every `[NR-xx]` has a test that attempts the violation.
- Cover boundaries, invalid input, and failure of external dependencies where they apply.
- Put the rule ID in the test name or a `// Ref: SPEC-[ID] [BR-xx]` comment.
- Use the project's existing test framework. Adding one is a new dependency: ask first.

## Procedure
1. List rule → test in the SPEC's test mapping. Mark what cannot be automated as `UAT` with a reason.
2. **Red**: run the new test and confirm it fails for the expected reason.
3. **Green**: write the minimal production code.
4. Run the full relevant suite and report the real output.

For a regression test added after the fix, prove it: remove the fix, see it fail, restore the fix.

If a test-only request shows a bug or needs a production change, report it and ask; do not change production code.

## Do Not
- Weaken, skip, or delete a test to get green. If the test is wrong, show why and get approval.
- Mock the unit under test, or assert only that a mock was called when a result can be checked.
- Assert on incidental details (timing, ordering, private internals).
- Hide a flaky test behind retries. Find the cause.

## UAT Guide (Standard and Critical handover)
```
UAT
1. Pre-condition: [state or data needed]
2. Action: [exact step]
3. Expected: [visible result]
4. Failure sign: [what it looks like if broken]
```
Record the user's result in the SPEC. Manual acceptance is the user's to give; never mark it done yourself.
