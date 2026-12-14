import { expect } from "vitest"
import { assertProjectContainerOwnership, createMigratedDatabase, psql, sqlLiteral } from "../../src/server/db/disposable-db"

export { dropDatabase, psql } from "../../src/server/db/disposable-db"

export const org = "11111111-1111-4111-8111-111111111111"
export const studyVersion = "55555555-5555-4555-8555-555555555555"

export async function assertProjectContainer(): Promise<void> {
  await expect(assertProjectContainerOwnership()).resolves.toBeUndefined()
}

/** Creates a NEW database, replays every migration and seeds tenant A with one study version. */
export async function createDisposableDatabase(name: string, definition: object = {}): Promise<string> {
  const connectionString = await createMigratedDatabase(name)
  await psql(`
    insert into public.organizations(id,clerk_organization_id,name) values ('${org}','clerk-a','Tenant A');
    insert into app_private.memberships(organization_id,clerk_user_id,role) values ('${org}','user-a','owner');
    insert into public.brands(id,organization_id,name) values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','${org}','A');
    insert into public.studies(id,organization_id,brand_id,name) values ('33333333-3333-4333-8333-333333333333','${org}','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','A');
    insert into public.study_versions(id,organization_id,study_id,panel_version,method_version,definition)
      values ('${studyVersion}','${org}','33333333-3333-4333-8333-333333333333','1','1',${sqlLiteral(JSON.stringify(definition))});`, name)
  return connectionString
}
