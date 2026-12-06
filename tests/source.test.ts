import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, symlink, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { freshness, listSource, projectRoot, readSource, safePath, searchSource } from "../src/source.ts";

async function fixture(t: { after: (fn: () => Promise<void>) => void }) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "pi-learn-source-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "service.ts"), "const cache = redis;\nexport function login() { return database.read(); }\n");
  return root;
}
test("bounded source reads issue exact receipts and detect dirty changes", async t => {
  const root = await fixture(t);
  const first = await readSource(root, "service.ts", 2, 1);
  assert.match(first.content, /^2: export function/);
  assert.equal(first.source.start, 2);
  assert.equal(first.source.end, 2);
  assert.deepEqual(await freshness(root, [first.source]), []);
  await writeFile(join(root, "service.ts"), "changed without committing to git");
  assert.match((await freshness(root, [first.source]))[0], /changed/);
});
test("credential paths and traversal refused", async t => {
  const root = await fixture(t);
  for (const name of [".env", "auth.json", "private.key", "credentials.json"]) {
    await writeFile(join(root, name), "private");
    await assert.rejects(() => readSource(root, name), /Excluded/);
  }
  await assert.rejects(() => safePath(root, "../outside"), /outside/);
  assert.doesNotMatch(await listSource(root), /auth.json|private.key|credentials.json/);
});
test("auth/token implementation sources are readable, credential data is not", async t => {
  const root = await fixture(t);
  for (const path of ["auth.ts", "token-service.ts", "secrets.ts"]) {
    await writeFile(join(root, path), "export const implementation = true;\n");
    assert.match((await readSource(root, path)).content, /implementation/);
  }
  await writeFile(join(root, "credentials.production.json"), "private");
  await assert.rejects(() => readSource(root, "credentials.production.json"), /Excluded/);
});
test("recursive search skips hidden/generated/secret paths", async t => {
  const root = await fixture(t);
  await mkdir(join(root, "node_modules"));
  await writeFile(join(root, "node_modules", "secret.ts"), "redis forbidden");
  await writeFile(join(root, ".env"), "redis password");
  const found = await searchSource(root, "redis");
  assert.match(found, /service.ts:1/);
  assert.doesNotMatch(found, /password|forbidden/);
});
test("oversized, binary and oversized-line sources refused", async t => {
  const root = await fixture(t);
  await writeFile(join(root, "huge.txt"), "x".repeat(256 * 1024 + 1));
  await writeFile(join(root, "binary.bin"), Buffer.from([0, 4, 3]));
  await writeFile(join(root, "long.txt"), "x".repeat(17000));
  await assert.rejects(() => readSource(root, "huge.txt"), /256 KiB/);
  await assert.rejects(() => readSource(root, "binary.bin"), /Binary/);
  await assert.rejects(() => readSource(root, "long.txt"), /line exceeds/);
  await assert.rejects(() => readSource(root, "service.ts", 1, 201), /1–200/);
});
test("symlink aliases are excluded", async t => {
  const root = await fixture(t);
  try { await symlink(join(root, "service.ts"), join(root, "alias.ts")); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === "EPERM") { t.skip("Windows symlink privilege unavailable"); return; } throw e; }
  await assert.rejects(() => readSource(root, "alias.ts"), /Symlink/);
});
test("drive root cannot accidentally become study scope", async () => {
  await assert.rejects(() => projectRoot(parse(process.cwd()).root), /project folder/);
});
test("search cancellation propagates", async t => {
  const root = await fixture(t);
  const c = new AbortController(); c.abort();
  await assert.rejects(() => searchSource(root, "redis", c.signal), /abort/i);
});
