#!/bin/bash
# Moo-Previz installer for macOS 13.5 or later (beta). No administrator password needed.
#   curl -fsSL https://raw.githubusercontent.com/vegitaprince/previz-studio/main/install-mac.sh | bash
# What it does:
#   1. Downloads the app from this repository's "mac-beta" release and checks its SHA-256.
#   2. Downloads Node.js from nodejs.org and checks its SHA-256 and code signature.
#   3. Puts both in ~/Moo-Previz (your projects live in its "data" folder and are never touched).
#   4. If ffmpeg is missing, downloads a signed build and checks its SHA-256 (needed only for video export).
#   5. Creates ~/Applications/Moo-Previz.app and starts it.
# Running it again repairs or updates the app. Written for the bash 3.2 that macOS ships with.
set -euo pipefail
fail() { echo "Error: $*" >&2; exit 1; }
sha() { shasum -a 256 "$1" | cut -d' ' -f1; }
get() { curl -fsSL --retry 3 -o "$2" "$1" || fail "Download failed: $1"; }
checked() { get "$1" "$2"; [ "$(sha "$2")" = "$3" ] || fail "Checksum mismatch: $1"; }

main() {
  local feed="${PREVIZ_FEED:-https://github.com/vegitaprince/previz-studio/releases/download/mac-beta/}" root="${PREVIZ_DIR:-$HOME/Moo-Previz}" apps="${PREVIZ_APPS:-$HOME/Applications}" id="com.vegitaprince.moo-previz"
  [ "$(uname -s)" = Darwin ] || fail "This installer is for macOS. On Windows use install.ps1."
  [ "$(id -u)" != 0 ] || fail "Run this without sudo."
  local major minor arch; major=$(sw_vers -productVersion | cut -d. -f1); minor=$(sw_vers -productVersion | cut -d. -f2)
  { [ "$major" -ge 14 ] || { [ "$major" = 13 ] && [ "${minor:-0}" -ge 5 ]; }; } || fail "Moo-Previz needs macOS 13.5 or later."
  if [ "$(uname -m)" = arm64 ] || [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || true)" = 1 ]; then arch=arm64; else arch=x64; fi
  if [ -d "$root" ] && [ ! -f "$root/state.json" ] && [ -n "$(ls -A "$root")" ]; then fail "The folder $root already exists and is not a Moo-Previz install. Nothing was changed. Move it, or set PREVIZ_DIR to another folder and run again."; fi
  local app="$apps/Moo-Previz.app"
  if [ -e "$app" ] && ! grep -q "$id" "$app/Contents/Info.plist" 2>/dev/null; then fail "$app already exists and is a different app. Nothing was changed."; fi
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  json() { plutil -extract "$1" raw -o - "$tmp/latest.json"; }

  echo "[1/5] App"
  get "${feed}latest.json" "$tmp/latest.json"
  local version file; version=$(json version); file=$(json file)
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ && "$file" =~ ^[A-Za-z0-9_.-]+\.zip$ ]] || fail "The release information is not valid."
  checked "$feed$file" "$tmp/app.zip" "$(json sha256)"
  mkdir -p "$tmp/app" "$root/versions" "$root/runtime" "$root/bin"; tar -xf "$tmp/app.zip" -C "$tmp/app"
  local dest="$root/versions/$version"
  if [ ! -f "$dest/server.js" ]; then rm -rf "$dest"; cp -R "$tmp/app" "$dest"; fi

  local nv node="$root/runtime/node"; nv=$(json node.version)
  echo "[2/5] Node.js $nv ($arch)"
  [[ "$nv" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "The release information is not valid."
  if [ "$("$node" -v 2>/dev/null || true)" != "v$nv" ]; then
    local name="node-v$nv-darwin-$arch"
    checked "https://nodejs.org/dist/v$nv/$name.tar.gz" "$tmp/node.tar.gz" "$(json "node.darwin.$arch")"
    tar -xzf "$tmp/node.tar.gz" -C "$tmp" "$name/bin/node" "$name/LICENSE"
    codesign --verify --strict -R='anchor apple generic and certificate leaf[subject.OU] = "HX7739G8FX"' "$tmp/$name/bin/node" || fail "node is not signed by the Node.js Foundation."
    mv -f "$tmp/$name/bin/node" "$node"; cp "$tmp/$name/LICENSE" "$root/runtime/LICENSE"
  fi

  echo "[3/5] Settings"
  cp "$dest/packaging/launch.mjs" "$root/launch.mjs"
  "$node" -e 'const fs=require("fs"),[f,v]=process.argv.slice(1);let o="";try{o=JSON.parse(fs.readFileSync(f,"utf8")).current}catch{}fs.writeFileSync(f,JSON.stringify({current:v,tries:0,...(o&&o!==v?{previous:o}:{})}))' "$root/state.json" "$version"

  echo "[4/5] ffmpeg"
  local ff="" f; for f in "$root/bin/ffmpeg" "$(command -v ffmpeg || true)" /opt/homebrew/bin/ffmpeg /usr/local/bin/ffmpeg; do if [ -n "$f" ] && [ -x "$f" ]; then ff="$f"; break; fi; done
  if [ -z "$ff" ]; then
    local at want; if [ $arch = arm64 ]; then at=arm64/1795207104_9.1; want=1f66e9a690a7f1c9e60b012379f8869c11818d1797f45b21dbb2f2564ba61ae1; else at=amd64/1795212433_9.1; want=35b3d82cccc2c1d644d49d15f5e57eb913a08ef68f798042c90eecec62c51f1e; fi
    if curl -fsSL --retry 3 -o "$tmp/ffmpeg.zip" "https://ffmpeg.martin-riedl.de/download/macos/$at/ffmpeg.zip" && [ "$(sha "$tmp/ffmpeg.zip")" = "$want" ]; then
      mkdir "$tmp/ff"; tar -xf "$tmp/ffmpeg.zip" -C "$tmp/ff"; chmod +x "$tmp/ff/ffmpeg"; mv -f "$tmp/ff/ffmpeg" "$root/bin/ffmpeg"; ff="$root/bin/ffmpeg"
    fi
  fi

  echo "[5/5] App icon"
  rm -rf "$app"; mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"; cp "$dest/packaging/icon.icns" "$app/Contents/Resources/icon.icns"
  cat > "$app/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Moo-Previz</string><key>CFBundleDisplayName</key><string>Moo-Previz</string>
<key>CFBundleIdentifier</key><string>$id</string><key>CFBundleExecutable</key><string>Moo-Previz</string>
<key>CFBundleIconFile</key><string>icon</string><key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string><key>CFBundleVersion</key><string>1</string>
<key>LSMinimumSystemVersion</key><string>13.5</string><key>LSUIElement</key><true/>
</dict></plist>
EOF
  { echo '#!/bin/bash'; printf 'cd %q || exit 1\n' "$root"; echo 'nohup ./runtime/node ./launch.mjs >/dev/null 2>app.log </dev/null &'; } > "$app/Contents/MacOS/Moo-Previz"
  chmod +x "$app/Contents/MacOS/Moo-Previz"; touch "$app"

  local up="not started" i p t
  if [ -z "${PREVIZ_NO_RUN:-}" ]; then
    open "$app" || true; up="not confirmed. Open Moo-Previz from Launchpad or $apps."
    for i in $(seq 1 40); do
      for p in 5180 5181 5182 5183 5184; do t=$(curl -s -m 1 "http://127.0.0.1:$p/api/hello" || true); case "$t" in *'"app":"previz-studio"'*"$root/data"*) up=yes; break 2;; esac; done
      sleep 0.5
    done
  fi
  echo; echo "Moo-Previz $version (macOS beta) is installed."
  echo "  App      : $app"; echo "  Folder   : $root"; echo "  Projects : $root/data/projects"; echo "  Running  : $up"
  if [ -n "$ff" ]; then echo "  ffmpeg   : found"; else echo "  ffmpeg   : missing. Run this installer again, or: brew install ffmpeg"; fi
  if [ ! -d "/Applications/Google Chrome.app" ] && [ ! -d "/Applications/Microsoft Edge.app" ] && [ ! -d "$HOME/Applications/Google Chrome.app" ]; then echo "  Browser  : install Google Chrome for the app window. Without it the app opens in your default browser."; fi
  echo "  AI       : choose Claude, GPT or Gemini in the app. If it is not connected, a button there installs it and opens the sign-in page."
}
main
