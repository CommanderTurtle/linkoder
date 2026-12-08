# linkoding

This is a static object. `dist/worker.cjs` and its sibling `dist/7zz.wasm` turn one file into one shareable URL. Nothing runs: no server, no daemon, no network during encoding, no state, no config, no install step for the consumer. One short-lived process per file, or one imported function. The only requirement is a local JavaScript runtime, Bun or Node.js 18+.

No viewer host is baked into it. The two viewer bases, link and make, are inputs on every job, and the program can adjust its own setting for each of them. The bundled py-script has some small handlers for configuring v3,v2,v1 as the default, with the base64 variant being v4. Likewise it has small error handling for when an output is over 1,000,000 chars, or takes the system too long to parse (see the script documentation below)

See [LICENSE](LICENSE). The technology is <a href="https://a.shel.sh/#lr:WIB:Je*J24Ag2'fixp#;sqDiT!x[!pN!Ri48;'FK.J.S3][OM-@B4ae'Hyc~b4I#H$ViLIOQ'fd1">AGPL</a> as used in this project, with external dependency notices retained, these bundled third-party libraries are noted in the table below.

## The two bases

| base | job key | where it goes |
| --- | --- | --- |
| link | `linkBase` | prefixed to the fragment at open time. Nothing in a link-route fragment carries a host, so the same fragment works under any link viewer you serve, and moving host needs no re-encode |
| make | `makeBase` | embedded inside the payload for the routes that wrap a file in a Make source: image, video, pdf and audio. Those fragments are per-base, so changing the make host means re-encoding what you already shared |

A `#share:` fragment belongs to the make base, every other fragment to the link base. `url(code, bases)` and the `url` job key both apply that rule, so a build only has to hand over its two baseURLs in the configuration.

Both bases are validated: a bare host, an optional path, `https://` implied, no query, no fragment. Anything else throws, and a route that needs a base you did not pass throws rather than embedding `undefined`.

Neither base is compiled in. `dist/worker.cjs` is one artifact for every build and every viewer host: passing different `linkBase` and `makeBase` values to the same bytes is the only difference between two deployments, and everything remains further configurable in the `.cjs`.

This project effectively acts as a reproducable `cli-caller` for LnKr ([Source](https://github.com/CommanderTurtle/ln.kr)) and MkIt ([Source](https://github.com/CommanderTurtle/mk.it)), derived originally from [p2r3](https://github.com/p2r3)'s Ha.Mr and Convert.To.It , repurposed for the means of sharing documents and files over-the-link ("on the line").

## Calling it

One JSON job in on stdin, one result out on stdout:

```sh
printf '%s' '{"path":"/tmp/notes.md","version":3,"rich":true,"linkBase":"link.example.org","makeBase":"make.example.org/make","url":true}' | node dist/worker.cjs
https://link.example.org/#m:...
```

Drop `"url":true` and the same command prints the bare fragment `#m:...` instead, which is what a caller that composes its own URLs wants. `worker.cjs` is a CommonJS module too:

```js
const { encodeFile, url } = require("./worker.cjs");
const code = await encodeFile({ path, version: 3, rich: true, makeBase });
process.stdout.write(url(code, { linkBase, makeBase }));
```

| job key | meaning |
| --- | --- |
| `path` | file to encode, or `"-"` to read the bytes from `input` |
| `input` | file bytes as base64, used when `path` is `"-"` |
| `name` | display name; decides the extension, MIME and payload kind. Defaults to the basename of `path` |
| `mime` | override the guessed MIME |
| `version` | text codec, 1 through 4. Defaults to 3 for image, video, pdf and audio, to 1 for everything else |
| `rich` | executable form, `#r:` for html and javascript |
| `safe` | non-executable text form |
| `make` | Make envelope, returns `#share:`. An archive under `make` shares its combined Markdown |
| `b64Src` | push the payload through base64, the fallback when a raw payload survives no viewer |
| `linkBase` | link viewer base, needed when `url` is set |
| `makeBase` | make viewer base, needed by the `make` route and by image, video, pdf and audio |
| `url` | print the composed URL instead of the bare fragment |

Text, markdown, html and javascript encode through the v1-v4 codecs; archives are opened once and re-emitted as combined Markdown, which is the only route that reads `7zz.wasm`. Keep that file next to `worker.cjs`, it is read as `<directory of worker.cjs>/7zz.wasm`.

Run it with the file already open rather than by name if the file may change while encoding: pass `path` as `/proc/self/fd/<n>` and the real name in `name`.

As a process, it prints `!oversize` instead of any result longer than 1,000,000 bytes, and exits non-zero with the reason on stderr. `encodeFile` applies no size limit of its own, so a caller that opens URLs sets its own cap.

## Piping it somewhere

The default output is the bare fragment: no host, no quoting, no trailing newline, so it is pipe safe. The copy-on-shift-click case is one line:

```sh
printf '%s' '{"path":"/tmp/notes.md","version":3,"rich":true,"makeBase":"mk.example.org/make"}' | node dist/worker.cjs | wl-copy
```

Add `"url":true` and the same pipe hands over the composed URL instead, which is the copy-whole-link case:

```sh
printf '%s' '{"path":"/tmp/notes.md","version":3,"rich":true,"linkBase":"ln.example.org","makeBase":"mk.example.org/make","url":true}' | node dist/worker.cjs | wl-copy
```

Guard the sentinel first if the file might be large, or `!oversize` itself lands on the clipboard:

```sh
code=$(printf '%s' "$job" | node dist/worker.cjs) && [ "$code" != '!oversize' ] && printf '%s' "$code" | wl-copy
```

`scripts/linkoding.py` is the same thing with the ladder attached: it retries v3 through `b64Src` when a result is oversize, falls back to plain v4 when a worker takes longer than 15 seconds, retries once when a worker fails, and refuses anything past 1,000,000 bytes. It reads the file by descriptor, so the file cannot change underneath it. Because it exits non-zero with the reason on stderr rather than printing a sentinel, `&&` is the only guard you need:

```sh
uv run scripts/linkoding.py /tmp/notes.md --link ln.example.org --make mk.example.org/make | wl-copy
# Or xclip, Set-Clipboard etc.
```

`--mode rich|safe|make` and `--version v1` through `v4` choose the route and codec, `--url` prints the composed URL instead of the fragment, and both bases may be given as bare hosts or with a path. 

## Defaults

| key | default |
| --- | --- |
| `linkBase`, `makeBase` | none. Both are supplied by whatever is in the config this, which keeps one setting per viewer on the side that serves the viewers |
| `version` | 3 for image, video, pdf and audio, 1 for everything else. A consumer offers v1 through v4 and picks the one it ships: a default of `v3` usually has the highest success rate for valid URL text |
| `rich` / `safe` / `make` | none, exactly one per job |
| `url` | off, so the fragment comes out |

## scripts/linkoding.py

The driver can run from `bin/linkoding.py`, plus the shebang and `main()` that make it a command, and with its `WORKER` path pointed at `dist/` here. The command above is what the ladder buys you; what a program calling it as a library gets is `deliver()` deciding between opening a URL and copying if it exceeds 120,000 bytes (the linux kernel's maximum exec pipe), and between copying the fragment and the whole link, `trusted_runtime()` accepting a `bun` or `node` only from a directory no one but root or you can write, and `SLOTS`, a `BoundedSemaphore(12)` bounding how many encodes run at once. `dispatch()` and `deliver()` are pure over a callback, which is how omafile exercises the ladder and the copy rules with no runtime involved.

Call it as a module to keep those decisions inside your own process:

```python
import sys, threading
sys.path.insert(0, "scripts")
import linkoding

job = {"path": "/tmp/n.md", "mode": "rich", "variant": "v3",
       "linkBase": "ln.example.org", "makeBase": "mk.example.org/make"}
with open(job["path"], "rb") as opened:
    code, url = linkoding.encode(job, {}, linkoding.trusted_runtime(), opened.fileno(), threading.Event())
print(linkoding.deliver(code, url, fragment=True, copy=print))
```

## Building

```sh
bun install --frozen-lockfile
bun build.mjs                                    # writes dist/worker.cjs and dist/7zz.wasm
bun build.mjs --out /path/to/my/app/bin/linkoding # writes straight into an app
bun build.mjs --verify                           # build, then state the shas out loud
```

A fresh clone plus `bun install` is enough to rebuild: `build.mjs` reads the encoder sources it carries under `src/`, and `dist/7zz.wasm` is copied from the vendored `wasm/pkg/7zz.wasm`. `wasm/build.sh` rebuilds that one from the 7-Zip release pinned in `wasm/VERSION` (toolchain in `wasm/Dockerfile`), so moving to a newer 7-Zip is one version line, not a hunt through a package manager.

`--verify` states the shas of this build out loud, one per line:

```text
worker.cjs 5cc7a0e14c3da529749443ee663f208565aaa26396d5a1f702565dba9b389a52
7zz.wasm 423e448df9da108db4807d443a729752651667e06477392fa16545b5277f7caa
src 7cdfeee61afeea4dde23a0a37bd30aa10b5b3f206edabcae0ef7968d24ace423
```

Two artifact hashes, then one digest over every file in `src/`, which is the provenance of the `dist/` in this tree. The digest is a sha256 over the sorted `"<sha256>  <path>"` lines of those files, so plain `sha256sum` recomputes it. Read them, don't diff them.

`dist/` is committed here for reuse in any project. So long as the distribution notes where it came from and may be relicensed under any open-license applicable to AGPL, such as MIT or Apache in your project.

The `dist/7zz.wasm` here is the vendored build under `wasm/pkg/`. The [github pages](https://github.com/CommanderTurtle/orc/blob/main/app/make/wasm/7zz.wasm) copy at `app/make/wasm/7zz.wasm` is still the 7-Zip 24.09 binary that `7z-wasm` 1.2.0 shipped, until the make app adopts this one; encoding through either one has been checked to give the same bytes for the same archive, so the two are interchangeable for every archive this route reads.

## Provenance

| source | supplies |
| --- | --- |
| [CommanderTurtle/linkoder](https://github.com/CommanderTurtle/linkoder/tree/rust%2Bjs) | encoder dispatch and viewer wrappers |
| [CommanderTurtle/ln.kr](https://github.com/CommanderTurtle/ln.kr/) | v1-v4 text codecs, alphabets, rich markers |
| [CommanderTurtle/mk.it](https://github.com/CommanderTurtle/mk.it/) | Make envelopes, MIME selection, combined archive Markdown |

`build.mjs` configures the codec loader, the file read, and how 7z-wasm locates its wasm binary. Each patch is a string replacement with no expectation attached, so moving your own baseURLs adjusts build without ever failing it.

## Dependencies

Ranges in `package.json`, exact versions in `bun.lock`: the lockfile plus `bun install --frozen-lockfile` is what makes a build reproducible, and `bun outdated` / `bun update` is what moves it. Bundled into `worker.cjs` unless noted: `jszip` 3.10.2, `pako` 3.0.3, `mime` 4.1.2, `nanotar` 0.3.0, and `wasm/pkg` (`7z-wasm` 26.06.0) whose JavaScript is only the WASM loader. `esbuild` 0.28.2 is used for bundling and ships nothing. jszip 3.10.2 is its last release and drags its own `pako` 1.0.11 plus a `readable-stream` 2.3.8 chain, which is why two pakos are installed: the Make envelope deflates through the pinned pako 3, jszip's zip internals use their own. Nothing else in the tree reaches a network or a shell, so `bun audit`'s clean run is a statement about the registry packages only: 7-Zip's own decoder bugs are fixed by re-running `wasm/build.sh` at a newer release, which is why that version is written down rather than implied.

Due to the static nature of this repository, expect vulnerabilities to be near-nonexistent, as the shipped encoder remains completely static in the end. See [security.md](https://github.com/p2r3/convert/blob/5c61a8e1100b70b1ccaf497966e73c0e25158b75/SECURITY.md) for securely reporting any future issue.

<details>
<summary>External dependency notices</summary>

| package | used for | notice |
| --- | --- | --- |
| 7zz.wasm and its loader in `wasm/pkg` (7-Zip 26.06, built here from the ip7z/7zip source; `index.d.ts` from 7z-wasm 1.2.0) | 7-Zip decoding for archive to Markdown | 7-Zip Copyright (C) 1999-2026 Igor Pavlov; the unRAR restriction applies, all copyrights to original unRAR code are owned by Alexander Roshal |
| jszip 3.10.2 | zip members in combined Markdown | Copyright (c) 2009-2016 Stuart Knightley, David Duponchel, Franz Buchinger, António Afonso |
| pako 3.0.3, and the copy vendored in ln.kr | deflate in the Make envelope and in the text codecs | Copyright (C) 2014-2017 by Vitaly Puzrin and Andrei Tuputcyn |
| mime 4.1.2 | MIME of a shared file | Copyright (c) 2023 Robert Kieffer |
| nanotar 0.3.0 | tar members in combined Markdown | Copyright (c) Pooya Parsa |
| lie 3.3.0, immediate 3.0.6, setimmediate 1.0.5 | jszip promises and timers | Copyright (c) 2014-2018 Calvin Metcalf, Jordan Harband; Copyright (c) 2012 Barnesandnoble.com, llc, Donavon West, Domenic Denicola, Brian Cavalier |
| readable-stream 2.3.8, string_decoder 1.1.1, core-util-is 1.0.3 | jszip node stream shim | Copyright Node.js contributors |
| inherits 2.0.4, safe-buffer 5.1.2, util-deprecate 1.0.2, process-nextick-args 2.0.1 | jszip stream shim | Copyright (c) Isaac Z. Schlueter; Copyright (c) Feross Aboukhadijeh; Copyright (c) 2014 Nathan Rajlich; Copyright (c) 2015 Calvin Metcalf |
| isarray 1.0.0 | jszip stream shim, ships no license file in its tarball | MIT per its repository |
| esbuild 0.28.2 | bundling only | Copyright (c) 2020 Evan Wallace |

Each package's own terms live in its own repository and tarball.

</details>
