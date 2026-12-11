export const META_NORMS = {
  basePx: { mu: 16, sigma: 2.0, min: 12, max: 24, span: 12 },
  ratio: { mu: 1.333, sigma: 0.14, min: 1.125, max: 1.618, span: 0.493 },
  trackingEm: { mu: 0.04, sigma: 0.06, min: -0.05, max: 0.3, span: 0.35 },
  actInMs: { mu: 950, sigma: 550, min: 150, max: 4000, span: 3850 },
  staggerMs: { mu: 35, sigma: 45, min: 0, max: 200, span: 200 },
  intensityPct: { mu: 45, sigma: 22, min: 0, max: 100, span: 100 }
};

const zScore = (val, { mu, sigma }) => (val - mu) / sigma;

export function evaluatePresetCandidate(preset, existingPresets = []) {
  const { basePx, ratio, trackingEm } = preset.tokens;
  const { actInMs, staggerMs } = preset.motion;
  const { intensityPct } = preset.effect;

  const hardPass =
    basePx >= META_NORMS.basePx.min && basePx <= META_NORMS.basePx.max &&
    ratio >= META_NORMS.ratio.min && ratio <= META_NORMS.ratio.max &&
    trackingEm >= META_NORMS.trackingEm.min && trackingEm <= META_NORMS.trackingEm.max &&
    actInMs >= META_NORMS.actInMs.min && actInMs <= META_NORMS.actInMs.max &&
    staggerMs >= META_NORMS.staggerMs.min && staggerMs <= META_NORMS.staggerMs.max &&
    intensityPct >= META_NORMS.intensityPct.min && intensityPct <= META_NORMS.intensityPct.max;

  if (!hardPass) {
    return { repoEligible: false, reason: "HARD_BOUNDS_BREACH", bleedScore: null, driftScore: null };
  }

  const zRatio = zScore(ratio, META_NORMS.ratio);
  const zBase = zScore(basePx, META_NORMS.basePx);
  const zTrack = zScore(trackingEm, META_NORMS.trackingEm);
  const zDur = zScore(actInMs, META_NORMS.actInMs);

  const driftScore = Number(Math.sqrt(0.45 * zRatio ** 2 + 0.3 * zBase ** 2 + 0.25 * zTrack ** 2).toFixed(3));
  const bleedScore = Number(
    (0.4 * (intensityPct / 100) + 0.35 * (staggerMs / 200) + 0.25 * Math.min(1, Math.abs(zDur) / 3)).toFixed(3)
  );

  if (driftScore > 2.4) {
    return { repoEligible: false, reason: "PROPORTION_DRIFT_EXCEEDED", bleedScore, driftScore };
  }

  if (bleedScore > 0.82 && intensityPct > 85 && actInMs < 400) {
    return { repoEligible: false, reason: "HIGH_FLICKER_ENTROPY_RISK", bleedScore, driftScore };
  }

  const isTooClose = existingPresets.some((p) => {
    const dRatio = (ratio - p.tokens.ratio) / META_NORMS.ratio.span;
    const dBase = (basePx - p.tokens.basePx) / META_NORMS.basePx.span;
    const dInt = (intensityPct - p.effect.intensityPct) / META_NORMS.intensityPct.span;
    return Math.hypot(dRatio, dBase, dInt) < 0.06;
  });

  if (isTooClose) {
    return { repoEligible: false, reason: "DUPLICATE_PROXIMITY", bleedScore, driftScore };
  }

  const tier = bleedScore >= 0.45 ? "entropic-bleed" : "canonical-core";
  return { repoEligible: true, reason: "QUALIFIED", tier, bleedScore, driftScore };
}
