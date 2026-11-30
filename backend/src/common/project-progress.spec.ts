import { displayStatus, weightedProgress } from './project-progress';

const now = new Date(2026, 10, 29);
const later = new Date(2026, 11, 29);
const task = (status: string, weight = 1, deadline: Date | null = null) => ({ status, weight, deadline });

describe('weightedProgress', () => {
  it('weighs tasks instead of counting them', () => {
    expect(weightedProgress([task('COMPLETED'), task('COMPLETED'), task('COMPLETED'), task('PENDING', 7)])).toBe(30);
    expect(weightedProgress([task('COMPLETED', 9), task('PENDING', 1)])).toBe(90);
  });
  it('counts only confirmed results and ignores cancelled tasks', () => {
    expect(weightedProgress([task('COMPLETED_PENDING_VERIFICATION'), task('CANCELLED', 50)])).toBe(0);
    expect(weightedProgress([])).toBe(0);
  });
  it('is 100 only when everything is done', () => {
    expect(weightedProgress([task('COMPLETED', 999), task('PENDING', 1)])).toBe(99);
    expect(weightedProgress([task('COMPLETED'), task('CANCELLED')])).toBe(100);
  });
});

describe('displayStatus', () => {
  const p = (status: string, tasks: ReturnType<typeof task>[] = [], createdAt = new Date(2026, 10, 28), deadline = later) =>
    displayStatus({ status, tasks, createdAt, deadline }, now);
  it('reflects the actual state', () => {
    expect(p('PLANNING')).toBe('new');
    expect(p('PLANNING', [], new Date(2026, 9, 1))).toBe('planned');
    expect(p('PLANNING', [task('IN_PROGRESS')])).toBe('work');
    expect(p('ACTIVE', [task('ASSIGNED', 1, new Date(2026, 10, 1))])).toBe('attention');
    expect(p('ACTIVE', [task('BLOCKED')])).toBe('attention');
    expect(p('ACTIVE', [], new Date(2026, 9, 1), new Date(2026, 10, 1))).toBe('attention');
    expect(p('ON_HOLD', [task('BLOCKED')])).toBe('paused');
    expect(p('ARCHIVED')).toBe('archived');
    expect(p('COMPLETED')).toBe('done');
  });
});
