#!/bin/bash
# Downloads and stages the free, offline Sherpa-ONNX speech stack (no Ollama required) into src-tauri/local-speech/
# so the packaged EXE / desktop bundle ships with built-in local TTS + STT out of the box:
#   - kokoro-multi-lang-v1_0     (TTS, 53 voices, <100ms local CPU synthesis)
#   - sherpa-onnx-whisper-small  (STT, multilingual int8 Whisper Small)
#   - sherpa-onnx runtime binaries (sherpa-onnx-offline-tts + sherpa-onnx-offline)
#
# Usage: ./sidecar/fetch-local-speech.sh [target-triple]
# Set JARVIS_BUNDLE_LOCAL_SPEECH=1 to download full models (~610 MB); otherwise creates a lightweight manifest folder
# so dev/CI builds stay fast while production EXE builds ship the full offline stack.
set -euo pipefail
cd "$(dirname "$0")/.."
TRIPLE="${1:-$(rustc -vV 2>/dev/null | sed -n 's/^host: //p' || echo x86_64-pc-windows-msvc)}"
OUT="src-tauri/local-speech"
mkdir -p "$OUT/bin"

cat > "$OUT/manifest.json" <<EOF
{
  "tts": "kokoro-multi-lang-v1_0",
  "stt": "sherpa-onnx-whisper-small",
  "runtime": "sherpa-onnx",
  "ollamaRequired": false,
  "bundled": $( [ "${JARVIS_BUNDLE_LOCAL_SPEECH:-0}" = "1" ] && echo true || echo false )
}
EOF

if [ "${JARVIS_BUNDLE_LOCAL_SPEECH:-0}" != "1" ]; then
  echo "fetch-local-speech: JARVIS_BUNDLE_LOCAL_SPEECH!=1; staged manifest only (set JARVIS_BUNDLE_LOCAL_SPEECH=1 to bundle ~610 MB offline models into the EXE)" >&2
  exit 0
fi

SHERPA_VER="${SHERPA_ONNX_VERSION:-v1.11.5}"
fetch_tar() {
  local name="$1" url="$2"
  if [ -d "$OUT/$name" ]; then echo "fetch-local-speech: $name already present" >&2; return 0; fi
  echo "fetch-local-speech: downloading $name" >&2
  local tmp; tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' RETURN
  curl -fsSL --retry 3 -o "$tmp/$name.tar.bz2" "$url"
  tar -xjf "$tmp/$name.tar.bz2" -C "$OUT"
}

fetch_tar "kokoro-multi-lang-v1_0" "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-multi-lang-v1_0.tar.bz2"
fetch_tar "sherpa-onnx-whisper-small" "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-small.tar.bz2"
# Keep only the fast int8 Whisper Small weights (localvoice.mjs uses small-encoder.int8.onnx + small-decoder.int8.onnx);
# removing the unused ~950 MB fp32 copies cuts the installer size in half with zero accuracy or speed loss.
rm -f "$OUT/sherpa-onnx-whisper-small/small-encoder.onnx" "$OUT/sherpa-onnx-whisper-small/small-decoder.onnx"

BIN_URL=""
case "$TRIPLE" in
  x86_64-pc-windows-*) BIN_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/${SHERPA_VER}/sherpa-onnx-${SHERPA_VER}-win-x64-static.tar.bz2" ;;
  aarch64-apple-darwin) BIN_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/${SHERPA_VER}/sherpa-onnx-${SHERPA_VER}-osx-universal2-shared.tar.bz2" ;;
  x86_64-apple-darwin) BIN_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/${SHERPA_VER}/sherpa-onnx-${SHERPA_VER}-osx-universal2-shared.tar.bz2" ;;
  x86_64-unknown-linux-*) BIN_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/${SHERPA_VER}/sherpa-onnx-${SHERPA_VER}-linux-x64-static.tar.bz2" ;;
esac

if [ -n "$BIN_URL" ] && [ ! -f "$OUT/bin/sherpa-onnx-offline-tts" ] && [ ! -f "$OUT/bin/sherpa-onnx-offline-tts.exe" ]; then
  echo "fetch-local-speech: downloading sherpa-onnx runtime ($SHERPA_VER for $TRIPLE)" >&2
  tmp="$(mktemp -d)"
  curl -fsSL --retry 3 -o "$tmp/sherpa.tar.bz2" "$BIN_URL"
  tar -xjf "$tmp/sherpa.tar.bz2" -C "$tmp"
  find "$tmp" -type f \( -name 'sherpa-onnx-offline-tts*' -o -name 'sherpa-onnx-offline' -o -name 'sherpa-onnx-offline.exe' -o -name '*.dll' -o -name '*.dylib' \) -exec cp {} "$OUT/bin/" \;
  rm -rf "$tmp"
fi
echo "fetch-local-speech: ready in $OUT" >&2
