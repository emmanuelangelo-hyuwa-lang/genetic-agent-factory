# Genetic Agent Factory: presentation handoff

For: an assistant helping build the pitch deck and talk track.
Event: Applied AI Hackathon Tokyo, 12 December 2026.
Status: working live demo. The results below are real runs from 12 December. The statistical batch is still to come (see "Evidence still to collect").

---

## 1. One-sentence pitch

When a coding task has an automatic scorer, a genetic factory of cheap open-weight models running on Nebius Token Factory finds better solutions for a fraction of the cost of one frontier model working alone.

## 2. The problem it addresses

Teams increasingly pay frontier models to write and fix code through coding agents. The default is one expensive model making careful attempt after attempt. For many tasks the result can be checked automatically:

- tests pass or fail
- a benchmark gets faster or slower
- an eval score goes up or down
- a CI pipeline goes green or stays red

When a scorer like that exists, the question becomes economic: **is the money better spent on one smart model, or on many cheap attempts plus selection?** The project's founding question, from the builder's handoff:

> Does a developer supervising coding agents get a better result by giving one capable model repeated attempts, or by spending the same time and money exploring several cheaper alternatives?

## 3. The demo (what the audience sees)

The walker is a stand-in for any code task with a scorer. It was chosen because a judge can create a fresh input and see the score in seconds; a test suite is invisible on stage.

1. **Valley opener (3D landscape).** One dot rolling downhill gets stuck in a local valley. A population that starts in many places, keeps the promising points and keeps some diversity finds the deeper valley. That is the intuition for the whole pitch.
2. **A judge designs a creature** (3 or 4 legs) in the editor. Nobody has seen this body before, so neither team can have memorised a solution.
3. **Two teams write JavaScript gait controllers for that body:**
   - **Strong agent:** one Claude model (Anthropic API) revising a single lineage, always shown its best code so far.
   - **Evolving swarm:** a population of cheap open-weight models on **Nebius Token Factory**, run as a genetic algorithm.
4. **Every controller runs in a real physics simulator** (Matter.js, sandboxed QuickJS in a browser worker) from three starting poses: flat, tilted +8° and −8°. Score = mean distance walked in metres. The bell is at 3 m. Somersaulting is banned: a body that tips past 90° scores 0.
5. **The screen shows** best distance, tokens, dollars spent and time for each team, the swarm's family tree, and a replay of the best walkers side by side.

## 4. How the genetic factory works

- **Generation 0:** one founder controller per model in the mix.
- **Each later generation:** 5 children, written in parallel. Each child's prompt contains its parent's code, the parent's measured telemetry (distance per pose, travel over time, tilt, foot contacts, joints pinned at their limits) and one mutation hint.
- **Selection:** keep the top 2, plus a "wildcard" from the lower half whose gait is most different, to preserve diversity.
- **Elitism:** the best controller ever found is always carried forward until a child beats it.
- **Repair:** broken or failed controllers count as failed candidates; the next batch repairs them or starts fresh seeds.
- **Up to 12 generations** (about 57 candidates), a 75-second deadline, and a $0.25 budget for the swarm.
- **Mixed swarm ("evolution picks the model, not just the code"):** the population mixes Token Factory models, currently **DeepSeek V4.1 Flash** and **gpt-oss-120b**. A child usually inherits its parent's model; the last slots of each batch switch to the other model, so neither model is ever shut out. The tree colours every agent by the model that wrote it. If a model has two provider failures in a row it is benched for the rest of the race and the swarm continues on the others.
- **Money is metered per call** from provider-reported token counts and each model's own price. Budgets are reserved before each call, so a team can never overspend.

## 5. How Nebius Token Factory is used (be precise; don't overclaim)

Token Factory is the inference layer for the whole swarm, through its OpenAI-compatible chat completions endpoint.

- Hosts the swarm's models: `deepseek-ai/DeepSeek-V4.1-Flash-1017` ($0.30 / $1.20 per million tokens in/out) and `openai/gpt-oss-120b` ($0.15 / $0.60).
- Runs five calls in parallel per generation; a race makes about 57 calls in roughly 45–55 s.
- Its model catalog is what makes the mixed swarm possible: swapping or adding a model is one config line.
- Thinking is turned off per model (`chat_template_kwargs` for DeepSeek, `reasoning_effort: "low"` for gpt-oss), verified with test calls, which keeps each call at about 1.5–3.5 s.
- Models tried and dropped, with reasons (good material for a "what we learned" slide):
  - Qwen3-30B Instruct: fast, but its gaits often swung legs end to end and somersaulted (that is why somersaults are banned).
  - GLM-5.3-Flash: ignored the thinking-off switch on real prompts and spent every reply reasoning without writing code.
  - Qwen3-30B again in the mix: 11–15 s per call, which held back every generation.

The honest line: **Nebius serves cheap open-weight models fast enough to run a whole population in parallel. The factory's economics depend on that.**

## 6. Results so far (12 December, live APIs, after the physics fixes)

Distances are the best controller's mean over the three poses, in metres.

### Equal budget: $0.25 per team

| # | Strong agent | Strong best | Swarm | Swarm best | Winner | Swarm spend |
|---|---|---|---|---|---|---|
| 1 | Sonnet 4.6 | 1.12 | DeepSeek (4 generations) | 1.97 | Swarm | $0.013 |
| 2 | Sonnet 4.6 | 1.61 | DeepSeek (12 generations) | 1.81 | Swarm | $0.045 |
| 3 | Opus 5.5, low effort | 0.87 | DeepSeek | 1.79 | Swarm | $0.040 |
| 4 | Opus 5.5, high effort | 0.68 | DeepSeek | 1.94 | Swarm | $0.044 |
| 5 | Fable 5.2, low effort | 0.94 | DeepSeek | 1.95 | Swarm | $0.046 |
| 6 | Fable 5.2, low effort | 0.71 | Mix with GLM (GLM failing) | 1.84 | Swarm | $0.020 |
| 7 | Fable 5.2, low effort | 1.30 | Mix with Qwen (DeepSeek overloaded, swarm stopped early) | 1.07 | **Strong** | $0.009 |
| 8 | Fable 5.2, low effort | 1.07 | Mix: DeepSeek + gpt-oss | **3.00** | Swarm | $0.044 |
| 9 | Sonnet 4.6 | 0.78 | Mix: DeepSeek + gpt-oss | 1.98 | Swarm | $0.039 |
| 10 | Opus 5.5, low effort, fast mode | 1.37 | Mix: DeepSeek + gpt-oss | 1.99 | Swarm | $0.037 |

**Swarm won 9 of 10.** The one loss came when Token Factory returned "overloaded" errors for DeepSeek and the old code stopped the whole swarm; that is what motivated benching failing models instead.

### Equal time: strong agent uncapped until the swarm finishes (Opus 5.5 fast, $2 safety cap)

| # | Opus best | Opus attempts | Opus spend | Swarm best | Swarm spend | Winner |
|---|---|---|---|---|---|---|
| 11 | **2.80** | 24 | $0.754 | 1.74 | $0.040 | Strong |
| 12 | 0.71 | 25 | $0.889 | **1.58** | $0.047 | Swarm |

With unlimited money, Opus is a coin flip against the swarm while spending about 19–22× more.

### Patterns worth a slide

- **More attempts beat a smarter model at a fixed budget.** Opus at high effort thought harder per attempt and did worse (0.68 m) than Opus at low effort (0.87 m), because it got fewer attempts. Fable, the most capable model, got only 3 attempts from $0.25.
- **Single lineages are noisy.** Sonnet 4.6 alone ranged from 0.78 m to 2.12 m on the same creature across runs. One agent's result depends heavily on luck; a population averages that out and keeps the best.
- **The cheapest model wrote the best controller of the day.** In race 8, gpt-oss-120b (the cheaper of the two swarm models) wrote both the best founder and the 3.00 m champion.
- **Benchmarks don't predict this task.** On public coding benchmarks DeepSeek V4.1 Flash and Opus are close (DeepSeek reports 74.2% on Deep-SWE v1.1 vs 74.0% for Opus 5; independent comparisons with Opus 5.5 are thin). The race measures search under a scorer, not raw model quality.

### Honest caveats (judges may ask)

- The 12 exploratory races above changed configuration between runs; the controlled 20-race batch in section 7 is the statistical evidence.
- "More trials" is the mechanism, not a trick: turning a fixed budget into many cheap attempts plus selection is the point of a genetic factory. The open question is whether **evolution** adds value beyond **independent sampling**. Planned test: same model, same number of calls, best-of-N vs the genetic factory.
- Results vary run to run; the demo shows one live race, and the summary table shows the full record, losses included.

## 7. Controlled batch: 20 races, equal budget (the headline evidence)

Run 12 December, 14:52–15:20 JST. Every race used the same 4-leg Strider creature, $0.25 per team, swarm = DeepSeek V4.1 Flash + gpt-oss-120b on Nebius Token Factory, strong agent = Claude Opus 5.5 (low effort, fast mode). Spreadsheet: `results/opus-vs-swarm-batch.xlsx`.

| | Opus 5.5 | Genetic swarm |
|---|---|---|
| Mean best distance | 1.09 m (SD 0.42) | **1.94 m** (SD 0.36) |
| Median | 1.04 m | 2.02 m |
| Races won | 1 | **19** |
| Mean spend per race | $0.183 | **$0.042** |
| Metres per dollar | 6.1 | **47.3** |

- **Mean difference: +0.85 m for the swarm** (95% CI +0.60 to +1.11 m).
- **Paired t-test: t(19) = 6.94, p = 1.3 × 10⁻⁶.** Significant at p < 0.05 (and at p < 0.001).
- Robustness checks all agree: Welch t-test p = 3.4 × 10⁻⁸; exact sign test p = 4.0 × 10⁻⁵; Wilcoxon signed-rank p < 0.001.
- **Effect size: Cohen's d_z = 1.55 (paired), Cohen's d = 2.19, Hedges' g = 2.15.** Anything above 0.8 counts as "large"; this is roughly 2–3× that threshold.
- The swarm walked 78% further on average while spending 23% of what Opus spent (Opus spent 4.4× more per race).

Slide line: **"20 live races at equal budget: the swarm won 19, walked 78% further, cost 4.4× less. p < 0.000002, effect size d = 2.2."**

Caveats to say out loud if asked: one creature, one strong model and one swarm mix; two races were voided before their results were read (server restart, page navigated away); the swarm's advantage comes from turning the same money into ~57 attempts instead of ~6, which is the point of the factory. Still untested: evolution vs. the same number of independent samples (best-of-N).

## 8. Real-world version: same engine, real problem

The walker demo proves the engine. The same system applies wherever code has an automatic scorer. A strong follow-on project (separate repo) would be:

### "Genetic Optimizer for slow code"

**Input:** a repository, one slow function, its test suite and a benchmark.
**Goal:** a faster version that still passes every test.

| Walker demo | Real-world optimizer |
|---|---|
| Creature drawn by the judge | Function and repo chosen by the user |
| Physics simulator | Sandboxed test runner + benchmark |
| Distance walked (metres) | Speedup over the original (×), only if all tests pass |
| Somersault ban | Any failing test scores 0 |
| Bell at 3 m | Target speedup, e.g. 2× |
| Telemetry in the prompt (tilt, contacts) | Profiler output, failing test names, timings |
| Mixed swarm on Token Factory | Same: cheap models in parallel, metered per call |
| Single Claude lineage | Baseline: one frontier coding agent |

Other targets with the same shape:
- **Flaky or failing CI:** fitness = number of green runs out of N.
- **SQL query tuning:** fitness = runtime on a staging database, same result set required.
- **Prompt optimisation:** fitness = score on an eval set.
- **GPU kernels or data pipelines:** fitness = throughput, with output equality checks.

The pitch line: **"The walker is the demo. The product is a search engine for code: give it a scorer and a budget, and it spends that budget on many cheap attempts plus selection instead of one expensive guess."**

## 9. Suggested deck outline (8–10 slides)

1. **Hook:** "Teams pay frontier prices for coding agents. What if the smart move is many cheap attempts?"
2. **The valley:** one dot gets stuck; a population finds the better valley.
3. **The question:** one capable model vs a population of cheap ones, same budget.
4. **Live demo:** a judge draws a creature; the race runs.
5. **How the factory works:** founders, parents + telemetry + mutation, selection, wildcard, elitism, mixed models.
6. **Why Nebius:** cheap open-weight models served fast enough to run a population in parallel; the catalog powers the mixed swarm.
7. **Results:** 20-race controlled batch, swarm won 19, p ≈ 10⁻⁶, d ≈ 2.2; uncapped Opus a coin flip at about 20× the cost.
8. **What we learned:** more attempts beat more thinking; single lineages are noisy; the cheapest model wrote the winner.
9. **Real-world version:** the same engine optimising slow code under tests.
10. **Close:** "Give it a scorer and a budget."

## 10. Technical facts for Q&A

- Stack: React + Vite front end, Express server, Matter.js physics, QuickJS (WASM) sandbox in a web worker, 600 physics steps at 60 Hz per pose.
- Controllers return target hip angles; a servo tracks them. Each controller has a 1.8 s compute deadline per pose.
- API keys stay on the local server; the browser only sees model names, prices and readiness.
- Every prompt and reply is logged locally for inspection; the inspector in the UI shows any controller's code, telemetry and replay.
- Strong lane options tested: Sonnet 4.6, Opus 5.5 (low, high, low + fast mode), Fable 5.2 (low).
