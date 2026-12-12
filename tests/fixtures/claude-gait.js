function control(state) {
  const { t, jointAngles, footContacts, bodyAngle, memory } = state;

  if (!memory.init) {
    memory.init = true;
  }

  // Rest angles: leg0=0.58, leg1=0.24, leg2=-0.17, leg3=-0.50
  // Ranges: leg0: -0.77 to 1.93, leg1: -1.11 to 1.59, leg2: -1.52 to 1.18, leg3: -1.85 to 0.85
  // For rightward motion: during stance, sweep from low angle to high angle
  // This means foot is behind body and pushes it forward (right)

  const restAngles = [0.58, 0.24, -0.17, -0.50];
  
  // Use a tripod-like alternating gait
  // Group A: legs 0, 3 (rear-left, front-right) - offset 0
  // Group B: legs 1, 2 (mid-left, mid-right) - offset 0.5
  // This distributes weight better
  
  const period = 0.8;
  const phase = (t % period) / period;

  // Amplitude of swing around rest
  const amp = 0.65;
  
  // Phase offsets: alternate diagonal pairs
  // legs 0,2 together vs legs 1,3 together didn't work well
  // Try legs 0,3 vs legs 1,2
  const phaseOffsets = [0, 0.5, 0.5, 0];

  // Stance fraction: longer stance for more push
  const stanceFrac = 0.65;

  // Body angle correction to prevent tilting
  const bodyCorrection = -bodyAngle * 0.3;

  const targets = [];

  for (let i = 0; i < 4; i++) {
    const rest = restAngles[i];
    const offset = phaseOffsets[i];
    const legPhase = (phase + offset) % 1.0;

    let target;
    if (legPhase < stanceFrac) {
      // Stance: sweep from rest-amp to rest+amp (pushing body right)
      const p = legPhase / stanceFrac;
      target = rest - amp + 2 * amp * p;
    } else {
      // Recovery: quick return from rest+amp to rest-amp
      const p = (legPhase - stanceFrac) / (1 - stanceFrac);
      // Use cosine for smoother recovery
      target = rest + amp - 2 * amp * p;
    }

    // Apply body angle correction to maintain stability
    target += bodyCorrection;

    targets.push(target);
  }

  return targets;
}
