/** Today at stopHour:00, or tomorrow's if that time has already passed. */
export function nextStopTime(now: Date, stopHour: number): Date {
  const stop = new Date(now.getFullYear(), now.getMonth(), now.getDate(), stopHour, 0, 0, 0)
  if (now.getTime() >= stop.getTime()) stop.setDate(stop.getDate() + 1)
  return stop
}
