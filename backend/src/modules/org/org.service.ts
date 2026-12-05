import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { EmployeeStatus, KpiScope, Prisma, ProjectStatus, TaskStatus, UserRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { BillingService } from '../billing/billing.service';
import { AddEmployeeDto, BatchDto, DepartmentDto, ManagerDto, MoveDto, PositionDto, ProfileDto, RemoveDto } from './org.dto';

type Tx = Prisma.TransactionClient;

/** Statuses that keep a person in the working org chart. */
const ACTIVE: EmployeeStatus[] = [EmployeeStatus.ACTIVE, EmployeeStatus.ON_VACATION, EmployeeStatus.SICK_LEAVE];
const OPEN_TASK: TaskStatus[] = [TaskStatus.COMPLETED, TaskStatus.CANCELLED, TaskStatus.REJECTED];
const OPEN_PROJECT: ProjectStatus[] = [ProjectStatus.PLANNING, ProjectStatus.ACTIVE, ProjectStatus.ON_HOLD];
const KEEP_SNAPSHOTS = 100;
const MAX_IMAGE = 600_000;

export interface Snapshot {
  departments: { id: string; name: string; parentId: string | null; managerId: string | null; archivedAt: string | null }[];
  positions: { id: string; title: string; departmentId: string | null; reportsToId: string | null; employeeId: string | null; isHead: boolean; archivedAt: string | null }[];
  employees: { id: string; name: string; departmentId: string | null; managerId: string | null; role: string; status: EmployeeStatus }[];
}

const fullName = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`.trim();
const day = (s?: string) => (s ? new Date(`${s.slice(0, 10)}T00:00:00Z`) : null);
const clean = (s?: string | null) => (s === undefined ? undefined : s?.trim() || null);

/** Walks up a parent map from `start`; true when it reaches `id` (the change would make a loop). */
export function makesCycle(parents: Map<string, string | null>, id: string, start: string | null): boolean {
  const seen = new Set<string>();
  for (let cur = start; cur; cur = parents.get(cur) ?? null) {
    if (cur === id) return true;
    if (seen.has(cur)) return true;
    seen.add(cur);
  }
  return false;
}

@Injectable()
export class OrgService {
  constructor(
    private prisma: PrismaService,
    private billing: BillingService,
  ) {}

  // ─── Reading ───────────────────────────────────────────────────────────────

  async structure(companyId: string) {
    const [company, departments, positions, employees] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, select: { owner: { select: { id: true, firstName: true, lastName: true, avatarUrl: true } } } }),
      this.prisma.department.findMany({ where: { companyId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.position.findMany({
        where: { companyId },
        orderBy: { createdAt: 'asc' },
        include: { kpis: { select: { id: true, name: true, unit: true, target: true } } },
      }),
      this.prisma.employee.findMany({
        where: { companyId },
        orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }],
        select: {
          id: true, firstName: true, lastName: true, email: true, phone: true, photoUrl: true, role: true, status: true,
          departmentId: true, managerId: true, hiredAt: true, duties: true, authorities: true, userId: true,
          kpis: { select: { id: true, name: true, planValue: true, factValue: true, unit: true }, take: 10 },
        },
      }),
    ]);
    if (!company) throw new NotFoundException('Company not found');
    const active = new Set(employees.filter((e) => ACTIVE.includes(e.status)).map((e) => e.id));
    return {
      owner: company.owner,
      departments: departments.map((d) => ({
        ...d,
        employeeCount: employees.filter((e) => e.departmentId === d.id && active.has(e.id)).length,
      })),
      positions,
      employees: employees.map((e) => ({
        ...e,
        active: active.has(e.id),
        positionId: positions.find((p) => p.employeeId === e.id && !p.archivedAt)?.id ?? null,
        reportsCount: employees.filter((x) => x.managerId === e.id && active.has(x.id)).length,
      })),
    };
  }

  async overview(companyId: string) {
    const [company, employees, departments, directions] = await Promise.all([
      this.prisma.company.findUnique({ where: { id: companyId }, include: { businessProfile: true, settings: true } }),
      this.prisma.employee.count({ where: { companyId, status: { in: ACTIVE } } }),
      this.prisma.department.count({ where: { companyId, archivedAt: null, kind: { not: 'DIRECTION' } } }),
      this.prisma.department.count({ where: { companyId, archivedAt: null, kind: 'DIRECTION' } }),
    ]);
    if (!company) throw new NotFoundException('Company not found');
    const listed = (company.businessProfile?.directions ?? '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean).length;
    return {
      company,
      counts: { employees, departments, directions: directions || listed },
      insights: await this.insights(companyId),
    };
  }

  /** Gaps the AI sees in the approved structure. It only suggests; the owner decides. */
  async insights(companyId: string) {
    const s = await this.structure(companyId);
    const people = s.employees.filter((e) => e.active);
    const deps = s.departments.filter((d) => !d.archivedAt);
    const out: { code: string; params: Record<string, string | number>; target?: string }[] = [];
    for (const d of deps) {
      if (!d.managerId || !people.some((e) => e.id === d.managerId)) out.push({ code: 'noHead', params: { name: d.name }, target: d.id });
      if (!people.some((e) => e.departmentId === d.id) && d.kind !== 'DIRECTION') out.push({ code: 'emptyDepartment', params: { name: d.name }, target: d.id });
    }
    for (const e of people) {
      if (e.reportsCount > 8) out.push({ code: 'overloaded', params: { name: fullName(e), count: e.reportsCount }, target: e.id });
    }
    const vacant = s.positions.filter((p) => !p.archivedAt && !p.employeeId);
    if (vacant.length) out.push({ code: 'vacant', params: { count: vacant.length, names: vacant.slice(0, 3).map((p) => p.title).join(', ') } });
    const seen = new Map<string, number>();
    for (const p of s.positions.filter((x) => !x.archivedAt)) {
      const key = `${p.departmentId ?? ''}|${p.title.trim().toLowerCase()}`;
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    for (const [key, n] of seen) {
      if (n > 1) out.push({ code: 'duplicate', params: { name: s.positions.find((p) => `${p.departmentId ?? ''}|${p.title.trim().toLowerCase()}` === key)!.title, count: n } });
    }
    const noDuties = people.filter((e) => !e.duties && !s.positions.some((p) => p.employeeId === e.id && p.responsibilities));
    if (noDuties.length) out.push({ code: 'noDuties', params: { count: noDuties.length } });
    return out.slice(0, 12);
  }

  async departmentDetail(companyId: string, id: string) {
    const d = await this.prisma.department.findFirst({
      where: { id, companyId },
      include: {
        manager: { select: { id: true, firstName: true, lastName: true } },
        parent: { select: { id: true, name: true } },
        children: { where: { archivedAt: null }, select: { id: true, name: true } },
        employees: { where: { status: { in: ACTIVE } }, select: { id: true, firstName: true, lastName: true, role: true, photoUrl: true } },
        positions: { where: { archivedAt: null }, select: { id: true, title: true, employeeId: true } },
        kpis: { select: { id: true, name: true, unit: true, target: true } },
        regulations: { where: { status: 'ACTIVE' }, select: { id: true, title: true } },
        projects: { where: { status: { in: OPEN_PROJECT } }, select: { id: true, name: true, progress: true, deadline: true, status: true } },
      },
    });
    if (!d) throw new NotFoundException('Department not found');
    const tasks = await this.prisma.task.findMany({
      where: { project: { companyId, departmentId: id }, status: { notIn: OPEN_TASK } },
      orderBy: { deadline: 'asc' },
      take: 20,
      select: { id: true, title: true, status: true, deadline: true },
    });
    const reports = await this.prisma.report.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, title: true, period: true, createdAt: true },
    });
    return { ...d, tasks, reports, blockers: await this.departmentBlockers(this.prisma, companyId, id) };
  }

  async history(companyId: string) {
    const [events, snapshots] = await Promise.all([
      this.prisma.auditEvent.findMany({
        where: { companyId, OR: [{ action: { startsWith: 'ORG_' } }, { action: { startsWith: 'REGULATION_' } }, { action: { startsWith: 'KNOWLEDGE_' } }] },
        orderBy: { createdAt: 'desc' },
        take: 200,
        include: { actor: { select: { firstName: true, lastName: true } } },
      }),
      this.prisma.orgSnapshot.findMany({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: { id: true, summary: true, createdAt: true, actorUserId: true },
      }),
    ]);
    return {
      events: events.map((e) => ({
        id: e.id,
        action: e.action,
        targetType: e.targetType,
        targetId: e.targetId,
        createdAt: e.createdAt,
        actor: e.actor ? fullName(e.actor) : null,
        ...((e.metadata as Record<string, unknown>) ?? {}),
      })),
      snapshots,
    };
  }

  // ─── Company profile ───────────────────────────────────────────────────────

  async updateProfile(companyId: string, userId: string, dto: ProfileDto) {
    const { products, audience, problem, advantage, directions, foundedAt, ...rest } = dto;
    const before = await this.prisma.company.findUnique({ where: { id: companyId }, include: { businessProfile: true } });
    if (!before) throw new NotFoundException('Company not found');
    const data: Prisma.CompanyUpdateInput = {};
    for (const [k, v] of Object.entries(rest)) if (v !== undefined) (data as Record<string, unknown>)[k] = k === 'name' ? v.trim() : clean(v);
    if (data.currency === null) delete data.currency;
    if (data.timezone === null) delete data.timezone;
    if (foundedAt !== undefined) data.foundedAt = foundedAt ? day(foundedAt) : null;
    const profile = { products, audience, problem, advantage, directions };
    const profileData = Object.fromEntries(Object.entries(profile).filter(([, v]) => v !== undefined).map(([k, v]) => [k, clean(v)]));

    await this.prisma.$transaction(async (tx) => {
      await tx.company.update({ where: { id: companyId }, data });
      if (Object.keys(profileData).length) {
        await tx.businessProfile.upsert({ where: { companyId }, create: { companyId, ...profileData }, update: profileData });
      }
      const changed = [...Object.keys(data), ...Object.keys(profileData)];
      await this.audit(tx, companyId, userId, 'ORG_PROFILE_UPDATE', 'Company', companyId, {
        summary: 'profile',
        fields: changed,
        before: Object.fromEntries(changed.map((k) => [k, (before as Record<string, unknown>)[k] ?? (before.businessProfile as Record<string, unknown> | null)?.[k] ?? null])),
      });
    });
    return this.overview(companyId);
  }

  async setLogo(companyId: string, userId: string, file: { mimetype: string; size: number; buffer: Buffer }) {
    const url = this.imageUrl(file);
    await this.prisma.company.update({ where: { id: companyId }, data: { logoUrl: url } });
    await this.audit(this.prisma, companyId, userId, 'ORG_PROFILE_UPDATE', 'Company', companyId, { summary: 'logo', fields: ['logoUrl'] });
    return { logoUrl: url };
  }

  async setPhoto(companyId: string, userId: string, employeeId: string, file: { mimetype: string; size: number; buffer: Buffer }) {
    await this.employee(this.prisma, companyId, employeeId);
    const url = this.imageUrl(file);
    await this.prisma.employee.update({ where: { id: employeeId }, data: { photoUrl: url } });
    await this.audit(this.prisma, companyId, userId, 'ORG_EMPLOYEE_UPDATE', 'Employee', employeeId, { summary: 'photo' });
    return { photoUrl: url };
  }

  private imageUrl(file: { mimetype: string; size: number; buffer: Buffer }) {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) throw new BadRequestException('IMAGE_TYPE');
    if (file.size > MAX_IMAGE) throw new BadRequestException('IMAGE_SIZE');
    return `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
  }

  // ─── Departments ───────────────────────────────────────────────────────────

  async createDepartment(companyId: string, userId: string, dto: DepartmentDto) {
    if (!dto.name?.trim()) throw new BadRequestException('NAME_REQUIRED');
    return this.change(companyId, userId, `+ ${dto.name.trim()}`, async (tx) => {
      if (dto.parentId) await this.liveDepartment(tx, companyId, dto.parentId);
      if (dto.managerId) await this.activeEmployee(tx, companyId, dto.managerId);
      const dep = await tx.department
        .create({
          data: {
            companyId,
            name: dto.name!.trim(),
            description: clean(dto.description),
            kind: dto.kind,
            managerId: dto.managerId ?? null,
            parentId: dto.parentId ?? null,
            functions: clean(dto.functions),
            responsibility: clean(dto.responsibility),
          },
        })
        .catch((err: unknown) => this.duplicateName(err));
      const members = [...new Set([...(dto.employeeIds ?? []), ...(dto.managerId ? [dto.managerId] : [])])];
      for (const id of members) await this.activeEmployee(tx, companyId, id);
      if (members.length) await tx.employee.updateMany({ where: { companyId, id: { in: members } }, data: { departmentId: dep.id } });
      if (dto.kpis?.length) {
        await tx.kpi.createMany({ data: dto.kpis.filter((k) => k.trim()).map((name) => ({ companyId, scope: KpiScope.DEPARTMENT, departmentId: dep.id, name: name.trim() })) });
      }
      if (dto.managerId) await this.syncAccess(tx, dto.managerId);
      await this.audit(tx, companyId, userId, 'ORG_DEPARTMENT_CREATE', 'Department', dep.id, { summary: dep.name, after: { name: dep.name, kind: dep.kind } });
      return dep;
    });
  }

  async updateDepartment(companyId: string, userId: string, id: string, dto: DepartmentDto) {
    return this.change(companyId, userId, `~ ${dto.name ?? ''}`.trim(), async (tx) => {
      const before = await this.liveDepartment(tx, companyId, id);
      if (dto.parentId) {
        await this.liveDepartment(tx, companyId, dto.parentId);
        const all = await tx.department.findMany({ where: { companyId }, select: { id: true, parentId: true } });
        if (makesCycle(new Map(all.map((d) => [d.id, d.parentId])), id, dto.parentId)) throw new BadRequestException('CYCLE');
      }
      if (dto.managerId) await this.activeEmployee(tx, companyId, dto.managerId);
      const data: Prisma.DepartmentUncheckedUpdateInput = {};
      if (dto.name !== undefined) data.name = dto.name.trim();
      if (dto.description !== undefined) data.description = clean(dto.description);
      if (dto.kind !== undefined) data.kind = dto.kind;
      if (dto.managerId !== undefined) data.managerId = dto.managerId;
      if (dto.parentId !== undefined) data.parentId = dto.parentId;
      if (dto.functions !== undefined) data.functions = clean(dto.functions);
      if (dto.responsibility !== undefined) data.responsibility = clean(dto.responsibility);
      const dep = await tx.department.update({ where: { id }, data }).catch((err: unknown) => this.duplicateName(err));
      if (dto.employeeIds) {
        for (const e of dto.employeeIds) await this.activeEmployee(tx, companyId, e);
        await tx.employee.updateMany({ where: { companyId, id: { in: dto.employeeIds } }, data: { departmentId: id } });
      }
      if (dto.managerId) await tx.employee.update({ where: { id: dto.managerId }, data: { departmentId: id } });
      for (const e of [before.managerId, dto.managerId]) if (e) await this.syncAccess(tx, e);
      await this.audit(tx, companyId, userId, 'ORG_DEPARTMENT_UPDATE', 'Department', id, {
        summary: dep.name,
        before: await this.describeDepartment(tx, before),
        after: await this.describeDepartment(tx, dep),
      });
      return dep;
    });
  }

  async archiveDepartment(companyId: string, userId: string, id: string, reason?: string) {
    return this.change(companyId, userId, `− department`, async (tx) => {
      const dep = await this.liveDepartment(tx, companyId, id);
      const blockers = await this.departmentBlockers(tx, companyId, id);
      if (blockers.employees || blockers.positions || blockers.projects || blockers.tasks || blockers.children) {
        throw new ConflictException({ message: 'DEPARTMENT_IN_USE', blockers });
      }
      await tx.department.update({ where: { id }, data: { archivedAt: new Date() } });
      if (dep.managerId) await this.syncAccess(tx, dep.managerId);
      await this.audit(tx, companyId, userId, 'ORG_DEPARTMENT_ARCHIVE', 'Department', id, { summary: dep.name, reason: clean(reason), info: { kpis: blockers.kpis, regulations: blockers.regulations } });
      return { ok: true };
    });
  }

  async restoreDepartment(companyId: string, userId: string, id: string) {
    return this.change(companyId, userId, `↺ department`, async (tx) => {
      const dep = await tx.department.findFirst({ where: { id, companyId } });
      if (!dep) throw new NotFoundException('Department not found');
      await tx.department.update({ where: { id }, data: { archivedAt: null, parentId: dep.parentId && (await tx.department.count({ where: { id: dep.parentId, archivedAt: null } })) ? dep.parentId : null } });
      await this.audit(tx, companyId, userId, 'ORG_DEPARTMENT_RESTORE', 'Department', id, { summary: dep.name });
      return { ok: true };
    });
  }

  private async departmentBlockers(db: Tx | PrismaService, companyId: string, id: string) {
    const [employees, positions, projects, tasks, children, kpis, regulations] = await Promise.all([
      db.employee.count({ where: { companyId, departmentId: id, status: { in: ACTIVE } } }),
      db.position.count({ where: { companyId, departmentId: id, archivedAt: null } }),
      db.project.count({ where: { companyId, departmentId: id, status: { in: OPEN_PROJECT } } }),
      db.task.count({ where: { project: { companyId, departmentId: id }, status: { notIn: OPEN_TASK } } }),
      db.department.count({ where: { companyId, parentId: id, archivedAt: null } }),
      db.kpi.count({ where: { companyId, departmentId: id } }),
      db.regulation.count({ where: { companyId, departmentId: id, status: 'ACTIVE' } }),
    ]);
    return { employees, positions, projects, tasks, children, kpis, regulations };
  }

  // ─── Positions (roles) ─────────────────────────────────────────────────────

  async createPosition(companyId: string, userId: string, dto: PositionDto) {
    if (!dto.title?.trim()) throw new BadRequestException('TITLE_REQUIRED');
    return this.change(companyId, userId, `+ ${dto.title.trim()}`, async (tx) => {
      if (dto.departmentId) await this.liveDepartment(tx, companyId, dto.departmentId);
      if (dto.reportsToId) await this.livePosition(tx, companyId, dto.reportsToId);
      const pos = await tx.position.create({
        data: {
          companyId,
          title: dto.title!.trim(),
          departmentId: dto.departmentId ?? null,
          reportsToId: dto.reportsToId ?? null,
          responsibilities: clean(dto.responsibilities),
          authorities: clean(dto.authorities),
          requirements: clean(dto.requirements),
          responsibility: clean(dto.responsibility),
          isHead: dto.isHead ?? false,
        },
      });
      if (dto.kpis?.length) {
        await tx.kpi.createMany({ data: dto.kpis.filter((k) => k.trim()).map((name) => ({ companyId, scope: KpiScope.POSITION, positionId: pos.id, departmentId: pos.departmentId, name: name.trim() })) });
      }
      await this.audit(tx, companyId, userId, 'ORG_POSITION_CREATE', 'Position', pos.id, { summary: pos.title });
      if (dto.employeeId) await this.assign(tx, companyId, userId, pos.id, dto.employeeId);
      return pos;
    });
  }

  async updatePosition(companyId: string, userId: string, id: string, dto: PositionDto) {
    return this.change(companyId, userId, `~ ${dto.title ?? 'position'}`, async (tx) => {
      const before = await this.livePosition(tx, companyId, id);
      if (dto.departmentId) await this.liveDepartment(tx, companyId, dto.departmentId);
      if (dto.reportsToId) {
        await this.livePosition(tx, companyId, dto.reportsToId);
        const all = await tx.position.findMany({ where: { companyId }, select: { id: true, reportsToId: true } });
        if (makesCycle(new Map(all.map((p) => [p.id, p.reportsToId])), id, dto.reportsToId)) throw new BadRequestException('CYCLE');
      }
      const data: Prisma.PositionUncheckedUpdateInput = {};
      for (const k of ['responsibilities', 'authorities', 'requirements', 'responsibility'] as const) if (dto[k] !== undefined) data[k] = clean(dto[k]);
      if (dto.title !== undefined) data.title = dto.title.trim();
      if (dto.departmentId !== undefined) data.departmentId = dto.departmentId;
      if (dto.reportsToId !== undefined) data.reportsToId = dto.reportsToId;
      if (dto.isHead !== undefined) data.isHead = dto.isHead;
      const pos = await tx.position.update({ where: { id }, data });
      if (dto.kpis) {
        await tx.kpi.deleteMany({ where: { companyId, positionId: id } });
        await tx.kpi.createMany({ data: dto.kpis.filter((k) => k.trim()).map((name) => ({ companyId, scope: KpiScope.POSITION, positionId: id, departmentId: pos.departmentId, name: name.trim() })) });
      }
      if (pos.employeeId && (dto.title !== undefined || dto.departmentId !== undefined)) {
        await tx.employee.update({ where: { id: pos.employeeId }, data: { role: pos.title, ...(dto.departmentId ? { departmentId: dto.departmentId } : {}) } });
      }
      await this.audit(tx, companyId, userId, 'ORG_POSITION_UPDATE', 'Position', id, {
        summary: pos.title,
        before: { title: before.title, departmentId: before.departmentId, reportsToId: before.reportsToId },
        after: { title: pos.title, departmentId: pos.departmentId, reportsToId: pos.reportsToId },
      });
      if (dto.employeeId !== undefined && dto.employeeId !== before.employeeId) {
        if (dto.employeeId) await this.assign(tx, companyId, userId, id, dto.employeeId);
        else await this.vacate(tx, companyId, userId, id);
      } else if (pos.employeeId) {
        await this.syncAccess(tx, pos.employeeId);
      }
      return pos;
    });
  }

  async archivePosition(companyId: string, userId: string, id: string, reason?: string) {
    return this.change(companyId, userId, `− position`, async (tx) => {
      const pos = await this.livePosition(tx, companyId, id);
      if (pos.employeeId) {
        const holder = await tx.employee.findUnique({ where: { id: pos.employeeId }, select: { id: true, firstName: true, lastName: true, status: true } });
        if (holder && ACTIVE.includes(holder.status)) throw new ConflictException({ message: 'POSITION_OCCUPIED', holder: fullName(holder) });
      }
      const [reports, regulations] = await Promise.all([
        tx.position.count({ where: { companyId, reportsToId: id, archivedAt: null } }),
        tx.regulation.count({ where: { companyId, positionId: id, status: 'ACTIVE' } }),
      ]);
      await tx.position.updateMany({ where: { companyId, reportsToId: id }, data: { reportsToId: pos.reportsToId } });
      await tx.position.update({ where: { id }, data: { archivedAt: new Date(), employeeId: null } });
      await this.audit(tx, companyId, userId, 'ORG_POSITION_ARCHIVE', 'Position', id, { summary: pos.title, reason: clean(reason), info: { reports, regulations } });
      return { ok: true };
    });
  }

  async assignPosition(companyId: string, userId: string, positionId: string, employeeId: string) {
    return this.change(companyId, userId, `→ role`, async (tx) => {
      await this.assign(tx, companyId, userId, positionId, employeeId);
      return { ok: true };
    });
  }

  /** Puts a person on a position: title, department, manager and access follow it. */
  private async assign(tx: Tx, companyId: string, userId: string, positionId: string, employeeId: string, reportsTo?: string | null) {
    const pos = await this.livePosition(tx, companyId, positionId);
    const person = await this.activeEmployee(tx, companyId, employeeId);
    if (pos.employeeId && pos.employeeId !== employeeId) {
      const holder = await tx.employee.findUnique({ where: { id: pos.employeeId }, select: { status: true } });
      if (holder && ACTIVE.includes(holder.status)) throw new ConflictException('POSITION_OCCUPIED');
    }
    await tx.position.updateMany({ where: { companyId, employeeId, archivedAt: null, id: { not: positionId } }, data: { employeeId: null } });
    await tx.position.update({ where: { id: positionId }, data: { employeeId } });

    let managerId = person.managerId;
    if (reportsTo !== undefined) managerId = reportsTo;
    else if (pos.reportsToId) {
      const boss = await tx.position.findUnique({ where: { id: pos.reportsToId }, select: { employeeId: true } });
      if (boss?.employeeId && boss.employeeId !== employeeId) managerId = boss.employeeId;
    }
    if (managerId) await this.assertNoManagerCycle(tx, companyId, employeeId, managerId);
    const oldManager = person.managerId;
    await tx.employee.update({
      where: { id: employeeId },
      data: { role: pos.title, departmentId: pos.departmentId ?? person.departmentId, managerId },
    });
    if (pos.isHead && pos.departmentId) await tx.department.update({ where: { id: pos.departmentId }, data: { managerId: employeeId } });
    for (const e of [employeeId, oldManager, managerId]) if (e) await this.syncAccess(tx, e);
    await this.audit(tx, companyId, userId, 'ORG_ROLE_ASSIGN', 'Employee', employeeId, {
      summary: `${fullName(person)} → ${pos.title}`,
      before: { role: person.role },
      after: { role: pos.title },
    });
  }

  private async vacate(tx: Tx, companyId: string, userId: string, positionId: string) {
    const pos = await this.livePosition(tx, companyId, positionId);
    if (!pos.employeeId) return;
    await tx.position.update({ where: { id: positionId }, data: { employeeId: null } });
    if (pos.isHead && pos.departmentId) await tx.department.updateMany({ where: { id: pos.departmentId, managerId: pos.employeeId }, data: { managerId: null } });
    await this.syncAccess(tx, pos.employeeId);
    await this.audit(tx, companyId, userId, 'ORG_ROLE_VACATE', 'Position', positionId, { summary: pos.title });
  }

  // ─── People ────────────────────────────────────────────────────────────────

  async addEmployee(companyId: string, userId: string, dto: AddEmployeeDto) {
    let login: { email: string; password: string } | null = null;
    const result = await this.change(companyId, userId, `+ employee`, async (tx) => {
      let person = dto.existingId ? await this.employee(tx, companyId, dto.existingId) : null;
      const email = dto.email?.toLowerCase().trim();
      if (!person && email) person = await tx.employee.findFirst({ where: { companyId, email } });
      const linked = !!person;

      if (!person) {
        if (!dto.firstName?.trim() || !email) throw new BadRequestException('NAME_AND_EMAIL_REQUIRED');
        await this.billing.assertEmployeeLimit(companyId);
        let accountId: string | null = null;
        if (!(await tx.user.findFirst({ where: { OR: [{ email }, ...(dto.phone ? [{ phone: dto.phone }] : [])] } }))) {
          const password = randomBytes(6).toString('base64url');
          const account = await tx.user.create({
            data: { email, passwordHash: await bcrypt.hash(password, 12), firstName: dto.firstName.trim(), lastName: dto.lastName?.trim() ?? '', role: UserRole.EMPLOYEE },
          });
          accountId = account.id;
          login = { email, password };
        }
        person = await tx.employee.create({
          data: {
            companyId,
            userId: accountId,
            firstName: dto.firstName.trim(),
            lastName: dto.lastName?.trim() ?? '',
            email,
            phone: clean(dto.phone),
            role: dto.title?.trim() || '—',
            status: dto.status ?? EmployeeStatus.ACTIVE,
            hiredAt: dto.hiredAt ? new Date(dto.hiredAt) : null,
            duties: clean(dto.duties),
            authorities: clean(dto.authorities),
            aiProfile: { create: {} },
          },
        });
      } else {
        if (!ACTIVE.includes(person.status) && dto.status === undefined) throw new ConflictException({ message: 'EMPLOYEE_INACTIVE', id: person.id });
        const data: Prisma.EmployeeUncheckedUpdateInput = {};
        if (dto.status) data.status = dto.status;
        if (dto.duties !== undefined) data.duties = clean(dto.duties);
        if (dto.authorities !== undefined) data.authorities = clean(dto.authorities);
        if (dto.title?.trim() && !dto.positionId) data.role = dto.title.trim();
        if (dto.hiredAt) data.hiredAt = new Date(dto.hiredAt);
        if (Object.keys(data).length) person = await tx.employee.update({ where: { id: person.id }, data });
      }

      if (dto.departmentId) await this.liveDepartment(tx, companyId, dto.departmentId);
      if (dto.managerId) await this.activeEmployee(tx, companyId, dto.managerId);
      if (dto.positionId) {
        await this.assign(tx, companyId, userId, dto.positionId, person.id, dto.managerId);
      } else if (dto.managerId !== undefined || dto.departmentId !== undefined) {
        if (dto.managerId) await this.assertNoManagerCycle(tx, companyId, person.id, dto.managerId);
        await tx.employee.update({
          where: { id: person.id },
          data: { ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}), ...(dto.managerId !== undefined ? { managerId: dto.managerId } : {}) },
        });
        if (dto.managerId) await this.syncAccess(tx, dto.managerId);
      }
      if (dto.positionId && dto.departmentId) await tx.employee.update({ where: { id: person.id }, data: { departmentId: dto.departmentId } });
      await this.audit(tx, companyId, userId, linked ? 'ORG_EMPLOYEE_LINK' : 'ORG_EMPLOYEE_ADD', 'Employee', person.id, { summary: fullName(person) });
      return { id: person.id, linked };
    });
    return { ...result, login };
  }

  async moveEmployee(companyId: string, userId: string, id: string, dto: MoveDto, action = `ORG_${dto.kind}`) {
    if (dto.kind === 'DEMOTE' && !dto.reason?.trim()) throw new BadRequestException('REASON_REQUIRED');
    return this.change(companyId, userId, `${dto.kind.toLowerCase()}`, async (tx) => {
      const person = await this.activeEmployee(tx, companyId, id);
      const before = await this.placement(tx, id);
      if (dto.departmentId) await this.liveDepartment(tx, companyId, dto.departmentId);
      if (dto.managerId) await this.activeEmployee(tx, companyId, dto.managerId);

      if (dto.positionId) {
        await this.assign(tx, companyId, userId, dto.positionId, id, dto.managerId);
      } else if (dto.positionId === null) {
        const held = await tx.position.findMany({ where: { companyId, employeeId: id, archivedAt: null }, select: { id: true } });
        for (const p of held) await this.vacate(tx, companyId, userId, p.id);
      }
      const data: Prisma.EmployeeUncheckedUpdateInput = {};
      if (dto.departmentId !== undefined) data.departmentId = dto.departmentId;
      if (dto.managerId !== undefined) {
        if (dto.managerId) await this.assertNoManagerCycle(tx, companyId, id, dto.managerId);
        data.managerId = dto.managerId;
      }
      if (dto.title?.trim() && !dto.positionId) data.role = dto.title.trim();
      if (dto.duties !== undefined) data.duties = clean(dto.duties);
      if (dto.authorities !== undefined) data.authorities = clean(dto.authorities);
      if (Object.keys(data).length) await tx.employee.update({ where: { id }, data });

      const now = await tx.employee.findUniqueOrThrow({ where: { id } });
      if (before.departmentId && now.departmentId !== before.departmentId) {
        await tx.department.updateMany({ where: { id: before.departmentId, managerId: id }, data: { managerId: null } });
      }
      for (const e of [id, before.managerId, now.managerId]) if (e) await this.syncAccess(tx, e);
      const after = await this.placement(tx, id);
      await this.audit(tx, companyId, userId, action, 'Employee', id, {
        summary: fullName(person),
        before: before.text,
        after: after.text,
        reason: clean(dto.reason),
        effectiveAt: dto.effectiveAt ?? null,
      });
      return { ok: true };
    });
  }

  async changeManager(companyId: string, userId: string, id: string, dto: ManagerDto) {
    return this.moveEmployee(companyId, userId, id, { kind: 'MOVE', managerId: dto.managerId ?? null, reason: dto.reason }, 'ORG_MANAGER_CHANGE');
  }

  async removeEmployee(companyId: string, userId: string, id: string, dto: RemoveDto) {
    return this.change(companyId, userId, `− employee`, async (tx) => {
      const person = await this.employee(tx, companyId, id);
      const company = await tx.company.findUniqueOrThrow({ where: { id: companyId }, select: { ownerId: true } });
      if (person.userId && person.userId === company.ownerId) throw new BadRequestException('OWNER_CANNOT_BE_REMOVED');
      const before = await this.placement(tx, id);
      const openTasks = await tx.taskAssignment.findMany({
        where: { employeeId: id, status: { notIn: OPEN_TASK }, task: { status: { notIn: OPEN_TASK } } },
        select: { id: true, taskId: true },
      });
      const successor = dto.successorId ? await this.activeEmployee(tx, companyId, dto.successorId) : null;
      if (successor?.id === id) throw new BadRequestException('SUCCESSOR_SAME');
      if (dto.mode === 'TERMINATE' && openTasks.length && !successor) {
        throw new ConflictException({ message: 'TASKS_NEED_OWNER', count: openTasks.length });
      }

      if (successor) {
        for (const a of openTasks) {
          await tx.taskAssignment.update({ where: { id: a.id }, data: { status: TaskStatus.CANCELLED } });
          await tx.taskAssignment.upsert({
            where: { taskId_employeeId: { taskId: a.taskId, employeeId: successor.id } },
            create: { taskId: a.taskId, employeeId: successor.id, assignedBy: 'ORG' },
            update: { status: TaskStatus.ASSIGNED },
          });
        }
        await tx.project.updateMany({ where: { companyId, ownerId: id, status: { in: OPEN_PROJECT } }, data: { ownerId: successor.id } });
      }

      if (dto.mode === 'TERMINATE') {
        const held = await tx.position.findMany({ where: { companyId, employeeId: id, archivedAt: null }, select: { id: true } });
        for (const p of held) await tx.position.update({ where: { id: p.id }, data: { employeeId: null } });
        await tx.department.updateMany({ where: { companyId, managerId: id }, data: { managerId: successor?.id ?? null } });
        await tx.employee.updateMany({ where: { companyId, managerId: id }, data: { managerId: successor?.id ?? person.managerId } });
        await tx.employee.update({ where: { id }, data: { status: EmployeeStatus.TERMINATED, managerId: null } });
        if (person.userId) await tx.refreshToken.deleteMany({ where: { userId: person.userId } });
      } else {
        await tx.employee.update({ where: { id }, data: { status: EmployeeStatus.INACTIVE } });
      }
      for (const e of [person.managerId, successor?.id]) if (e) await this.syncAccess(tx, e);
      if (person.userId && dto.mode === 'TERMINATE') await this.syncAccess(tx, id);
      await this.audit(tx, companyId, userId, dto.mode === 'TERMINATE' ? 'ORG_TERMINATE' : 'ORG_DEACTIVATE', 'Employee', id, {
        summary: fullName(person),
        before: before.text,
        reason: clean(dto.reason),
        tasksMoved: successor ? openTasks.length : 0,
        successor: successor ? fullName(successor) : null,
      });
      return { ok: true, tasksMoved: successor ? openTasks.length : 0 };
    });
  }

  async reactivate(companyId: string, userId: string, id: string) {
    return this.change(companyId, userId, `↺ employee`, async (tx) => {
      const person = await this.employee(tx, companyId, id);
      await tx.employee.update({ where: { id }, data: { status: EmployeeStatus.ACTIVE } });
      await this.audit(tx, companyId, userId, 'ORG_REACTIVATE', 'Employee', id, { summary: fullName(person), before: person.status });
      return { ok: true };
    });
  }

  /** Saves the edit mode of the org chart: all moves are checked together, then applied at once. */
  async batch(companyId: string, userId: string, dto: BatchDto) {
    const empMoves = dto.employees ?? [];
    const depMoves = dto.departments ?? [];
    const posMoves = dto.positions ?? [];
    if (!empMoves.length && !depMoves.length && !posMoves.length) return { ok: true, changed: 0 };

    return this.change(companyId, userId, `edit (${empMoves.length + depMoves.length + posMoves.length})`, async (tx) => {
      const [people, deps, positions] = await Promise.all([
        tx.employee.findMany({ where: { companyId }, select: { id: true, firstName: true, lastName: true, managerId: true, departmentId: true, status: true } }),
        tx.department.findMany({ where: { companyId }, select: { id: true, name: true, parentId: true, managerId: true, archivedAt: true } }),
        tx.position.findMany({ where: { companyId }, select: { id: true, title: true, reportsToId: true, departmentId: true, archivedAt: true } }),
      ]);
      const activePeople = new Set(people.filter((p) => ACTIVE.includes(p.status)).map((p) => p.id));
      const liveDeps = new Set(deps.filter((d) => !d.archivedAt).map((d) => d.id));
      const livePos = new Set(positions.filter((p) => !p.archivedAt).map((p) => p.id));
      const errors: { code: string; id: string }[] = [];

      const managers = new Map(people.map((p) => [p.id, p.managerId]));
      for (const m of empMoves) {
        if (!activePeople.has(m.id)) errors.push({ code: 'UNKNOWN_EMPLOYEE', id: m.id });
        if (m.managerId !== undefined) {
          if (m.managerId && !activePeople.has(m.managerId)) errors.push({ code: 'UNKNOWN_MANAGER', id: m.id });
          if (m.managerId === m.id) errors.push({ code: 'SELF_MANAGER', id: m.id });
          managers.set(m.id, m.managerId);
        }
        if (m.departmentId && !liveDeps.has(m.departmentId)) errors.push({ code: 'UNKNOWN_DEPARTMENT', id: m.id });
      }
      for (const m of empMoves) if (m.managerId && makesCycle(managers, m.id, m.managerId)) errors.push({ code: 'CYCLE', id: m.id });

      const parents = new Map(deps.map((d) => [d.id, d.parentId]));
      for (const m of depMoves) {
        if (!liveDeps.has(m.id)) errors.push({ code: 'UNKNOWN_DEPARTMENT', id: m.id });
        if (m.parentId !== undefined) {
          if (m.parentId && !liveDeps.has(m.parentId)) errors.push({ code: 'UNKNOWN_DEPARTMENT', id: m.id });
          parents.set(m.id, m.parentId);
        }
        if (m.managerId && !activePeople.has(m.managerId)) errors.push({ code: 'UNKNOWN_MANAGER', id: m.id });
      }
      for (const m of depMoves) if (m.parentId && makesCycle(parents, m.id, m.parentId)) errors.push({ code: 'CYCLE', id: m.id });

      const reports = new Map(positions.map((p) => [p.id, p.reportsToId]));
      for (const m of posMoves) {
        if (!livePos.has(m.id)) errors.push({ code: 'UNKNOWN_POSITION', id: m.id });
        if (m.reportsToId !== undefined) {
          if (m.reportsToId && !livePos.has(m.reportsToId)) errors.push({ code: 'UNKNOWN_POSITION', id: m.id });
          reports.set(m.id, m.reportsToId);
        }
        if (m.departmentId && !liveDeps.has(m.departmentId)) errors.push({ code: 'UNKNOWN_DEPARTMENT', id: m.id });
      }
      for (const m of posMoves) if (m.reportsToId && makesCycle(reports, m.id, m.reportsToId)) errors.push({ code: 'CYCLE', id: m.id });
      if (errors.length) throw new BadRequestException({ message: 'INVALID_STRUCTURE', errors });

      const name = (id: string | null | undefined) => {
        const p = people.find((x) => x.id === id);
        return p ? fullName(p) : null;
      };
      const depName = (id: string | null | undefined) => deps.find((d) => d.id === id)?.name ?? null;
      const touched = new Set<string>();
      for (const m of empMoves) {
        const old = people.find((p) => p.id === m.id)!;
        const data: Prisma.EmployeeUncheckedUpdateInput = {};
        if (m.managerId !== undefined && m.managerId !== old.managerId) data.managerId = m.managerId;
        if (m.departmentId !== undefined && m.departmentId !== old.departmentId) data.departmentId = m.departmentId;
        if (!Object.keys(data).length) continue;
        await tx.employee.update({ where: { id: m.id }, data });
        [m.id, old.managerId, m.managerId].forEach((e) => e && touched.add(e));
        await this.audit(tx, companyId, userId, data.managerId !== undefined ? 'ORG_MANAGER_CHANGE' : 'ORG_MOVE', 'Employee', m.id, {
          summary: fullName(old),
          before: { manager: name(old.managerId), department: depName(old.departmentId) },
          after: { manager: name(m.managerId !== undefined ? m.managerId : old.managerId), department: depName(m.departmentId !== undefined ? m.departmentId : old.departmentId) },
          reason: clean(dto.reason),
        });
      }
      for (const m of depMoves) {
        const old = deps.find((d) => d.id === m.id)!;
        const data: Prisma.DepartmentUncheckedUpdateInput = {};
        if (m.parentId !== undefined && m.parentId !== old.parentId) data.parentId = m.parentId;
        if (m.managerId !== undefined && m.managerId !== old.managerId) data.managerId = m.managerId;
        if (!Object.keys(data).length) continue;
        await tx.department.update({ where: { id: m.id }, data });
        [old.managerId, m.managerId].forEach((e) => e && touched.add(e));
        await this.audit(tx, companyId, userId, 'ORG_DEPARTMENT_UPDATE', 'Department', m.id, {
          summary: old.name,
          before: { parent: depName(old.parentId), head: name(old.managerId) },
          after: { parent: depName(m.parentId !== undefined ? m.parentId : old.parentId), head: name(m.managerId !== undefined ? m.managerId : old.managerId) },
          reason: clean(dto.reason),
        });
      }
      for (const m of posMoves) {
        const old = positions.find((p) => p.id === m.id)!;
        const data: Prisma.PositionUncheckedUpdateInput = {};
        if (m.reportsToId !== undefined && m.reportsToId !== old.reportsToId) data.reportsToId = m.reportsToId;
        if (m.departmentId !== undefined && m.departmentId !== old.departmentId) data.departmentId = m.departmentId;
        if (!Object.keys(data).length) continue;
        await tx.position.update({ where: { id: m.id }, data });
        await this.audit(tx, companyId, userId, 'ORG_POSITION_UPDATE', 'Position', m.id, {
          summary: old.title,
          before: { reportsTo: positions.find((p) => p.id === old.reportsToId)?.title ?? null, department: depName(old.departmentId) },
          after: { reportsTo: positions.find((p) => p.id === (m.reportsToId !== undefined ? m.reportsToId : old.reportsToId))?.title ?? null, department: depName(m.departmentId !== undefined ? m.departmentId : old.departmentId) },
          reason: clean(dto.reason),
        });
      }
      for (const e of touched) await this.syncAccess(tx, e);
      return { ok: true, changed: empMoves.length + depMoves.length + posMoves.length };
    });
  }

  /** Brings back the reporting lines, departments and positions as they were in a snapshot. */
  async restore(companyId: string, userId: string, snapshotId: string) {
    const snap = await this.prisma.orgSnapshot.findFirst({ where: { id: snapshotId, companyId } });
    if (!snap) throw new NotFoundException('Version not found');
    const data = snap.data as unknown as Snapshot;
    return this.change(companyId, userId, `↺ ${snap.createdAt.toISOString().slice(0, 16).replace('T', ' ')}`, async (tx) => {
      const [deps, positions, people] = await Promise.all([
        tx.department.findMany({ where: { companyId }, select: { id: true } }),
        tx.position.findMany({ where: { companyId }, select: { id: true } }),
        tx.employee.findMany({ where: { companyId }, select: { id: true, status: true } }),
      ]);
      const depIds = new Set(deps.map((d) => d.id));
      const posIds = new Set(positions.map((p) => p.id));
      const status = new Map(people.map((p) => [p.id, p.status]));
      const has = (set: Set<string> | Map<string, unknown>, id: string | null) => (id && set.has(id) ? id : null);
      const skipped: string[] = [];

      for (const d of data.departments) {
        if (!depIds.has(d.id)) { skipped.push(d.name); continue; }
        await tx.department.update({
          where: { id: d.id },
          data: { parentId: has(depIds, d.parentId), managerId: has(status, d.managerId), archivedAt: d.archivedAt ? new Date(d.archivedAt) : null },
        });
      }
      for (const p of data.positions) {
        if (!posIds.has(p.id)) { skipped.push(p.title); continue; }
        await tx.position.update({
          where: { id: p.id },
          data: { title: p.title, departmentId: has(depIds, p.departmentId), reportsToId: has(posIds, p.reportsToId), employeeId: has(status, p.employeeId), isHead: p.isHead, archivedAt: p.archivedAt ? new Date(p.archivedAt) : null },
        });
      }
      for (const e of data.employees) {
        if (!status.has(e.id)) { skipped.push(e.name); continue; }
        // A person who has since left the company is not brought back by a restore.
        const left = status.get(e.id) === EmployeeStatus.TERMINATED;
        await tx.employee.update({
          where: { id: e.id },
          data: { departmentId: has(depIds, e.departmentId), managerId: left ? null : has(status, e.managerId), role: e.role, ...(left ? {} : { status: e.status }) },
        });
      }
      for (const e of people) await this.syncAccess(tx, e.id);
      await this.audit(tx, companyId, userId, 'ORG_RESTORE', 'OrgSnapshot', snapshotId, { summary: snap.summary, skipped });
      return { ok: true, skipped };
    });
  }

  // ─── Helpers ───────────────────────────────────────────────────────────────

  /** Runs a structural change in one transaction after saving the current structure as a version. */
  private async change<T>(companyId: string, userId: string, summary: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.orgSnapshot.create({ data: { companyId, actorUserId: userId, summary, data: (await this.snapshotData(tx, companyId)) as unknown as Prisma.InputJsonValue } });
        const old = await tx.orgSnapshot.findMany({ where: { companyId }, orderBy: { createdAt: 'desc' }, skip: KEEP_SNAPSHOTS, select: { id: true } });
        if (old.length) await tx.orgSnapshot.deleteMany({ where: { id: { in: old.map((s) => s.id) } } });
        return fn(tx);
      },
      { timeout: 30_000 },
    );
  }

  private async snapshotData(tx: Tx, companyId: string): Promise<Snapshot> {
    const [departments, positions, employees] = await Promise.all([
      tx.department.findMany({ where: { companyId }, select: { id: true, name: true, parentId: true, managerId: true, archivedAt: true } }),
      tx.position.findMany({ where: { companyId }, select: { id: true, title: true, departmentId: true, reportsToId: true, employeeId: true, isHead: true, archivedAt: true } }),
      tx.employee.findMany({ where: { companyId }, select: { id: true, firstName: true, lastName: true, departmentId: true, managerId: true, role: true, status: true } }),
    ]);
    return {
      departments: departments.map((d) => ({ ...d, archivedAt: d.archivedAt?.toISOString() ?? null })),
      positions: positions.map((p) => ({ ...p, archivedAt: p.archivedAt?.toISOString() ?? null })),
      employees: employees.map(({ firstName, lastName, ...e }) => ({ ...e, name: fullName({ firstName, lastName }) })),
    };
  }

  /**
   * Access follows the structure: a person who leads others or heads a department gets
   * the MANAGER role, others EMPLOYEE. Owners, admins, HR and team leads keep their role.
   */
  private async syncAccess(tx: Tx, employeeId: string) {
    const e = await tx.employee.findUnique({
      where: { id: employeeId },
      select: { userId: true, status: true, user: { select: { role: true } }, _count: { select: { directReports: true, managedDepartments: true } } },
    });
    if (!e?.userId || !e.user) return;
    const current = e.user.role;
    if (current !== UserRole.EMPLOYEE && current !== UserRole.MANAGER) return;
    const heads = await tx.position.count({ where: { employeeId, isHead: true, archivedAt: null } });
    const reports = await tx.employee.count({ where: { managerId: employeeId, status: { in: ACTIVE } } });
    const deps = await tx.department.count({ where: { managerId: employeeId, archivedAt: null } });
    const leads = ACTIVE.includes(e.status) && (reports > 0 || deps > 0 || heads > 0);
    const next = leads ? UserRole.MANAGER : UserRole.EMPLOYEE;
    if (next !== current) await tx.user.update({ where: { id: e.userId }, data: { role: next } });
  }

  private async assertNoManagerCycle(tx: Tx, companyId: string, id: string, managerId: string) {
    if (managerId === id) throw new BadRequestException('SELF_MANAGER');
    const all = await tx.employee.findMany({ where: { companyId }, select: { id: true, managerId: true } });
    if (makesCycle(new Map(all.map((e) => [e.id, e.managerId])), id, managerId)) throw new BadRequestException('CYCLE');
  }

  private async placement(tx: Tx, id: string) {
    const e = await tx.employee.findUniqueOrThrow({
      where: { id },
      select: {
        role: true, departmentId: true, managerId: true,
        department: { select: { name: true } },
        manager: { select: { firstName: true, lastName: true } },
      },
    });
    return {
      departmentId: e.departmentId,
      managerId: e.managerId,
      text: { role: e.role, department: e.department?.name ?? null, manager: e.manager ? fullName(e.manager) : null },
    };
  }

  private async describeDepartment(tx: Tx, d: { name: string; parentId: string | null; managerId: string | null }) {
    const [parent, head] = await Promise.all([
      d.parentId ? tx.department.findUnique({ where: { id: d.parentId }, select: { name: true } }) : null,
      d.managerId ? tx.employee.findUnique({ where: { id: d.managerId }, select: { firstName: true, lastName: true } }) : null,
    ]);
    return { name: d.name, parent: parent?.name ?? null, head: head ? fullName(head) : null };
  }

  private async employee(db: Tx | PrismaService, companyId: string, id: string) {
    const e = await db.employee.findFirst({ where: { id, companyId } });
    if (!e) throw new NotFoundException('Employee not found');
    return e;
  }

  private async activeEmployee(db: Tx | PrismaService, companyId: string, id: string) {
    const e = await this.employee(db, companyId, id);
    if (!ACTIVE.includes(e.status)) throw new BadRequestException('EMPLOYEE_INACTIVE');
    return e;
  }

  private async liveDepartment(db: Tx | PrismaService, companyId: string, id: string) {
    const d = await db.department.findFirst({ where: { id, companyId } });
    if (!d) throw new NotFoundException('Department not found');
    if (d.archivedAt) throw new BadRequestException('DEPARTMENT_ARCHIVED');
    return d;
  }

  private async livePosition(db: Tx | PrismaService, companyId: string, id: string) {
    const p = await db.position.findFirst({ where: { id, companyId } });
    if (!p) throw new NotFoundException('Position not found');
    if (p.archivedAt) throw new BadRequestException('POSITION_ARCHIVED');
    return p;
  }

  private duplicateName(err: unknown): never {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('DEPARTMENT_EXISTS');
    throw err;
  }

  async audit(db: Tx | PrismaService, companyId: string, userId: string, action: string, targetType: string, targetId: string, metadata: Record<string, unknown>) {
    await db.auditEvent.create({
      data: { companyId, actorUserId: userId, action, targetType, targetId, metadata: metadata as Prisma.InputJsonValue },
    });
  }
}
