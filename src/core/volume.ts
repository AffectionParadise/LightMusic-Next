// Playback controls display whole percentages. Keep repeated key steps on the
// same grid as the range input, including the last step down to silence.
export function stepVolume(volume: number, points: number) {
  return Math.max(0, Math.min(100, Math.round(volume * 100) + points)) / 100
}
