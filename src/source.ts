import { createHash, randomUUID } from "node:crypto";
import { open, realpath, readdir, lstat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, relative, resolve, parse, sep } from "node:path";
import type { Source } from "./core.ts";

const FILE_BYTES = 256 * 1024;
const OUTPUT_CHARS = 16_000;
const SKIP = new Set(["node_modules", "vendor", "dist", "build", "coverage", "data", "__pycache__"]);
function sensitive(part: string): boolean {
  const p = part.toLowerCase();
  return p.startsWith(".") || SKIP.has(p) || /^(credentials?|secrets?|tokens?)(?:[-_.].*)?\.(json|jsonl|ya?ml|toml|ini|txt|csv)$/.test(p) || p === "auth.json" || /^(id_rsa|id_ed25519)(\.|$)/.test(p) || /\.(pem|key|p12|pfx|keystore|sqlite|db|log)$/.test(p);
}
export async function projectRoot(path: string): Promise<string> {
  const root = await realpath(path);
  if (!(await lstat(root)).isDirectory()) throw new Error("Select a project directory.");
  if (root === parse(root).root || root.toLowerCase() === (await realpath(homedir())).toLowerCase()) throw new Error("Choose a project folder, not a drive root or home directory. Change directory before /learn study.");
  return root;
}
export async function safePath(root: string, input: string): Promise<string> {
  if (input.includes("\0") || input.length > 2000) throw new Error("Invalid source path.");
  const canonicalRoot = await realpath(root);
  if (resolve(canonicalRoot) !== resolve(root)) throw new Error("Project root now resolves to a different location; start a fresh study session.");
  const candidate = resolve(canonicalRoot, input.replace(/^@/, ""));
  const rel = relative(canonicalRoot, candidate);
  if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`)) throw new Error("Source is outside the selected project.");
  const parts = rel.split(sep).filter(Boolean);
  if (parts.some(sensitive)) throw new Error("Excluded generated/private source path.");
  let current = canonicalRoot;
  for (const part of parts) {
    current = resolve(current, part);
    if ((await lstat(current)).isSymbolicLink()) throw new Error("Symlink source paths are excluded.");
  }
  const actual = await realpath(candidate);
  const resolvedRel = relative(canonicalRoot, actual);
  if (isAbsolute(resolvedRel) || resolvedRel === ".." || resolvedRel.startsWith(`..${sep}`)) throw new Error("Source resolves outside the project.");
  return actual;
}
async function snapshot(path: string): Promise<string> {
  const before = await lstat(path);
  if (!before.isFile() || before.size > FILE_BYTES) throw new Error("Source must be a regular file no larger than 256 KiB.");
  const handle = await open(path, "r");
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > FILE_BYTES) throw new Error("Source must be a regular file no larger than 256 KiB.");
    const buffer = Buffer.alloc(FILE_BYTES + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead > FILE_BYTES) throw new Error("File grew beyond the source limit.");
    const data = buffer.subarray(0, bytesRead);
    if (data.includes(0)) throw new Error("Binary sources are excluded.");
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } finally { await handle.close(); }
}
export async function readSource(root: string, path: string, start = 1, count = 120): Promise<{ source: Source; content: string; truncated: boolean }> {
  if (!Number.isSafeInteger(start) || start < 1 || !Number.isSafeInteger(count) || count < 1 || count > 200) throw new Error("Use a positive starting line and 1–200 lines.");
  const actual = await safePath(root, path);
  const content = await snapshot(actual), lines = content.split("\n");
  if (start > lines.length) throw new Error("Starting line is past the end of the file.");
  const selected: string[] = [];
  let size = 0;
  for (let i = start - 1; i < Math.min(lines.length, start - 1 + count); i++) {
    const line = `${i + 1}: ${lines[i]}`;
    if (size + line.length + 1 > OUTPUT_CHARS) break;
    selected.push(line); size += line.length + 1;
  }
  if (!selected.length) throw new Error("Source line exceeds the output limit; choose another file/range.");
  const source = { id: randomUUID(), path: relative(root, actual).split(sep).join("/"), hash: createHash("sha256").update(content).digest("hex"), start, end: start + selected.length - 1 };
  return { source, content: selected.join("\n"), truncated: source.end < lines.length };
}
export async function listSource(root: string, path = "."): Promise<string> {
  const dir = await safePath(root, path);
  const entries = (await readdir(dir, { withFileTypes: true })).filter(e => !sensitive(e.name) && !e.isSymbolicLink() && (e.isDirectory() || e.isFile())).sort((a, b) => a.name.localeCompare(b.name));
  const out: string[] = [];
  let chars = 0;
  for (const e of entries.slice(0, 100)) {
    const line = `${e.isDirectory() ? "directory" : "file"} ${e.name}`;
    if (chars + line.length > OUTPUT_CHARS) break;
    out.push(line); chars += line.length;
  }
  return `${out.join("\n") || "No eligible files."}\n${out.length < entries.length ? "[Listing truncated]" : "[Listing complete for eligible immediate entries]"}\nHidden, private, generated and symlink paths excluded.`;
}
export async function searchSource(root: string, needle: string, signal?: AbortSignal): Promise<string> {
  if (!needle.trim() || needle.length > 200) throw new Error("Search needs 1–200 characters (literal, not regex).");
  const queue = ["."], matches: string[] = [];
  let visited = 0, files = 0, excluded = 0;
  while (queue.length && visited < 1000 && files < 200 && matches.length < 20) {
    signal?.throwIfAborted();
    const dir = queue.shift()!;
    const entries = await readdir(await safePath(root, dir), { withFileTypes: true });
    for (const e of entries) {
      signal?.throwIfAborted();
      if (++visited > 1000 || files >= 200 || matches.length >= 20) break;
      if (sensitive(e.name) || e.isSymbolicLink()) { excluded++; continue; }
      const path = resolve(dir === "." ? root : dir, e.name);
      if (e.isDirectory()) { queue.push(path); continue; }
      if (!e.isFile()) continue;
      files++;
      let content: string;
      try { content = await snapshot(await safePath(root, path)); } catch { excluded++; continue; }
      const lines = content.split("\n");
      for (let i = 0; i < lines.length && matches.length < 20; i++) {
        if (lines[i].toLowerCase().includes(needle.toLowerCase())) matches.push(`${relative(root, path).split(sep).join("/")}:${i + 1}: ${lines[i].slice(0, 350)}`);
      }
    }
  }
  return `${matches.join("\n") || "No matches in inspected eligible files."}\n[Bounded search: ${files} files inspected; ${excluded} entries/files excluded; ${queue.length || visited >= 1000 || files >= 200 || matches.length >= 20 ? "search may be incomplete" : "eligible traversal completed"}. Maximum 200 files / 1000 entries / 20 matches. Read matching ranges to obtain source receipts.]`;
}
export async function freshness(root: string, sources: readonly Source[]): Promise<string[]> {
  return Promise.all(sources.map(async s => {
    try {
      const content = await snapshot(await safePath(root, s.path));
      return createHash("sha256").update(content).digest("hex") === s.hash ? "" : `${s.path}: changed since receipt ${s.id}`;
    } catch { return `${s.path}: missing, excluded or unreadable (receipt ${s.id})`; }
  })).then(results => results.filter(Boolean));
}
