import JSZip from 'jszip';
import { extractDocText, KNOWLEDGE_TYPES, REGULATION_TYPES } from './doc-text';
import { snippet } from './library.service';
import { makesCycle } from './org.service';

describe('makesCycle', () => {
  // owner ← ceo ← head ← manager
  const parents = new Map<string, string | null>([
    ['ceo', null],
    ['head', 'ceo'],
    ['manager', 'head'],
    ['other', 'ceo'],
  ]);

  it('allows a normal reporting line', () => {
    expect(makesCycle(parents, 'manager', 'other')).toBe(false);
    expect(makesCycle(parents, 'other', 'manager')).toBe(false);
  });

  it('rejects reporting to yourself or to your own subordinate', () => {
    expect(makesCycle(parents, 'ceo', 'ceo')).toBe(true);
    expect(makesCycle(parents, 'ceo', 'manager')).toBe(true);
    expect(makesCycle(parents, 'head', 'manager')).toBe(true);
  });

  it('stops on a loop that already exists in the data', () => {
    const broken = new Map<string, string | null>([['a', 'b'], ['b', 'a']]);
    expect(makesCycle(broken, 'c', 'a')).toBe(true);
  });

  it('treats no manager as the top of the structure', () => {
    expect(makesCycle(parents, 'manager', null)).toBe(false);
  });
});

describe('snippet', () => {
  it('shows the text around the first match', () => {
    const text = `${'x '.repeat(200)}план продаж на квартал ${'y '.repeat(200)}`;
    const s = snippet(text, ['продаж']);
    expect(s).toContain('план продаж');
    expect(s.startsWith('…')).toBe(true);
  });
});

describe('extractDocText', () => {
  it('reads the cells of an Excel sheet', async () => {
    const zip = new JSZip();
    zip.file('xl/sharedStrings.xml', '<sst><si><t>Отдел</t></si><si><t>План</t></si><si><t>Продажи &amp; маркетинг</t></si></sst>');
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>1500</v></c></row></sheetData></worksheet>',
    );
    const text = await extractDocText('plan.xlsx', await zip.generateAsync({ type: 'nodebuffer' }), KNOWLEDGE_TYPES);
    expect(text).toContain('Отдел\tПлан');
    expect(text).toContain('Продажи & маркетинг\t1500');
  });

  it('reads the slides of a presentation in order', async () => {
    const zip = new JSZip();
    const slide = (t: string) => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p></p:sld>`;
    zip.file('ppt/slides/slide2.xml', slide('Второй'));
    zip.file('ppt/slides/slide10.xml', slide('Десятый'));
    zip.file('ppt/slides/slide1.xml', slide('Первый'));
    const text = await extractDocText('deck.pptx', await zip.generateAsync({ type: 'nodebuffer' }), KNOWLEDGE_TYPES);
    expect(text.indexOf('Первый')).toBeLessThan(text.indexOf('Второй'));
    expect(text.indexOf('Второй')).toBeLessThan(text.indexOf('Десятый'));
  });

  it('refuses types that are not allowed', async () => {
    await expect(extractDocText('rules.xlsx', Buffer.from('x'), REGULATION_TYPES)).rejects.toThrow('FILE_TYPE');
    await expect(extractDocText('virus.exe', Buffer.from('x'), KNOWLEDGE_TYPES)).rejects.toThrow('FILE_TYPE');
  });

  it('reads plain text', async () => {
    expect(await extractDocText('notes.txt', Buffer.from('Правило 1'), KNOWLEDGE_TYPES)).toBe('Правило 1');
  });
});
