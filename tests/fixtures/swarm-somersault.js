function control(state) {
  const { t, jointAngles, footContacts, bodyAngle, memory } = state;
  
  if (!memory.phase) {
    memory.phase = [0, 0, 0, 0];
    memory.footLift = [false, false, false, false];
  }

  const targets = [];
  const cycleTime = 1.5;
  const numLegs = 4;

  for (let i = 0; i < numLegs; i++) {
    const phaseOffset = (i * cycleTime) / numLegs;
    const adjustedOffset = i < 2 ? phaseOffset - cycleTime * 0.1 : phaseOffset + cycleTime * 0.1;
    memory.phase[i] = (t + adjustedOffset) % cycleTime;

    const phase = memory.phase[i];
    const isStance = phase < cycleTime * 0.6;
    const restAngle = [0.58, 0.24, -0.17, -0.5][i];
    const rangeMin = restAngle - 1.35;
    const rangeMax = restAngle + 1.35;

    const tiltEffect = -bodyAngle * 0.5;
    const baseTarget = isStance
      ? restAngle + 1.35 * (phase / (cycleTime * 0.6))
      : restAngle + 1.35 - 2.7 * ((phase - cycleTime * 0.6) / (cycleTime * 0.4));

    // Add contact-triggered push: if foot is planted, push harder in stance
    const contactBoost = footContacts[i] ? 0.3 : 0;
    const targetAngle = baseTarget + tiltEffect + contactBoost;
    targets.push(Math.min(rangeMax, Math.max(rangeMin, targetAngle)));
  }

  return targets;
}
