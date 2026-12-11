// pnpm docs:erd — writes docs/reference/erd/<service>.md from each service's schema.prisma: every
// table with its columns (🗝️ the primary key, ❓ nullable) and every foreign key, as a Mermaid ER
// diagram. `packages/config/guards/erd.spec.ts` fails when a committed file is stale.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ERD_SERVICES = ['identity', 'catalog', 'narration', 'billing', 'analytics'];
export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../..');

const SCALARS = new Set([
  'Geography',
  'String',
  'Int',
  'BigInt',
  'Float',
  'Decimal',
  'Boolean',
  'DateTime',
  'Json',
  'Bytes',
]);

/** The models of a schema, in file order: table, columns, foreign keys. */
function models(schema) {
  const out = [];
  for (const match of schema.matchAll(/^model (\w+) \{\n([\s\S]*?)^\}/gm)) {
    const [, name, body] = match;
    const lines = body
      .split('\n')
      .map((line) => line.replace(/\/\/.*$/, '').trim())
      .filter(Boolean);
    const table = /@@map\("([^"]+)"\)/.exec(body)?.[1] ?? name;
    const compositeId =
      /@@id\(\[([^\]]+)\]/
        .exec(body)?.[1]
        .split(',')
        .map((f) => f.trim()) ?? [];
    const fields = [];
    for (const line of lines) {
      if (line.startsWith('@@')) continue;
      // PostGIS columns are `Unsupported("geography(...)")` to Prisma: drawn as Geography.
      const field = /^(\w+)\s+(\w+|Unsupported\("[^"]*"\))(\[\])?(\?)?(.*)$/.exec(line);
      if (field === null) continue;
      const [, fieldName, rawType, list, optional, rest] = field;
      const type = rawType.startsWith('Unsupported') ? 'Geography' : rawType;
      fields.push({
        fieldName,
        type,
        list: list !== undefined,
        optional: optional !== undefined,
        rest,
      });
    }
    out.push({ name, table, compositeId, fields });
  }
  return out;
}

/** The Markdown file for one service's schema. */
export function renderErd(service, schema) {
  const all = models(schema);
  const tableOf = new Map(all.map((m) => [m.name, m.table]));
  const entities = [];
  const relations = [];
  for (const model of all) {
    const rows = [];
    const columnOf = new Map();
    for (const f of model.fields) {
      if (!SCALARS.has(f.type)) continue;
      const column = /@map\("([^"]+)"\)/.exec(f.rest)?.[1] ?? f.fieldName;
      columnOf.set(f.fieldName, f);
      const pk = /@id\b/.test(f.rest) || model.compositeId.includes(f.fieldName);
      const mark = pk ? ' "🗝️"' : f.optional ? ' "❓"' : '';
      rows.push(`    ${f.type}${f.list ? '[]' : ''} ${column}${mark}`);
    }
    entities.push(`  "${model.table}" {\n${rows.join('\n')}\n  }`);
    for (const f of model.fields) {
      if (SCALARS.has(f.type) || f.list || !tableOf.has(f.type)) continue;
      const keys = /@relation\([^)]*fields:\s*\[([^\]]+)\]/.exec(f.rest)?.[1];
      if (keys === undefined) continue;
      const optional = keys.split(',').every((k) => columnOf.get(k.trim())?.optional === true);
      relations.push(
        `  "${model.table}" }o--${optional ? '|o' : '||'} "${tableOf.get(f.type)}" : "${f.fieldName}"`,
      );
    }
  }
  return [
    `# ${service} — entity-relationship diagram`,
    '',
    `Generated from \`services/${service}/prisma/schema.prisma\`; never hand-edited. The rule behind each column is in [rdm-spec](../../rdm-spec.md).`,
    '',
    '```mermaid',
    'erDiagram',
    entities.join('\n\n'),
    '',
    ...(relations.length > 0 ? [relations.join('\n')] : []),
    '```',
    '',
  ].join('\n');
}

export const erdPath = (service) => join(repoRoot, 'docs/reference/erd', `${service}.md`);
export const schemaOf = (service) =>
  readFileSync(join(repoRoot, 'services', service, 'prisma/schema.prisma'), 'utf8');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const service of ERD_SERVICES)
    writeFileSync(erdPath(service), renderErd(service, schemaOf(service)));
  console.log(`✓ docs/reference/erd: ${ERD_SERVICES.join(', ')}`);
}
