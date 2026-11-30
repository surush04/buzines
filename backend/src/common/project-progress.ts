import { DirectiveStatus, Prisma, ProjectStatus } from '@prisma/client';

export interface WeightedTask {
  status: string;
  weight?: number | null;
  deadline?: Date | null;
}

export type DisplayStatus = 'new' | 'planned' | 'work' | 'paused' | 'attention' | 'done' | 'archived' | 'cancelled';

const CLOSED = ['COMPLETED', 'CANCELLED'];
const NEW_FOR_MS = 3 * 24 * 3600_000;

/** The nightly job marks overdue tasks; a deadline missed since then counts as well. */
export function isOverdue(t: WeightedTask, now = new Date()): boolean {
  if (t.status === 'OVERDUE') return true;
  return !CLOSED.includes(t.status) && t.status !== 'COMPLETED_PENDING_VERIFICATION' && !!t.deadline && t.deadline < now;
}

/** The only progress formula: weight of confirmed tasks over the weight of all that are not cancelled. */
export function weightedProgress(tasks: WeightedTask[]): number {
  const counted = tasks.filter((t) => t.status !== 'CANCELLED');
  const weight = (t: WeightedTask) => Math.max(1, t.weight ?? 1);
  const total = counted.reduce((s, t) => s + weight(t), 0);
  const done = counted.filter((t) => t.status === 'COMPLETED').reduce((s, t) => s + weight(t), 0);
  if (!total) return 0;
  // 99.6% must not read as finished.
  return done === total ? 100 : Math.min(99, Math.round((done / total) * 100));
}

/** What the project really looks like, whatever its stored status says. */
export function displayStatus(
  p: { status: string; deadline: Date; createdAt: Date; tasks: WeightedTask[] },
  now = new Date(),
): DisplayStatus {
  if (p.status === 'ARCHIVED') return 'archived';
  if (p.status === 'CANCELLED') return 'cancelled';
  if (p.status === 'COMPLETED') return 'done';
  if (p.status === 'ON_HOLD') return 'paused';
  const troubled = p.deadline < now || p.tasks.some((t) => t.status === 'BLOCKED' || isOverdue(t, now));
  if (troubled) return 'attention';
  const started = p.tasks.some((t) => ['ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'COMPLETED_PENDING_VERIFICATION'].includes(t.status));
  if (p.status === 'ACTIVE' || started) return 'work';
  return +now - +p.createdAt < NEW_FOR_MS ? 'new' : 'planned';
}

/** Stores progress on the project and on the command it came from. */
export async function refreshProject(tx: Prisma.TransactionClient, projectId: string): Promise<void> {
  const project = await tx.project.findUnique({
    where: { id: projectId },
    select: { status: true, tasks: { where: { parentTaskId: null }, select: { status: true, weight: true } } },
  });
  if (!project) return;
  const progress = weightedProgress(project.tasks);
  const running: ProjectStatus[] = [ProjectStatus.PLANNING, ProjectStatus.ACTIVE, ProjectStatus.COMPLETED];
  let status = project.status;
  if (running.includes(status)) {
    if (progress >= 100) status = ProjectStatus.COMPLETED;
    else if (progress > 0 || status === ProjectStatus.COMPLETED) status = ProjectStatus.ACTIVE;
  }
  await tx.project.update({ where: { id: projectId }, data: { progress, status } });

  const tasksTotal = project.tasks.length;
  const tasksDone = project.tasks.filter((t) => t.status === 'COMPLETED').length;
  await tx.adminDirective.updateMany({ where: { projectId }, data: { tasksTotal, tasksDone, progress } });
  if (progress > 0) {
    await tx.adminDirective.updateMany({
      where: { projectId },
      data: { status: progress >= 100 ? DirectiveStatus.COMPLETED : DirectiveStatus.IN_PROGRESS },
    });
  }
}
