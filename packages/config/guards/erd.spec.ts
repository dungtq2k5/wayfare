// docs/reference/erd/ is generated from each service's schema.prisma (`pnpm docs:erd`): a schema
// change without the regeneration leaves the diagrams describing tables that no longer exist.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ERD_SERVICES, erdPath, renderErd, schemaOf } from '../scripts/erd.mjs';

describe('the entity-relationship diagrams', () => {
  it.each(ERD_SERVICES)('%s matches its schema (run `pnpm docs:erd`)', (service: string) => {
    expect(readFileSync(erdPath(service), 'utf8')).toBe(renderErd(service, schemaOf(service)));
  });

  it('draws a key, a nullable column, an array, a PostGIS column and both kinds of relation', () => {
    const schema = `model Parent {
  id String @id
  @@map("parents")
}

model Child {
  id       String   @id
  parentId String   @map("parent_id")
  ownerId  String?  @map("owner_id")
  tags     String[]
  location Unsupported("geography(Point, 4326)")
  parent   Parent   @relation("p", fields: [parentId], references: [id])
  owner    Parent?  @relation("o", fields: [ownerId], references: [id])
  @@map("children")
}`;
    const erd = renderErd('demo', schema);
    expect(erd).toContain(
      '    String id "🗝️"\n    String parent_id\n    String owner_id "❓"\n    String[] tags\n    Geography location',
    );
    expect(erd).toContain(
      '  "children" }o--|| "parents" : "parent"\n  "children" }o--|o "parents" : "owner"',
    );
  });
});
