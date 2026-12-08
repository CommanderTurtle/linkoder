#!/usr/bin/env bash
# Rebuilds the vendored WASM in wasm/pkg/ from the 7-Zip release pinned in wasm/VERSION.
# Needs emsdk on PATH (source ~/emsdk/emsdk_env.sh); wasm/Dockerfile builds the same 4.0.10 toolchain.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
version=26.06
emscripten=4.0.10
name="7z${version//./}-src.tar.xz"
url="https://github.com/ip7z/7zip/releases/download/$version/$name"
sha=a4e374c8f864f51df48c2cfd0e1413ec3b2ea030deae852d6a655402ebb61ac4
src=${1:-/tmp/7zsrc-$version}

if [ ! -f "$src/CPP/7zip/Bundles/Alone2/makefile.gcc" ]; then
  [ -f "/tmp/$name" ] || curl -sSLo "/tmp/$name" "$url"
  echo "$sha  /tmp/$name" | sha256sum -c -
  rm -rf "$src" && mkdir -p "$src" && tar -xf "/tmp/$name" -C "$src"
fi
for f in makefile.emcc pre.js post.js; do cp "$here/emcc/$f" "$src/CPP/7zip/Bundles/Alone2/$f"; done
# The only C++ 7-Zip needs for emscripten: no sysinfo() in its libc, so GetRamSize keeps its default.
# -N keeps a rerun on a patched tree quiet; the grep fails the build if a release moves the anchor.
( cd "$src" && { patch -p1 -N --binary -i "$here/emcc/7zz-$version.patch" || true; }
  rm -f CPP/Windows/*.rej; grep -q '__EMSCRIPTEN__' CPP/Windows/System.cpp )
cp "$src/DOC/License.txt" "$here/pkg/License.txt"
cp "$src/DOC/unRarLicense.txt" "$here/pkg/unRarLicense.txt"

# ST_MODE=1 keeps it single-threaded: no pthreads, no SharedArrayBuffer, one file to serve.
# No -Werror: emscripten's own headers warn, and 7-Zip's warnings are not ours to fix.
variant() {
  rm -f "$src/CPP/7zip/Bundles/Alone2/_o/7zz.js" "$src/CPP/7zip/Bundles/Alone2/_o/7zz.wasm"
  emmake make -C "$src/CPP/7zip/Bundles/Alone2" -f makefile.emcc -j"$(nproc)" \
    ST_MODE=1 CFLAGS_WARN_WALL=-Wall \
    "LDFLAGS_EMCC=$(cat "$here/emcc/ldflags-$1.txt")" \
    'LDFLAGS=$(LDFLAGS_STATIC) $(LDFLAGS_EMCC)'
  cp "$src/CPP/7zip/Bundles/Alone2/_o/7zz.js"   "$here/pkg/7zz.$1.js"
  cp "$src/CPP/7zip/Bundles/Alone2/_o/7zz.wasm" "$here/pkg/7zz.wasm"
  chmod 644 "$here/pkg/7zz.$1.js" "$here/pkg/7zz.wasm"
}
variant es6
variant umd
( cd "$here/pkg" && sha256sum 7zz.wasm 7zz.es6.js 7zz.umd.js )
