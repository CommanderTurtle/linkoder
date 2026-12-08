# Toolchain for wasm/build.sh on a host without emsdk:
#   docker build -t 7zz-wasm wasm
#   docker run --rm -v "$PWD:/linkoder" -w /linkoder 7zz-wasm
FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates curl git make build-essential \
      python3 patch xz-utils \
 && rm -rf /var/lib/apt/lists/*
RUN git clone https://github.com/emscripten-core/emsdk.git /emsdk \
 && cd /emsdk && git checkout 4.0.10 && ./emsdk install 4.0.10 && ./emsdk activate --system 4.0.10
ENV EMSDK=/emsdk
ENV PATH=/emsdk:/emsdk/upstream/emscripten:/emsdk/node/22.16.0_64bit/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
CMD ["bash", "wasm/build.sh"]
