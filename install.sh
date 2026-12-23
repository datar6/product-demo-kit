#!/usr/bin/env bash
# One command on macOS and Linux:   ./install.sh
# Checks everything the kit needs, installs what is missing (no admin rights needed), and is safe to rerun.
# Options are passed to setup.mjs: --check (report only), --no-skill, --no-models, --force.
set -euo pipefail
cd "$(dirname "$0")"
KIT_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/product-demo-kit"
say() { printf '\n== %s\n' "$*"; }
check_only=0; for a in "$@"; do [ "$a" = --check ] && check_only=1; done

case "$(uname -s)/$(uname -m)" in
  Darwin/arm64)  nos=darwin; narch=arm64; profiles=("$HOME/.zprofile" "$HOME/.bash_profile") ;;
  Linux/x86_64)  nos=linux;  narch=x64;   profiles=("$HOME/.profile" "$HOME/.bashrc") ;;
  Darwin/x86_64) echo "Intel Macs are not supported: PyTorch 2.8 (the voice) has no Intel macOS build."; exit 1 ;;
  *)             echo "Unsupported system: $(uname -s) $(uname -m). Supported: macOS on Apple Silicon, Linux x86-64, Windows x64."; exit 1 ;;
esac

add_path() {   # $1 = directory; add to this session and to future terminals
  export PATH="$1:$PATH"
  for p in "${profiles[@]}"; do
    grep -qsF "$1" "$p" || printf '\n# product-demo-kit\nexport PATH="%s:$PATH"\n' "$1" >> "$p"
  done
}
node_ok() { command -v node >/dev/null && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>20||(a===20&&b>=12)?0:1)'; }

say "Node.js (20.12 or newer)"
[ -x "$KIT_HOME/node/bin/node" ] && ! node_ok && export PATH="$KIT_HOME/node/bin:$PATH"
if node_ok; then echo "found $(node -v)"
elif [ $check_only = 1 ]; then echo "MISSING: Node.js 20.12+"; exit 1
else
  index=$(curl -fsSL https://nodejs.org/dist/index.json)   # read it whole: cutting the download short fails under pipefail
  re='\{"version":"(v[0-9.]+)"[^}]*"lts":"'                  # first release marked LTS (newest first)
  [[ $index =~ $re ]] || { echo "Could not find the latest Node LTS on nodejs.org"; exit 1; }
  ver=${BASH_REMATCH[1]}
  echo "installing Node $ver (latest LTS) into $KIT_HOME/node"
  mkdir -p "$KIT_HOME"; rm -rf "$KIT_HOME/node-$ver-$nos-$narch"
  curl -fsSL "https://nodejs.org/dist/$ver/node-$ver-$nos-$narch.tar.gz" | tar -xz -C "$KIT_HOME"
  ln -sfn "$KIT_HOME/node-$ver-$nos-$narch" "$KIT_HOME/node"
  add_path "$KIT_HOME/node/bin"
  echo "installed $(node -v)"
fi

say "uv (Python manager)"
command -v uv >/dev/null || [ ! -x "$HOME/.local/bin/uv" ] || export PATH="$HOME/.local/bin:$PATH"
if command -v uv >/dev/null; then echo "found $(uv --version)"
elif [ $check_only = 1 ]; then echo "MISSING: uv"; exit 1
else
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

exec node setup.mjs "$@"
