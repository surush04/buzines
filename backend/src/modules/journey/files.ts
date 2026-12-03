import { BadRequestException } from '@nestjs/common';
import mammoth from 'mammoth';

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_TEXT = 60_000;
const PLAIN = new Set(['txt', 'md', 'csv', 'json', 'tsv']);

/** Text of an uploaded document; the AI reads only this. */
export async function extractText(name: string, data: Buffer): Promise<string> {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  let text: string;
  try {
    if (PLAIN.has(ext)) {
      text = data.toString('utf8');
    } else if (ext === 'docx') {
      text = (await mammoth.extractRawText({ buffer: data })).value;
    } else if (ext === 'pdf') {
      // The package entry point runs a self-test; the library file does not.
      const pdf = require('pdf-parse/lib/pdf-parse.js') as (b: Buffer) => Promise<{ text: string }>;
      text = (await pdf(data)).text;
    } else {
      throw new BadRequestException('FILE_TYPE');
    }
  } catch (err) {
    if (err instanceof BadRequestException) throw err;
    throw new BadRequestException('FILE_UNREADABLE');
  }
  const clean = text.replace(/\u0000/g, '').trim().slice(0, MAX_TEXT);
  if (!clean) throw new BadRequestException('FILE_EMPTY');
  return clean;
}
