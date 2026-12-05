import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RegulationStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { KNOWLEDGE_TYPES, MAX_DOC_BYTES, REGULATION_TYPES, extractDocText } from './doc-text';
import { RegulationDto } from './org.dto';
import { OrgService } from './org.service';

export const DEFAULT_FOLDERS = ['company', 'finance', 'sales', 'marketing', 'hr', 'operations', 'regulations', 'projects'];

export interface Upload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const day = (s?: string) => (s ? new Date(`${s.slice(0, 10)}T00:00:00Z`) : null);
/** multer reads file names as latin1; browsers send UTF-8. */
const fileName = (f: Upload) => Buffer.from(f.originalname, 'latin1').toString('utf8');

@Injectable()
export class LibraryService {
  constructor(
    private prisma: PrismaService,
    private org: OrgService,
  ) {}

  // ─── Regulations ───────────────────────────────────────────────────────────

  regulations(companyId: string) {
    return this.prisma.regulation.findMany({
      where: { companyId },
      orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      include: {
        department: { select: { id: true, name: true } },
        position: { select: { id: true, title: true } },
        responsible: { select: { id: true, firstName: true, lastName: true } },
        _count: { select: { versions: true } },
      },
    });
  }

  async regulation(companyId: string, id: string) {
    const r = await this.prisma.regulation.findFirst({
      where: { id, companyId },
      include: { versions: { orderBy: { version: 'desc' }, select: { id: true, version: true, title: true, content: true, createdAt: true, editedById: true } } },
    });
    if (!r) throw new NotFoundException('Regulation not found');
    return r;
  }

  async createRegulation(companyId: string, userId: string, dto: RegulationDto, file?: Upload) {
    const content = file ? await this.read(file, REGULATION_TYPES) : dto.content?.trim();
    const title = dto.title?.trim() || (file ? fileName(file).replace(/\.[^.]+$/, '') : '');
    if (!title) throw new BadRequestException('TITLE_REQUIRED');
    if (!content) throw new BadRequestException('CONTENT_REQUIRED');
    await this.links(companyId, dto);
    const r = await this.prisma.regulation.create({
      data: {
        companyId,
        title,
        content,
        fileName: file ? fileName(file) : null,
        departmentId: dto.departmentId ?? null,
        positionId: dto.positionId ?? null,
        responsibleId: dto.responsibleId ?? null,
        effectiveAt: day(dto.effectiveAt),
        versions: { create: { version: 1, title, content, editedById: userId } },
      },
    });
    await this.org.audit(this.prisma, companyId, userId, 'REGULATION_CREATE', 'Regulation', r.id, { summary: title });
    return r;
  }

  /** Every change of the text keeps the previous version. */
  async updateRegulation(companyId: string, userId: string, id: string, dto: RegulationDto, file?: Upload) {
    const r = await this.regulation(companyId, id);
    if (r.status === RegulationStatus.ARCHIVED) throw new BadRequestException('REGULATION_ARCHIVED');
    await this.links(companyId, dto);
    const content = file ? await this.read(file, REGULATION_TYPES) : dto.content?.trim();
    const title = dto.title?.trim() || r.title;
    const textChanged = (content !== undefined && content !== r.content) || title !== r.title;
    const data: Prisma.RegulationUncheckedUpdateInput = { title };
    if (content) data.content = content;
    if (file) data.fileName = fileName(file);
    if (dto.departmentId !== undefined) data.departmentId = dto.departmentId;
    if (dto.positionId !== undefined) data.positionId = dto.positionId;
    if (dto.responsibleId !== undefined) data.responsibleId = dto.responsibleId;
    if (dto.effectiveAt !== undefined) data.effectiveAt = day(dto.effectiveAt);
    if (textChanged) {
      data.version = r.version + 1;
      data.versions = { create: { version: r.version + 1, title, content: content || r.content, editedById: userId } };
    }
    const updated = await this.prisma.regulation.update({ where: { id }, data });
    await this.org.audit(this.prisma, companyId, userId, textChanged ? 'REGULATION_UPDATE' : 'REGULATION_ASSIGN', 'Regulation', id, {
      summary: title,
      before: { version: r.version },
      after: { version: updated.version },
    });
    return updated;
  }

  async setRegulationStatus(companyId: string, userId: string, id: string, status: RegulationStatus) {
    const r = await this.regulation(companyId, id);
    await this.prisma.regulation.update({ where: { id }, data: { status } });
    await this.org.audit(this.prisma, companyId, userId, status === RegulationStatus.ARCHIVED ? 'REGULATION_ARCHIVE' : 'REGULATION_RESTORE', 'Regulation', id, { summary: r.title });
    return { ok: true };
  }

  private async links(companyId: string, dto: RegulationDto) {
    if (dto.departmentId && !(await this.prisma.department.count({ where: { id: dto.departmentId, companyId } }))) throw new BadRequestException('Unknown department');
    if (dto.positionId && !(await this.prisma.position.count({ where: { id: dto.positionId, companyId } }))) throw new BadRequestException('Unknown position');
    if (dto.responsibleId && !(await this.prisma.employee.count({ where: { id: dto.responsibleId, companyId } }))) throw new BadRequestException('Unknown employee');
  }

  // ─── Knowledge base ────────────────────────────────────────────────────────

  async folders(companyId: string) {
    const [custom, counts] = await Promise.all([
      this.prisma.knowledgeFolder.findMany({ where: { companyId }, orderBy: { createdAt: 'asc' }, select: { name: true } }),
      this.prisma.knowledgeDocument.groupBy({ by: ['folder'], where: { companyId }, _count: true }),
    ]);
    const names = [...DEFAULT_FOLDERS, ...custom.map((f) => f.name), ...counts.map((c) => c.folder)];
    return [...new Set(names)].map((name) => ({
      name,
      builtIn: DEFAULT_FOLDERS.includes(name),
      count: counts.find((c) => c.folder === name)?._count ?? 0,
    }));
  }

  async createFolder(companyId: string, userId: string, name: string) {
    const clean = name.trim();
    if (DEFAULT_FOLDERS.includes(clean)) throw new ConflictException('FOLDER_EXISTS');
    await this.prisma.knowledgeFolder.create({ data: { companyId, name: clean } }).catch((err: unknown) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConflictException('FOLDER_EXISTS');
      throw err;
    });
    await this.org.audit(this.prisma, companyId, userId, 'KNOWLEDGE_FOLDER_CREATE', 'KnowledgeFolder', clean, { summary: clean });
    return this.folders(companyId);
  }

  /** Documents of a folder, or those whose name or text contains every word of the query. */
  async documents(companyId: string, folder?: string, query?: string) {
    const words = (query ?? '').toLowerCase().split(/\s+/).filter((w) => w.length > 1).slice(0, 6);
    const docs = await this.prisma.knowledgeDocument.findMany({
      where: {
        companyId,
        ...(folder && !words.length ? { folder } : {}),
        ...(words.length
          ? { AND: words.map((w) => ({ OR: [{ title: { contains: w, mode: 'insensitive' as const } }, { content: { contains: w, mode: 'insensitive' as const } }] })) }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, folder: true, title: true, fileName: true, mimeType: true, size: true, departmentId: true, createdAt: true, content: !!words.length },
    });
    return docs.map(({ content, ...d }) => ({ ...d, snippet: content ? snippet(content, words) : null }));
  }

  async upload(companyId: string, userId: string, file: Upload, folder: string, departmentId?: string) {
    if (file.size > MAX_DOC_BYTES) throw new BadRequestException('FILE_TOO_BIG');
    if (departmentId && !(await this.prisma.department.count({ where: { id: departmentId, companyId } }))) throw new BadRequestException('Unknown department');
    const name = fileName(file);
    const content = await this.read(file, KNOWLEDGE_TYPES);
    const doc = await this.prisma.knowledgeDocument.create({
      data: {
        companyId,
        folder: folder.trim() || 'company',
        title: name.replace(/\.[^.]+$/, ''),
        fileName: name,
        mimeType: file.mimetype || 'application/octet-stream',
        size: file.size,
        content,
        data: new Uint8Array(file.buffer),
        departmentId: departmentId ?? null,
        uploadedById: userId,
      },
      select: { id: true, folder: true, title: true, fileName: true, size: true, createdAt: true },
    });
    await this.org.audit(this.prisma, companyId, userId, 'KNOWLEDGE_UPLOAD', 'KnowledgeDocument', doc.id, { summary: name, folder: doc.folder });
    return { ...doc, chars: content.length };
  }

  async file(companyId: string, id: string) {
    const doc = await this.prisma.knowledgeDocument.findFirst({ where: { id, companyId }, select: { fileName: true, mimeType: true, data: true } });
    if (!doc) throw new NotFoundException('Document not found');
    return doc;
  }

  /** Where the document is still referenced; shown as a warning before deleting. */
  async usage(companyId: string, id: string) {
    const doc = await this.prisma.knowledgeDocument.findFirst({ where: { id, companyId }, select: { title: true, fileName: true } });
    if (!doc) throw new NotFoundException('Document not found');
    const regulations = await this.prisma.regulation.count({ where: { companyId, status: 'ACTIVE', fileName: doc.fileName } });
    return { regulations };
  }

  async remove(companyId: string, userId: string, id: string) {
    const doc = await this.prisma.knowledgeDocument.findFirst({ where: { id, companyId }, select: { fileName: true } });
    if (!doc) throw new NotFoundException('Document not found');
    await this.prisma.knowledgeDocument.delete({ where: { id } });
    await this.org.audit(this.prisma, companyId, userId, 'KNOWLEDGE_DELETE', 'KnowledgeDocument', id, { summary: doc.fileName });
    return { ok: true };
  }

  private async read(file: Upload, allowed: string[]) {
    if (file.size > MAX_DOC_BYTES) throw new BadRequestException('FILE_TOO_BIG');
    return extractDocText(fileName(file), file.buffer, allowed);
  }
}

/** A short piece of the text around the first matching word. */
export function snippet(text: string, words: string[]): string {
  const lower = text.toLowerCase();
  const at = words.map((w) => lower.indexOf(w)).filter((i) => i >= 0).sort((a, b) => a - b)[0] ?? 0;
  const start = Math.max(0, at - 80);
  return `${start ? '…' : ''}${text.slice(start, start + 240).replace(/\s+/g, ' ').trim()}…`;
}
