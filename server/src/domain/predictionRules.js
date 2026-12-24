export const buckets = ['0-5', '6-10', '11+'];

export function bucketFor(runs) {
  return buckets[runs <= 5 ? 0 : runs <= 10 ? 1 : 2];
}

export function predictionPoints(prediction, actual) {
  return [10, 3, 0][Math.abs(buckets.indexOf(prediction) - buckets.indexOf(actual))];
}

export function isPredictionLocked(scorecard, innings, over, started) {
  if (scorecard.status === 'complete' || innings < scorecard.currentInnings) return true;
  return innings === scorecard.currentInnings && (started || over <= Math.floor(scorecard.innings[innings - 1].legalBalls / 6));
}
