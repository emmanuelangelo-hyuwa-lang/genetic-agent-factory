function control(state) {
  const { t, jointAngles, footContacts, memory } = state;
  
  if (!memory.phase) {
    memory.phase = 0;
    memory.lastPhaseTime = t;
    memory.footPhase = [0, 0, 0, 0];
    memory.legOffset = [0, 0.25, 0.5, 0.75]; // staggered offsets
  }

  const cycleTime = 1.0;
  const elapsed = (t - memory.lastPhaseTime) % cycleTime;
  const phase = elapsed / cycleTime;

  const newFootPhase = [...memory.footPhase];
  for (let i = 0; i < 4; i++) {
    const targetPhase = (phase - memory.legOffset[i] + 1) % 1;
    newFootPhase[i] = targetPhase < 0.5 ? 0 : 1;
  }

  const targets = [];
  for (let i = 0; i < 4; i++) {
    const isStance = newFootPhase[i] === 0;
    const isContact = footContacts[i];
    const restAngle = [0.58, 0.24, -0.17, -0.5][i];
    const rangeMin = restAngle - 1.35;
    const rangeMax = restAngle + 1.35;

    if (isStance && isContact) {
      // Stance: push forward with slightly increased amplitude and adjusted timing
      const targetAngle = restAngle + 0.9 * Math.sin((phase - 0.1) * Math.PI * 2);
      targets.push(Math.max(rangeMin, Math.min(rangeMax, targetAngle)));
    } else {
      // Recovery: swing back with delayed phase for leg 2 (middle right) to improve balance
      const delay = i === 2 ? 0.1 : 0;
      const targetAngle = restAngle - 0.8 * Math.sin((phase + 0.5 + delay) * Math.PI * 2);
      targets.push(Math.max(rangeMin, Math.min(rangeMax, targetAngle)));
    }
  }

  memory.footPhase = newFootPhase;
  if (phase < 0.05) {
    memory.lastPhaseTime = t;
  }

  return targets;
}
