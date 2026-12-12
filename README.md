# Genetic Agent Factory

A judge designs a walker. A single Claude lineage and a genetic population of cheap open-weight models on Nebius Token Factory write JavaScript gait controllers for the same body. Both teams get the same simulator and per-team API spending cap.

**Result (12 Dec 2026, 20 live races, $0.25 per team):** the swarm won 19 of 20. Mean best distance was 1.94 m for the swarm against 1.09 m for Claude Opus 5.5, at $0.042 vs $0.183 per race. Paired t-test p = 1.3 × 10⁻⁶; Cohen's d_z = 1.55. Data and formulas: [`results/opus-vs-swarm-batch.xlsx`](results/opus-vs-swarm-batch.xlsx). Pitch notes: [`PITCH_HANDOFF.md`](PITCH_HANDOFF.md).

## Run locally

Use Node 22.12+ or Node 24.

```sh
npm install
npm run build
npm start
```

Open [the arena](http://127.0.0.1:4175/), [stage mode](http://127.0.0.1:4175/?mode=stage), or [the valley opener](http://127.0.0.1:4175/valley). For development use `npm run dev`. The server listens on loopback.

## Rehearse

Choose **Local rehearsal**, edit the creature or use a preset, and start. Rehearsal runs local parameter mutations and real physics. Its API spend is zero. Click a lineage node to inspect its JavaScript and replay its flat-pose trajectory. The distance score averages all three poses. Stage mode pauses the shared clock after generation 2 for an audience vote if the swarm is still racing.

## Enable live generation

Copy `.env.example` to `.env` locally. Fill in the model ID, API credential and input/output rates per million tokens for each provider you want to enable. Anthropic settings may be left empty for a Nebius-only run. Restart the server after changing the file. The browser receives only model names, configured rates, readiness and the shared budget. Provider keys stay on the server. To keep a rehearsal server running on port 4175 while starting a configured live server, use `PORT=4176 npm start` and open [the second arena](http://127.0.0.1:4176/).

### API keys and the configuration used for the results

You need your own keys; none are in this repository.

1. **Nebius Token Factory** (the swarm): create an API key in the [Token Factory console](https://tokenfactory.nebius.com/) and put it in `NEBIUS_API_KEY`.
2. **Anthropic** (the strong agent): create a key in the [Claude Console](https://platform.claude.com/) and put it in `ANTHROPIC_API_KEY`. Optional: leave it empty for a swarm-only run.

These `.env` values reproduce the 20-race batch:

```sh
NEBIUS_BASE_URL=https://api.tokenfactory.nebius.com/v1
CHEAP_MODEL_ID=deepseek-ai/DeepSeek-V4.1-Flash-1017
CHEAP_INPUT_USD_PER_M=0.3
CHEAP_OUTPUT_USD_PER_M=1.2
# Extra swarm models, id:inputPrice:outputPrice, comma separated (this is the default)
CHEAP_EXTRA_MODELS=openai/gpt-oss-120b:0.15:0.6

STRONG_MODEL_ID=claude-opus-5-5
STRONG_SPEED=fast              # fast mode doubles the price, so:
STRONG_INPUT_USD_PER_M=8
STRONG_OUTPUT_USD_PER_M=40

RUN_BUDGET_USD=0.25            # swarm budget per race
STRONG_BUDGET_USD=0.25         # strong-agent cap; set 2 to let it run until the swarm finishes
```

A race costs about $0.25 with these settings (about $0.85 with `STRONG_BUDGET_USD=2`). Prices are the providers' list prices on 12 Dec 2026; check them before relying on the dollar figures.

- [Nebius Token Factory quickstart](https://docs.tokenfactory.nebius.com/quickstart)
- [Anthropic Messages API](https://platform.claude.com/docs/en/api/messages/create)

**Live APIs** uses only configured providers. A failed provider is marked in its lane. Usage comes from provider responses, including responses that lack usable controller code. USD totals multiply reported input/output tokens by the configured rates. These are metered costs at those rates. Account credits and billing discounts are outside the calculation.

Each team defaults to a $0.25 run ceiling. The proxy reserves a conservative allowance for each in-flight response before dispatch, then charges the measured usage. A call with unavailable usage stops further requests for that team. An interrupted call may already have incurred a provider charge. The UI marks incomplete usage.

## Simulation

Every controller sees 600 motor updates per pose. A fresh QuickJS/WASM context provides the controller's mutable memory and JavaScript runtime with a 4 MiB heap limit. It runs inside a disposable browser worker. A watchdog terminates stuck simulations. Only serialized sensor readings and target hip angles cross the runtime boundary. The controller receives no browser or network APIs.

Claude writes one controller per attempt. After the simulation it gets the code, distances traveled in two-second intervals for each start, tilt, foot contact measurements, and how long each hip sat pinned at its range limit. If a revision loses ground or fails, Claude also receives its best working code so far. Click an attempt to see how far it moved in the final two seconds and when it tipped. Both teams use the same sensors and servo limits. Controllers return a target angle per hip; a built-in servo drives each hip toward it at up to 7.2 rad/s within ±1.35 rad of its drawn rest angle. The tuned starting gaits in local rehearsal run only in rehearsal.

The tree retains the top two viable controllers and a behaviorally distinct wildcard from the lower half. Live children receive their parent's code, telemetry and a mutation hint. The swarm runs a seed plus up to eleven generations of five children, stopping early at the bell or the deadline. If the seed fails, the next batch alternates repair prompts with independent seeds. If a whole generation fails after a successful one, the next batch uses the last viable parents. All recovery attempts count toward the same budget and deadline. The swarm mixes models: one founder per model, children usually inherit their parent's model, and the last slots of each batch go to the other models. A model with two provider failures in a row is benched for the rest of the race. The swarm stops at the bell, after twelve generations, or at its 75-second deadline. The strong model refines one lineage until it reaches the bell in all three poses, runs out of budget, or the swarm finishes (rehearsal uses one 75-second deadline for both). In stage mode the active time excludes voting. Earlier completion is possible.

## Verification

```sh
npm test
npm run build
```

The tests use artificial provider responses and exercise usage accounting, spending limits, controller isolation and three-pose physics without making paid requests.

## Deploy to Vercel

`vercel.json` and `api/index.mjs` run the same server on Vercel: the Vite build is served statically and `/api/*` goes to one serverless function. A hosted copy **refuses live runs until you set `ACCESS_CODE`**, then asks visitors for that code once per browser session before anything paid starts. Rehearsal stays free and open.

In the Vercel project's **Settings → Environment Variables**, add the same values as your local `.env` plus `ACCESS_CODE` (a passphrase you give to judges), then redeploy. Keys stay on Vercel's servers; the browser only ever sees model names, prices and readiness. Budgets are kept per run in each serverless instance, so treat `RUN_BUDGET_USD` as a per-run guide rather than a hard account limit, and set a spending limit in each provider's console too.
