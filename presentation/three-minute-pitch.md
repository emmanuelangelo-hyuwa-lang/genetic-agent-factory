# Genetic Agent Factory · three-minute pitch

Open the valley and arena in separate tabs. Use the automatic table mode for this version. Have the [saved controller replay](somersault-replay.gif) available locally. The playbook gives both rounds three minutes. Table judges have another one to two minutes for questions, finalists one minute. The five criteria carry five points each. [Builder Playbook, section 6](https://bedecked-plot-c5f.notion.site/English-41929526824981f7a06bff16ad4f0060)

## Talk track

### 0:00–0:25 · The engineering decision

“Your coding agent writes a function that passes the tests but runs slowly. Do you spend your next quarter revising its first idea, or trying several different ones? Today you can see that decision play out in a robot race.

“Spotify studied what happens when a playlist gives relevant, unfamiliar music a chance. Here’s my version for code. What happens if we give a different way of walking another shot?” [Spotify Research](https://research.atspotify.com/2021/3/shifting-consumption-towards-diverse-content-via-reinforcement-learning)

### 0:25–0:45 · One dot, then Population

*Click One dot. Let it settle. Click Population.*

“Where’s the lowest valley? You can see it. This dot can only feel the slope underneath it. Watch where it stops. Now try a population. In our genetic algorithm, each dot is a controller. Its children inherit the code and change it.”

### 0:45–1:05 · Give the judge the controller problem

*Switch to the arena. At a table, start with Tripod and let the judge draw its fourth leg. On stage, ask the room for three or four legs and select the matching body. Start the race by the one-minute mark.*

“You choose the body. Both teams get that exact geometry. Claude writes one controller, sees what happened, and revises it. On the right, Nebius Token Factory runs several cheaper models’ attempts in parallel. Every controller has to walk from three starting poses.”

### 1:05–1:55 · Narrate what is happening

*Point to one parent and child once the tree branches. Open one inspector, mention a real observation, then return to the race.*

“Each dot is runnable JavaScript. Open one and you can see which foot got stuck and when it stopped making progress. Its children get those measurements and the actual code. One changes the timing. Another changes which foot pushes.

“We keep the best two and a wildcard that walks differently. Why measure all this? An early controller earned 1.35 metres by somersaulting. We asked for distance and got exactly that. Now a start scores zero if the body tips past 90 degrees.”

*The local replay lasts about five seconds. Use it here if the live generation is still running. It shows the saved controller under the current scoring rule.*

### 1:55–2:18 · Show the outcome

*If the live race has finished, read its actual winner, distance and spend. If it is still running, name the current leaders and transition to the completed trials.*

“One live race can go either way. We raced the same four-legged Strider 20 times, with the same models and a 25-cent cap per team. The swarm went farther in 19 races. On average it gained 85 centimetres. See that bar below zero? That’s the one Opus won.”

### 2:18–2:35 · What did the quarter buy?

“The swarm tested 57 controllers for about four cents. Opus tested five or six for about 18 cents. Opus finished in 12 seconds on average. The swarm took 51. How long can you wait for a better answer?”

### 2:35–2:53 · Who would use this?

“Today an engineer can give us a body and inspect the code that moves it. Next I want to take their slow function, their tests and their benchmark, and return the fastest version we find that still passes.”

*Leave the last few seconds for a slow click or an audience reaction. Keep the statistics slide for questions.*

## Five things the judge can score

| Criterion | What to put in front of them |
| --- | --- |
| Real problem | Name the engineer and their repeated job in the opening. The currently working use case is simulated controller tuning. The slow-function optimizer is a proposed next application. |
| Does it work? | A judge chooses a body, sees code generated, then sees its measured motion. Keep the strongest or most instructive candidate available to inspect. |
| Technically impressive | Follow one child from its parent’s code and measured failure to its new score. Identify the parallel model calls served by Nebius. |
| Good presentation | Reuse one question across the three screens. Where should the next attempt go? |
| Creative | Ask which lower-scoring gait the judge would keep. Reveal what the wildcard preserves. The somersault gives the scorer a memorable consequence. |

## Backup material for Q&A

- **Another real-world example.** Google DeepMind’s AlphaEvolve discovered a data-centre scheduling rule that Google says recovered about 0.7% of its worldwide compute capacity on average. It is a direct precedent for evolving code against a measurable score. Our experiment asks what several inexpensive models can achieve against one strong model under a stated budget. [Google DeepMind](https://deepmind.google/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms/)
- **The protein example.** If you mean AlphaFold, that was Google DeepMind’s work on predicting protein structures. For a biology analogy to variation and selection, Frances Arnold’s directed evolution of enzymes is a closer fit. Spotify is enough research context for the spoken version. [AlphaFold](https://deepmind.google/science/alphafold/) · [Nobel Prize in Chemistry](https://www.nobelprize.org/prizes/chemistry/2018/arnold/facts/)
- **“Would five independent guesses do just as well?”** That is the comparison these races leave open. The next controlled test would give the same models the same body, call count and spending limits, then compare independent attempts with offspring that inherit code and feedback.
- **The numbers.** In 20 completed paired Strider races, mean best distance was 1.9425 m for the swarm and 1.0910 m for Opus. The paired mean gain was 0.8515 m, with a 95% confidence interval of 0.595–1.108 m and a two-sided paired t-test p-value of 0.00000129. Two interrupted races were voided before their outcomes were read. The result applies to these two strategies on this body. The final six races ran in a background tab, so use the timing figures as observations of this setup. [Paired race workbook](../results/opus-vs-swarm-batch.xlsx)
- **The earlier somersault.** The regression test documents its original 1.35 m score. The animation was regenerated from the saved controller on the flat start. In this replay it crosses the tipping threshold at 2.35 s. [Captured controller](../tests/fixtures/swarm-somersault.js) · [Regression test](../tests/physics.test.ts)
