# Genetic Agent Factory — handoff for Claude

**December 12, 2026 · Applied AI Hackathon Tokyo · local working copy**

**Start here.** The builder wants you to read this for context, then wait for their next message. They will choose the remaining debugging task. They prefer to shape the idea and consequential early implementation choices together. Once a direction is agreed, they give the implementer latitude to build and test it. See [AGENTS.md](AGENTS.md).

The builder’s credential instruction is **“DO NOT PULL API KEYS!”** The builder already saved the credentials locally. Leave secret values in the existing server environment. Use the public configuration endpoint for readiness and the in-app inspector for controller errors. Opening the dashboard, reading the private `.env`, printing the environment, or asking the builder to paste keys is unnecessary. Rehearsal and the test suite work offline with zero provider spend.

## What the builder wants to demonstrate

The software-engineering question is whether a developer supervising coding agents gets a better result by giving one capable model repeated attempts or by spending the same time and money exploring several cheaper alternatives. The builder wanted a judge to supply a fresh input and watch actual generated code produce an objectively measurable result. The walker makes the difference between attempts visible in seconds.

The pitch opens on a 3D landscape. A single dot following the downhill slope can settle in a local valley. A population starts in several places, selects promising points, and retains some diversity. In the arena, a judge draws a body with three or four legs. Claude and a population of Nebius agents write controllers for that same creature. The bell, tree, replay, spend and clock let the audience judge the outcome. **Either team can win.** Whether cheap parallel attempts actually win more often or reach the bell faster is an open empirical question.

The original brief targeted a four-hour build, demo readiness by 15:30 Tokyo time, roughly 60–90 seconds for a full table run, visible use of Nebius as the sponsor, and a legible dark UI. A race can finish early. A broken generated program should cost its team an attempt while the app stays responsive.

## The live run that prompted debugging

These are the values visible in the builder’s screenshot **before the fixes below**. The creature was Strider with four legs, three starts, a 75-second deadline and a $0.25 ceiling per team. Prices here are the rates configured for that run, in USD per million tokens.

| Lane | Model and configured rates | Observed result |
| --- | --- | --- |
| Strong | Anthropic `claude-sonnet-4-6` · $3 input / $15 output | S0.1 failed, S1.1 scored 0.16 m, S2.1 scored **0.89 m**, S3.1 failed, and S4.1 scored 0.04 m. The deadline hit at 75.0 s. The UI showed 7,630 tokens and **at least $0.07048** because usage was incomplete. |
| Swarm | Nebius `Qwen/Qwen3-30B-A3B-Instruct-2507` · $0.10 input / $0.30 output | One failed seed, 795 tokens, $0.00017 and 6.0 s elapsed. The lane showed “No viable controller” and produced zero children. |

The builder also saw a walker bounce and then microvibrate. The screenshot establishes the scores and stopping states. The historical controller source and exact seed error were unavailable afterward. The app keeps candidates, code and replays in browser memory. If a future run has a surprising node, open its inspector before refreshing or starting another race.

## How a race actually works

| | Strong lane | Swarm lane |
| --- | --- | --- |
| First attempt | Claude receives the creature geometry, goal and controller contract. | One Nebius call receives the same geometry, goal and contract. |
| Subsequent attempts | One request at a time. Claude gets its previous code and measurements, or its error if the attempt failed. When the best working attempt differs from the previous one, its code and score are included as a reference. The parent in the tree is still the preceding attempt. | Each generation requests five children concurrently. A child gets a parent’s code and measurements plus a mutation hint. The top two valid candidates survive. When enough are available, one lower-ranked wildcard survives for a different pattern of foot contact and body tilt. Each child has one parent. |
| Stop | Reach the bell from all three starts, deadline, spending limit, provider stop, or manual stop. | Same limits, plus a cap of 12 generations (G00–G11, at most 56 candidates; raised from 4 on 12 Dec because DeepSeek finished four in 15 s). In stage mode the audience can also end the swarm by pruning every survivor. |

Both lanes start together and share a pool of up to three **simulation** workers. Each lane has its own spending ledger and defaults to a $0.25 cap. The proxy reserves money for in-flight requests, charges provider-reported usage, and marks unknown usage. A provider error or budget stop ends that lane. A malformed controller is a failed candidate and can be repaired. Each provider request has a 25-second timeout and a 900-token output limit.

**Local rehearsal** uses the same simulator, selection, tree and replay. It starts from a tuned oscillator for the leg count and mutates rate, amplitude, phase and bias locally. Both lanes start from the same rehearsal gait. Rehearsal timing includes artificial waits. Stage mode pauses the shared race clock after G02 while the audience votes on survivors. **Live APIs** asks the models to write their own seeds and revisions. Rehearsal distances and timings are unsuitable as evidence of either provider’s performance.

## What the controller sees and what the score means

The model returns a fenced JavaScript block defining `function control(state)`. The simulator calls that function 60 times per simulated second. The model receives a summary between attempts. It never watches the replay as input.

- **Input.** Elapsed seconds, hip angles relative to the body in radians, joint speeds in rad/s, a contact flag per foot, body angle, body X/Y in pixels, and mutable memory. Memory resets for each starting pose.
- **Output.** One finite **target hip angle** per leg, in the same frame as the hip angles (leg minus body, 0 = straight down). A built-in servo (gain 21.6 rad/s per rad, capped at 7.2 rad/s) drives each hip toward its target. Targets are clamped to ±1.35 rad around the drawn rest angle. Increasing the angle sweeps a downward foot toward negative X, so a planted foot can push the body right. *Changed 12 Dec: the earlier motor-speed contract let open-loop gaits drift into the stops and jam; see the debugging note below.*
- **Evaluation.** Simulate 10 seconds each from flat, +8° and −8°. The score is mean **final** forward displacement in metres across those starts. The bell condition is crossing 3 m at any point in **each** start. **Somersaults are banned (12 Dec):** a start where the body ever tips past 90° scores 0 and cannot ring the bell. Stalling is reported as telemetry. A controller can earn distance from an initial lunge.
- **Replay.** The canvas loops the flat start of the selected candidate or each team’s best. Its two faint ghosts are other candidates. The inspector shows code, parent, failure reason when available, and per-pose final distance, last-two-second travel, and first tip past 90°. A flat replay and the three-pose scoreboard can legitimately show different distances.
- **Isolation.** Each pose gets a fresh QuickJS/WASM context in a disposable browser worker with a 4 MiB heap. The worker has an eight-second startup watchdog and a two-second simulation watchdog, with a 1.8-second VM deadline. A throw, invalid array, non-finite target, or timeout fails that candidate.

## Repairs already in the working copy

| Observed problem | Current behavior and evidence |
| --- | --- |
| A failed swarm seed left the population empty. | The next generation mixes repairs of failed code with independent fresh seeds. If all children later fail, usable parents from the previous successful generation remain available. Provider and budget stops still take precedence. A browser run with fixture responses exercised a failed seed, a later completely failed generation, and recovery through G03. |
| Claude lost its best attempt after a bad revision. | Its next prompt can include the best working code as well as the immediately preceding result. Both teams now receive five two-second travel measurements per pose, so an early shove followed by a stall is visible in the feedback. A browser fixture exercised the strong revision path after a failure and a lower score. |
| A hip repeatedly reversed its motor at the joint limit. | Outward speed now falls as the joint approaches its stop. Each starting pose is positioned from its actual lowest vertex. Foot sensing uses the distal leg geometry and separate contact/release thresholds. A regression test holds a motor against its stop, measures late angular variation, then verifies it can reverse. |
| The replay exaggerated sliding and made steps look jerky. | The body, feet and track now share one world-to-screen scale. The flat trajectory has 301 frames including both endpoints, sampled at 30 Hz and interpolated during playback. Browser verification covered pause and resume. |

## Local setup and entry points

The project is at this repository folder. At handoff, Node was listening on both loopback ports. **4176** is the configured arena the builder used. **4175** was used for rehearsal. The mode selector determines whether pressing Start uses providers. For a free reproduction, explicitly select **Local rehearsal → Start rehearsal**. [Arena](http://127.0.0.1:4176/) · [Stage mode](http://127.0.0.1:4176/?mode=stage) · [Valley opener](http://127.0.0.1:4176/valley)

Run the local checks from the project root with Node 22.12+ or Node 24 and dependencies installed.

```sh
npm test
npm run build
```

For a fresh checkout, `npm ci` installs the locked dependencies. If the configured server is stopped, `PORT=4176 npm start` serves the current production build and lets Node load the existing settings. Rebuild and refresh after frontend changes on that server. For source development, `npm run dev` runs Express with Vite middleware. Its default port is 4175, so use an available port if both listeners are active. The working copy showed the application source as untracked at handoff. Continue from this directory to retain the current implementation.

`GET /api/config` returns public model IDs, readiness, configured rates and budget. `POST /api/runs` creates the current run and resets the server ledgers. In live mode the browser then sends the run ID with each `POST /api/generate`. Starting another live run on the same server supersedes the previous run ID. The server holds credentials and accounting. The browser owns orchestration, simulation results and replay.

## Verification baseline and open questions

**All 14 repository tests passed again at handoff.** The production build passed in the previous debugging session. Its browser checks used local provider fixtures. The following figures were reproduced directly through QuickJS and Matter.js with the preset rehearsal seeds. Entries under flat travel are successive two-second distances in metres.

| Rehearsal seed | Mean final distance over three starts | Flat travel, 0–10 s | Tipped on any start? |
| --- | ---: | --- | --- |
| Strider, four legs | 2.68 m | 0.39, 0.52, 0.62, 0.55, 0.62 | No |
| Tripod, three legs | 1.29 m | 0.22, 0.24, 0.28, 0.07, 0.46 | No |

A separate test controller crosses the 3 m bell from all three starts. These results establish that the current simulator can sustain forward movement. The prior session did not run a paid post-fix comparison. The frequency of stalls in fresh live code, the builder’s experience of the revised replay, and the relative performance across custom creatures remain open. The builder will specify which question to pursue next.

## Where to look

| Question | Relevant source |
| --- | --- |
| How are requests scheduled, parents selected and retries bounded? | [src/evolution.ts](src/evolution.ts), especially `startExperiment`, `strongLane`, `swarmLane` and `survivors` |
| What exactly did an agent receive? | [src/prompts.ts](src/prompts.ts) builds the prompt. [server/providers.mjs](server/providers.mjs) formats it for the provider, extracts fenced code and accounts for usage. |
| Where are race constants, geometry and gait parameters? | [src/config.ts](src/config.ts), [src/sim/creature.ts](src/sim/creature.ts), [src/ui/Editor.tsx](src/ui/Editor.tsx) |
| Is the stall in the physics or its display? | [src/sim/world.ts](src/sim/world.ts) produces `travelBy2s`, tilt, contact fractions and frames. [src/ui/Track.tsx](src/ui/Track.tsx) draws those frames. |
| Why did a controller fail or time out? | [src/sim/runtime.ts](src/sim/runtime.ts), [src/sim/worker.ts](src/sim/worker.ts), [src/sim/score.ts](src/sim/score.ts) |
| Where are the server routes and UI? | [server/index.mjs](server/index.mjs), [src/main.tsx](src/main.tsx), [src/ui/Tree.tsx](src/ui/Tree.tsx), [src/ui/Valley.tsx](src/ui/Valley.tsx) |
| What can be reproduced without a paid run? | [Physics and gait tests](tests/physics.test.ts), [swarm recovery tests](tests/swarm-recovery.test.ts), [selection tests](tests/selection.test.ts), [provider and budget tests](tests/providers.test.mjs) |

## 12 December debugging pass

- **Root cause of stalls and microvibration.** Under the old motor-speed contract, a plain sine of speed (the first thing a model writes) drifted every hip into its ±1.35 rad stop within about three seconds. The hips stayed pinned, the creature buzzed in place, and the score came only from the opening lunge. A controller returning all zeros scores 0.02 m, which is what most swarm nodes in the 12 Dec live run scored.
- **Fix.** Controllers now return target angles and the simulator runs the servo. The rehearsal gait is mathematically identical (2.68 m Strider, 1.29 m Tripod). A plain open-loop sine gait now keeps walking; one simple travelling wave reaches 5.28 m.
- **Feedback.** Telemetry adds `atStop`, the fraction of time each hip sat pinned at its range limit. The inspector shows it when any leg exceeds 20%.
- **Prompt.** Lists every leg's rest angle and allowed range, and asks for code only.
- **Provider output.** The cap rose from 900 to 1,500 tokens, since Claude's replies averaged roughly 770–960 output tokens and likely lost their closing fence. Extraction now accepts untagged fences, a final unclosed fence, and `const control =`.
- **Sliding with motionless legs (fixed later on 12 Dec).** Matter applies friction only to velocities, so a loaded foot crept a little every tick. A controller holding a lean slid about 0.7 m per 8 s with its legs still, and evolution selected for it. A nearly stationary planted foot (moving under 0.3 px per tick) is now held by a weak spring (stiffness 0.01). It releases when the foot lifts 0.6 px or slips 3 px. Feet already scuffing faster are left to Matter's kinetic friction: an ungated first version cut Claude's real live gaits from 1.25 m to 0.43 m. Holding still now travels 0.00 m and fast vibration in place about 0.1 m. Strider rehearsal seed is `[8, 0.35, 0.4, 0.15]` (2.42 m, steady, below the bell so evolution has work to do; the old seed reached 3.22 m and rang the bell on its first try). The tripod rehearsal seed changed to `[8, 0.6, -2.25, 0.35]` (1.50 m, upright on all starts) because the old one tipped on the ±8° starts. Regression tests cover both exploits.
- **First logged live run (12 Dec, 13:2x).** Claude writes real stance/recovery gaits; re-simulated with the final grip they score 1.69, 1.01 and 0.97 m. Many Qwen controllers gate their stride on foot contact and deadlock after about 2 s with two legs planted, then score exactly 0 for the rest of the pose (before the grip fix they slid instead). Every provider call took 12–20 s, so each team gets about four rounds in 75 s. Prompts and controllers from live runs are in `runs/<run id>.jsonl` (gitignored).
- **Somersault ban.** In the second logged run the swarm's top two scores (1.35 m and 1.28 m) came from rolling over. A start that tips past 90° now scores 0 and cannot ring the bell, the prompt says so, and the inspector shows "Flipped at … · scores 0". Regression fixture: `tests/fixtures/swarm-somersault.js`.
- **Swarm model switched to `deepseek-ai/DeepSeek-V4.1-Flash-1017` (12 Dec).** Qwen3-30B-A3B rolled 9 of 16 controllers over by swinging legs end to end. DeepSeek thinks by default and spent all 1,500 output tokens before writing code, so swarm requests now send `chat_template_kwargs: {thinking: false, enable_thinking: false}` (verified: zero reasoning tokens, about 0.6 s for a short reply). First clean race: swarm 1.97 m in 15 s for all four generations, Claude 1.12 m. A swarm run costs about $0.01–0.03.
- **A Codex supervisor restarts the server on any file change in the project folder.** `node --watch-path=.env --env-file=.env server/index.mjs` (started 12:22 from the ChatGPT app's Codex) relaunches port 4176 whenever anything in the folder is written, including `dist/` rebuilds. Run logs therefore go to the system temp folder (`$TMPDIR/genetic-agent-factory-runs`, override with `RUN_LOG_DIR`); earlier logs are in `runs/`. Do not write files in the project during a live race.
- **Provider failures back off and stop.** A transient provider failure waits 1, 2, 4 then 8 s before the next request, and four in a row end that team's lane ("gave up after 4 tries"). Without the cap, an instant connection failure once looped the strong lane 2,448 times.
- **Mixed swarm (12 Dec).** The swarm draws agents from several Token Factory models: the primary `CHEAP_MODEL_ID` plus `CHEAP_EXTRA_MODELS` (`id:input$:output$`, comma-separated; default `openai/gpt-oss-120b:0.15:0.6`; set it empty for a single-model swarm). G00 seeds one founder per model. Each child usually inherits its parent's model, and the last slots of each batch switch to the other models, so selection decides which models' code survives. Every call is priced with its own model. A model with two provider failures in a row is benched for the rest of the race; the lane stops only when every model is benched. The tree colours agents by model. gpt-oss is sent `reasoning_effort: "low"`; the others get the thinking-off template switch. GLM-5.3-Flash (ignores thinking-off, spent every reply reasoning) and Qwen3-30B Instruct (11–15 s per call) were tried and dropped. First clean race with DeepSeek + gpt-oss: swarm **3.00 m** in 49.9 s for $0.044 (champion written by gpt-oss at G11), against Fable 5.2 low effort at 1.07 m for $0.198.
- **Strong lane is back on Claude Sonnet 4.6** (`STRONG_MODEL_ID=claude-sonnet-4-6`, $3/$15, no thinking, 2,000-token cap, 60 s timeout; `effort: low` is sent only to always-thinking models such as Opus 5.5 and Fable). Opus 5.5 and Fable both lost every race (0.68–1.30 m); Sonnet 4.6 had the best strong-lane result (2.12 m).
- **No deadline for the strong agent in live runs (12 Dec).** The 75 s deadline now applies only to the swarm. The strong lane keeps revising until it reaches the bell or its $0.25 budget, with a safety stop at 5 minutes (`race.strongMaxMs`). Swarm replies that land after its deadline are discarded. Rehearsal keeps one shared 75 s deadline, because rehearsal has no budget to end the strong lane. Fast mode is not available for Sonnet 4.6 (Anthropic offers it on Opus 5.5 at $8/$40, and on Fable 5.2).
- **Strong lane is now Claude Opus 5.5, low effort, fast mode** (`STRONG_MODEL_ID=claude-opus-5-5`, fast prices $8/$40, `STRONG_SPEED=fast`). Verified fast (`usage.speed: "fast"`): 1.2–2.7 s per attempt. First race: Opus 1.37 m in 5 attempts over 10 s for $0.153; mixed swarm 1.99 m for $0.037. The budget reservation (2,000-token cap × $40/M) stopped Opus with about $0.10 left; its replies were 260–680 tokens.
- **The strong agent now runs until the swarm finishes (12 Dec).** It no longer stops at the shared $0.25. It keeps revising until the swarm lane ends (bell, generation cap or deadline), shown as "Swarm finished". It has its own safety cap, `STRONG_BUDGET_USD` (default $2), plus the 5-minute stop. The swarm keeps its $0.25 (`RUN_BUDGET_USD`) and 75 s. This makes the race **equal time, not equal money**, so the spend figures carry the cost comparison.
- **Controlled batch (12 Dec, 20 races, equal $0.25 budgets):** swarm won 19/20, mean 1.94 m vs Opus 5.5 1.09 m, paired t p = 1.3e-6, Cohen's d_z 1.55. Data and formulas: `results/opus-vs-swarm-batch.xlsx`. For this, `.env` now has `STRONG_BUDGET_USD=0.25` (equal budgets again) and `strongOutputLimit` is 1,200 tokens so Opus gets ~6 attempts from $0.25 instead of ~5. Set `STRONG_BUDGET_USD=2` to go back to "Opus until the swarm finishes".
- **Batch runs need a server without the file watcher.** The Codex supervisor restarted port 4176 mid-race with no file change, so the batch ran on `PORT=4177 npm start`.
