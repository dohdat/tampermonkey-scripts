export function shouldNotifyForTimerStateChange(previousTimerState, timerState) {
  return !previousTimerState.isDue && timerState.isDue;
}
