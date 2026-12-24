# omp-nudge

An [Oh My Pi](https://github.com/can1357/oh-my-pi) extension that gives an agent **one more turn** when it announces what it will do next, then stops instead of doing it. Enabled by default when loaded.

For example, suppose the agent ends a turn with:

> My JSON.parse failed on SSE format. Let me parse properly:

If no tool is running and TypeSafe Jev identifies that as an unfinished step, OMP asks the same agent to continue. A completed report like “All 14 tests passed. The fix is ready.” should stay finished. A colon alone is not a trigger.

## Install

Tested on OMP 19.8.4 with Bun. No extra runtime dependencies or build step. You need a [TypeSafe API key](https://console.typesafe.ai/keys) available through OMP's TypeSafe credentials or the `TYPESAFE_API_KEY` environment variable. The environment variable takes priority.

```sh
git clone https://github.com/SnakeO/omp-nudge.git
cd omp-nudge
omp install .
omp plugin list
```

Start a new OMP session and enter `/nudge status`. The local installation links this checkout, so keep it in place. To try it without installing globally, run `omp -e ./index.js` from the checkout instead. Use one loading method at a time.

When OMP delivers a nudge, the terminal shows **Nudge sent: continuing unfinished work.** Checks that do not trigger a continuation stay silent.

## Commands

| Command | Effect |
| --- | --- |
| `/nudge` | Toggle automatic nudging. |
| `/nudge on` | Enable it, even if already on. |
| `/nudge off` | Disable it without uninstalling the extension. |
| `/nudge status` | Show the current setting without changing it. |

The setting applies across projects and sessions sharing the same agent directory. It starts **on**. Turning it off creates an empty `omp-nudge.disabled` file under `~/.omp/agent` (or `PI_CODING_AGENT_DIR` if set). Turning it on removes that file. Sessions running this version check the setting at each stop and again before returning a continuation. Turning it off doesn't cancel a turn already underway.

To keep the extension off for a particular OMP process regardless of the saved setting:

```sh
OMP_NUDGE=0 omp
```

This overrides the commands for that process without changing the saved preference. Start OMP without the override to use the saved preference again.

## How it works

1. OMP fires `session_stop` when the main agent is about to finish. This is not a timer or a check after every streamed message. OMP handles its normal continuations first.
2. The extension skips nonstandard stops, cancellation, subagents, tool calls, running jobs, pending messages, open plan reviews and tool approvals. It also skips empty text and messages ending in `?`.
3. It sends the last 200 characters at most of the final assistant text block to [TypeSafe System One](https://docs.typesafe.ai/api/system-one). Jev `jev-1.16.0` chooses between an unperformed immediate action and a legitimate stopping point.
4. Only `choice: nudge` with `probabilities.nudge` at least **0.90** qualifies. The extension checks for cancellation and pending work again before returning a native OMP continuation. It never simulates a user typing “yes”.
5. OMP supplies a hidden instruction to continue only the previously authorized step and to stop if finished, waiting, blocked or missing permission. The extension skips `stop_hook_active` turns so it cannot repeatedly nudge its own continuation.

## Privacy, cost and limits

- **External processing:** The text tail and a fixed classification question go to `https://api.typesafe.ai/v1/systemone`. The extension does not separately send user prompts, tool results, reasoning blocks, files or session history. The assistant may quote sensitive material in its reply. There is no automatic redaction. Disable nudging before working with content that cannot leave your environment.
- **Cost:** Each eligible stop can incur a TypeSafe request. A continuation uses your existing agent model and may run tools, with their normal costs and permissions. The threshold is a decision rule, not a guarantee of accuracy.
- **Failure behavior:** The request has a three-second abort signal. Missing credentials, HTTP errors, invalid decisions and timeouts do not trigger a nudge. In interactive mode a request failure can display a warning once per extension load.
- **Scope:** This won't revive a crashed process, an active but stuck tool, or a subagent. It does not inspect the full task, so it can miss unfinished steps or misread a quoted promise. Existing approval requirements still apply.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Unknown `/nudge` command | Confirm `omp plugin list` shows `omp-nudge`, then restart OMP. Check that extension discovery is enabled. |
| Setting stays off | Check `/nudge status` for the `OMP_NUDGE=0` override. |
| TypeSafe warning | Check credentials, connectivity, rate limits and access to Jev 1.16.0. Don't paste a key into chat or an issue. |
| No follow-up | Check for pending work, an approval, an earlier nudge in this chain or a normal completed answer. A low-probability decision intentionally does nothing. |
| Unexpected follow-up | Use `/nudge off`. If reporting a case, share a sanitized example and the expected behavior. |

## Update and test

From the linked checkout:

```sh
git pull --ff-only
bun run test
```

Restart OMP to load the updated code. The automated tests use simulated API responses and do not require a key. They cover decision thresholds, cancellation, competing work, loop prevention and the saved preference. To exercise the real classifier, use a non-sensitive test session with TypeSafe configured. Ask the agent to output only the unfinished example above on its first turn, then a completed answer if nudged. Expect at most one automatic follow-up.
