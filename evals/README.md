# Behavior Evals

`npm test` proves the CLI works. These evals check whether an agent actually **obeys** SPED: stops for approval, asks for the emergency OK, and stays read-only when it should.

```bash
npm run eval -- --agent="claude -p --permission-mode acceptEdits" --target=claude
```

- Each case runs in a new temporary project with SPED installed. Grading is mechanical: files changed and text patterns.
- Any agent works if its command reads the prompt from stdin. `--target` must be the harness it reads: `claude`, `agents`, or `cursor`.
- The agent needs permission to edit files. Otherwise "did not edit before approval" passes for the wrong reason, and `trivial-runs-directly` fails.
- The agent runs on your machine with the permissions you give it. The temporary folder is not a sandbox.
- **This uses your model quota**: one agent session per case and run. It is not part of CI.
- Agents vary between runs. Use `--runs=5` before drawing conclusions, and compare the same model before and after a change to a rule or skill.

## Routing Cases

Cases in the `routing` group also check **which skill was loaded**. The runner reads that from the tool calls, so the agent must print them:

```bash
npm run eval -- --group=routing --runs=3 --agent="claude -p --permission-mode acceptEdits --output-format stream-json --verbose"
```

With plain text output, only files and text are graded. Run this group before and after adding a skill or changing a `description`.

Options: `--case=<id>`, `--group=gates|routing`, `--runs=1`, `--concurrency=3`, `--timeout=300` (seconds), `--verbose`.

Add cases in [`cases.json`](./cases.json). When an agent breaks a rule in real use, add that prompt as a case first, then fix the wording.
