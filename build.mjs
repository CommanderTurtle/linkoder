import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {build} from "esbuild";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "src");
const blob = (file) => readFileSync(join(src, file));

const usage = "Usage: bun build.mjs [--out <dir>] [--verify]";
const argv = process.argv.slice(2);
let out = join(here, "dist"), verify = false;
while (argv.length) {
  const a = argv.shift();
  if (a === "--verify") verify = true;
  else if (a === "--out") { if (!argv.length) throw Error(usage); out = resolve(argv.shift()); }
  else throw Error(usage);
}

const tmp = mkdtempSync(join(here, ".build-"));
function save(path, data) { mkdirSync(dirname(path), {recursive: true}); writeFileSync(path, data); }
function swap(text, from, to) { return text.replaceAll(from, to); }
try {
  mkdirSync(out, {recursive: true});
  for (const name of ["text-compress.js","compress.js","alphabets.js","viewer-runtime.js","link-runtime.js","make-resource.js","vendor/pako.esm.min.js"])
    save(join(tmp, "ln", name), blob("ln/" + name));
  for (const name of ["share.ts","base64.ts","combined-markdown.js","archiveCombine.ts","imageViewer.ts","sevenZipArchive.ts"]) {
    let s = blob("make/" + name).toString();
    if (name === "sevenZipArchive.ts") {
      s = 'import {readFileSync} from "node:fs"; import {join} from "node:path";\n' +
        swap(s, 'locateFile: () => `${import.meta.env.BASE_URL || "/make/"}wasm/7zz.wasm`',
          'wasmBinary: readFileSync(join(__dirname, "7zz.wasm"))');
    }
    save(join(tmp, "make", name), s);
  }
  save(join(tmp, "video.js"), blob("video.js"));
  const original = blob("encode-core.js").toString();
  let body = original.slice(original.indexOf("export async function encodeFile (job) {"));
  body = swap(body, "const c = await load(job.linkoder);", "const c = codecs;");
  body = swap(body, "await Bun.file(path).arrayBuffer()", "await readFile(path)");
  body = swap(body, '"https://app.shel.sh/make/#share:"', '(makeBaseOf(job) + "#share:")');
  const entry = `
import {readFile} from "node:fs/promises";
import {compressTextV1,compressTextV2,compressTextV3,compressTextV4} from "./ln/text-compress";
import {outputAlphabetASCII} from "./ln/alphabets";
import {executablePrefixForKind} from "./ln/viewer-runtime";
import {mediaLinkKind} from "./ln/link-runtime";
import {makeFileDataURL} from "./ln/make-resource";
import {encodeSharedFile,fileMime} from "./make/share";
import {combineArchive,isSupportedArchive} from "./make/archiveCombine";
import {imageViewerSource} from "./make/imageViewer";
import {videoViewerSource} from "./video";
const codecs = {encoders:{1:compressTextV1,2:compressTextV2,3:compressTextV3,4:compressTextV4},
outputAlphabetASCII,executablePrefixForKind,mediaLinkKind,makeFileDataURL,encodeSharedFile,fileMime,
combineArchive,isSupportedArchive,imageViewerSource,videoViewerSource};
function normBase(value, name) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) throw new Error("job." + name + " is required");
  let base;
  try { base = new URL(/^[a-z][a-z0-9+.-]*:\\/\\//i.test(raw) ? raw : "https://" + raw); }
  catch { throw new Error("job." + name + " is not a URL"); }
  if (!["https:", "http:"].includes(base.protocol) || !base.hostname || base.username || base.password
      || base.search || base.hash || /\\s/.test(base.href))
    throw new Error("job." + name + " must be a host and optional path, without a query or fragment");
  return base.href.replace(/\\/+$/, "") + "/";
}
const makeBaseOf = job => normBase(job.makeBase, "makeBase");
function url(code, bases) {
  const shared = String(code).startsWith("#share:");
  return normBase((bases || {})[shared ? "makeBase" : "linkBase"], shared ? "makeBase" : "linkBase") + code;
}
export { url };
` + body + `
if (require.main === module) {
  const chunks = [];
  process.stdin.on("data", c => chunks.push(c));
  process.stdin.on("end", async () => {
    try {
      const job = JSON.parse(Buffer.concat(chunks).toString());
      const code = await encodeFile(job);
      const out = job.url ? url(code, job) : code;
      process.stdout.write(Buffer.byteLength(out) > 1000000 ? "!oversize" : out);
    } catch(e) { console.error(e.message); process.exitCode = 1; }
  });
}`;
  save(join(tmp, "worker.js"), entry);
  await build({entryPoints:[join(tmp,"worker.js")], platform:"node", target:"node18", format:"cjs",
    bundle:true, minify:true, legalComments:"none", define:{window:"undefined", "import.meta.url":"undefined"}, outfile:join(out,"worker.cjs")});
  copyFileSync(join(here,"node_modules/7z-wasm/7zz.wasm"),join(out,"7zz.wasm"));
  if (verify) {
    const digest = (data) => createHash("sha256").update(data).digest("hex");
    const tree = readdirSync(src, {recursive: true}).filter(f => statSync(join(src, f)).isFile()).sort()
      .map(f => digest(readFileSync(join(src, f))) + "  " + f).join("\n") + "\n";
    console.log(["worker.cjs", "7zz.wasm"].map(name => name + " " + digest(readFileSync(join(out, name)))).join("\n")
      + "\nsrc " + digest(tree));
  }
} finally { rmSync(tmp,{recursive:true}); }
