import { BadRequestException } from '@nestjs/common';
import JSZip from 'jszip';
import { MAX_TEXT, extractText } from '../journey/files';

export const KNOWLEDGE_TYPES = ['pdf', 'docx', 'xlsx', 'pptx', 'txt', 'csv', 'md'];
export const REGULATION_TYPES = ['pdf', 'docx', 'txt', 'md'];
export const MAX_DOC_BYTES = 15 * 1024 * 1024;

export function extOf(name: string): string {
  return name.toLowerCase().split('.').pop() ?? '';
}

const decode = (s: string) =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');

/** Texts of <tag>…</tag> elements in an Office XML part. */
function texts(xml: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) out.push(decode(m[1].replace(/<[^>]+>/g, '')));
  return out;
}

const byNumber = (a: string, b: string) => Number(a.match(/(\d+)\.xml$/)?.[1] ?? 0) - Number(b.match(/(\d+)\.xml$/)?.[1] ?? 0);

async function xlsxText(data: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(data);
  const shared = texts((await zip.file('xl/sharedStrings.xml')?.async('string')) ?? '', 'si');
  const sheets = Object.keys(zip.files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort(byNumber);
  const lines: string[] = [];
  for (const [i, name] of sheets.entries()) {
    const xml = (await zip.file(name)?.async('string')) ?? '';
    lines.push(`# Sheet ${i + 1}`);
    for (const row of xml.match(/<row[\s\S]*?<\/row>/g) ?? []) {
      const cells: string[] = [];
      for (const c of row.match(/<c\b[\s\S]*?(?:\/>|<\/c>)/g) ?? []) {
        const type = c.match(/\st="([^"]+)"/)?.[1];
        const v = c.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        if (type === 's' && v !== undefined) cells.push(shared[Number(v)] ?? '');
        else if (type === 'inlineStr') cells.push(texts(c, 't').join(''));
        else if (v !== undefined) cells.push(decode(v));
      }
      if (cells.some((x) => x.trim())) lines.push(cells.join('\t'));
    }
  }
  return lines.join('\n');
}

async function pptxText(data: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(data);
  const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort(byNumber);
  const out: string[] = [];
  for (const [i, name] of slides.entries()) {
    const xml = (await zip.file(name)?.async('string')) ?? '';
    const paragraphs = (xml.match(/<a:p>[\s\S]*?<\/a:p>/g) ?? []).map((p) => texts(p, 'a:t').join('')).filter((t) => t.trim());
    out.push(`# Slide ${i + 1}\n${paragraphs.join('\n')}`);
  }
  return out.join('\n\n');
}

/** Plain text of an uploaded document: PDF, DOCX, XLSX, PPTX, TXT, CSV or MD. */
export async function extractDocText(name: string, data: Buffer, allowed: string[]): Promise<string> {
  const ext = extOf(name);
  if (!allowed.includes(ext)) throw new BadRequestException('FILE_TYPE');
  if (ext !== 'xlsx' && ext !== 'pptx') return extractText(name, data);
  let text: string;
  try {
    text = ext === 'xlsx' ? await xlsxText(data) : await pptxText(data);
  } catch {
    throw new BadRequestException('FILE_UNREADABLE');
  }
  const clean = text.replace(/\u0000/g, '').trim().slice(0, MAX_TEXT);
  if (!clean) throw new BadRequestException('FILE_EMPTY');
  return clean;
}
