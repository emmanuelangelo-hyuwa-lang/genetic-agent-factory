# What the coding agents are asked to do

Each live agent writes one JavaScript function, **control(state)**. On each simulation tick, that function chooses one target hip angle per leg. For example, an output of [0.4, 0, -0.2, 0.3] asks the four hips to aim for those angles in radians. The simulator moves the legs, tests three starting poses, and scores the result. One model call produces the code for all 1,800 ticks across the three starts.

**Claude** revises one controller at a time. **The Nebius swarm** starts with the same task, then asks five children to try different edits to their parents’ code. The app chooses which controllers get descendants. Live requests are assembled by [src/prompts.ts](src/prompts.ts) and sent by [server/providers.mjs](server/providers.mjs). This file documents those requests. Local rehearsal runs without sending prompts.

## Shared system message

````text
You write gait controllers for a deterministic 2D Matter.js walker. Reply with ONLY one fenced ```js block defining function control(state). No prose before or after it, no imports, external calls, infinite loops or async code. You have no host APIs.
Each tick, return an array with one TARGET HIP ANGLE in radians per leg. A built-in servo drives each hip toward its target at up to 7.2 rad/s, so smooth periodic targets produce smooth strides. Targets are clamped to the leg's travel range: its rest angle +/-1.35 rad.
Angles use the same frame as state.jointAngles: leg angle minus body angle. 0 points a leg straight down. Increasing the angle swings a downward foot toward negative x (backward), so a planted foot moving to a larger angle pushes the body right (+x).
State: {t, jointAngles, jointSpeeds, footContacts, bodyAngle, bodyX, bodyY, memory}. t in seconds; speeds in rad/s; y increases downward, ground at y=0, positions in px (100 px/m); memory is a persistent mutable object reset between poses. Called at 60 Hz for 10 seconds per pose. Keep the function short.
````

## First user message for both teams

Exact first request for the four-legged Strider preset. A custom drawing supplies its own geometry.

````text
Creature: {"name":"Strider","width":56,"height":19,"legs":[{"attach":{"x":-24,"y":7},"angle":0.58,"length":38},{"attach":{"x":-9,"y":7},"angle":0.24,"length":42},{"attach":{"x":10,"y":7},"angle":-0.17,"length":42},{"attach":{"x":24,"y":7},"angle":-0.5,"length":39}]}
Move right toward a bell 3 m away. Scored by average final forward distance across 0 and +/-8 degree starting poses. Flipping is banned: if the body ever tips past 90 degrees, that start scores 0 and cannot ring the bell, so rolling or somersaulting never pays.
This body has 4 legs. Return an ordinary array of exactly 4 finite numbers (target angles) each tick. Initialize any memory fields you use on the first tick.
Legs, left (rear, -x) to right (front, +x): leg 0: hip at x=-24, length 38 px, rest 0.58 rad, range -0.77 to 1.93; leg 1: hip at x=-9, length 42 px, rest 0.24 rad, range -1.11 to 1.59; leg 2: hip at x=10, length 42 px, rest -0.17 rad, range -1.52 to 1.18; leg 3: hip at x=24, length 39 px, rest -0.50 rad, range -1.85 to 0.85
The legs are rigid rods with one powered hip each. Walking needs alternating stance (a planted foot sweeping to a larger angle) and recovery (the foot lifting and swinging back) while other legs support the body. Keep every leg cycling on a clock: never wait for footContacts to change before moving a leg, because a planted foot can stay in contact indefinitely and the gait will freeze.
````

## What gets added after a successful simulation

The next request repeats the system message and creature task. It appends the parent’s code, score and telemetry below, then gives one lane-specific instruction. This example uses a local rehearsal controller run through the real simulator. Its measurements illustrate the prompt format.

````text
Parent controller:
function control(state) {
  const { t, jointAngles } = state;
  return jointAngles.map((angle, leg) =>
    0.150 + 0.350 * Math.sin(t * 8.000 + leg * 0.400)
  );
}
Parent score in metres: 2.420
Telemetry in flat, +8°, -8° order. travelBy2s gives metres moved in each successive two-second window per pose. flipSeconds is the first tip past 90°, maxTilt is in radians, contacts are foot contact fractions per leg, atStop is the fraction of time each hip sat pinned at the end of its range (high values mean its targets exceed its range, so it stopped moving). {"distances":[2.441,2.408,2.41],"travelBy2s":[[0.432,0.425,0.559,0.469,0.556],[0.42,0.404,0.558,0.469,0.556],[0.464,0.406,0.535,0.462,0.544]],"flipSeconds":[null,null,null],"maxTilt":0.391,"contacts":[0.412,0.75,0.808,0.514],"atStop":[0,0,0,0]}
Previous status: ok 
````

### Claude’s next instruction

````text
Revise your controller using this feedback.
````

### The five swarm children’s instructions

Each child receives one of the following lines along with its own assigned parent’s feedback.

````text
Make ONE meaningful mutation. Change stride phase between front and rear legs.
Make ONE meaningful mutation. Try contact-triggered push and recovery.
Make ONE meaningful mutation. Use body tilt to adjust the stance.
Make ONE meaningful mutation. Try unequal swing and push durations.
Make ONE meaningful mutation. Explore a different speed or offset for one leg.
````

## What gets added after a controller fails

Here a four-legged controller returned an empty array. The local runtime produced the error below.

````text
The previous attempt failed: Error: Expected 4 target angles; received 0
Failed controller:
function control(state) { return []; }
Write a complete replacement that fixes this error. Keep the first version simple. Return one fenced js block.
````

A swarm repair also gets a gait hint. For the first child that line is

````text
Possible gait: Change stride phase between front and rear legs.
````

When the swarm has no valid parent yet, other children can receive a fresh seed request. For the second child the extra line is

````text
Start a fresh controller. Possible gait: Try contact-triggered push and recovery.
````

When Claude’s previous attempt differs from its best working attempt, its request also includes the best score and source. For the local example above that addition is

````text
Your best working controller so far scored 2.42 m. Use it as a reference for your next revision:
function control(state) {
  const { t, jointAngles } = state;
  return jointAngles.map((angle, leg) =>
    0.150 + 0.350 * Math.sin(t * 8.000 + leg * 0.400)
  );
}
````

## Who makes the decisions

The submitted function controls the hips. The simulation measures distance, tipping, foot contact and time spent against hip limits. The evolution loop selects survivors using those measurements and assembles the next batch of requests. [Simulator](src/sim/world.ts) · [Evolution loop](src/evolution.ts)
