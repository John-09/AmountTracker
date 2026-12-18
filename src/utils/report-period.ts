import type { DateRange } from '@/types';

import { fromLocalDateString, toLocalDateString } from './dates';

export function getReportPeriod(month: DateRange, annual: boolean, today: string) {
  const start = fromLocalDateString(month.startDate);
  const year = start.getFullYear();
  const monthIndex = annual ? 0 : start.getMonth();
  const span = annual ? 12 : 1;
  const end = toLocalDateString(new Date(year, monthIndex + span, 0));
  const endDate = today < end ? today : end;
  const range: DateRange = {
    ...month,
    startDate: toLocalDateString(new Date(year, monthIndex, 1)),
    endDate,
    label: annual ? String(year) : start.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
  };

  const previousStart = new Date(year, monthIndex - span, 1);
  const priorFullEnd = new Date(year, monthIndex, 0);
  let previousEnd = priorFullEnd;
  if (endDate < end) {
    const elapsed = fromLocalDateString(endDate);
    const target = new Date(elapsed.getFullYear(), elapsed.getMonth() - span, 1);
    const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
    target.setDate(Math.min(elapsed.getDate(), lastDay));
    previousEnd = target;
  }

  return {
    range,
    previous: {
      startDate: toLocalDateString(previousStart),
      endDate: toLocalDateString(previousEnd),
      label: annual ? String(previousStart.getFullYear())
        : previousStart.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }),
    },
    partial: endDate < end,
  };
}
