#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT_DIR/app"
ENGINE_DIR="$ROOT_DIR/engine"
INSTALL_DIR="$HOME/.local/opt/vectra"
BIN_DIR="$HOME/.local/bin"
APPS_DIR="$HOME/.local/share/applications"
ICONS_DIR="$HOME/.local/share/icons/hicolor"

echo "==> Ensuring release engine binary is built..."
if [[ ! -x "$ENGINE_DIR/target/release/pdc-engine" ]]; then
  cargo build --release --manifest-path "$ENGINE_DIR/Cargo.toml"
fi

echo "==> Building frontend bundle..."
npm --prefix "$APP_DIR" run build

echo "==> Installing Vectra desktop runtime to $INSTALL_DIR..."
rm -rf "$INSTALL_DIR"
mkdir -p "$INSTALL_DIR"
cp -a "$APP_DIR/node_modules/electron/dist/." "$INSTALL_DIR/"
mv "$INSTALL_DIR/electron" "$INSTALL_DIR/vectra"
rm -f "$INSTALL_DIR/resources/default_app.asar"

mkdir -p "$INSTALL_DIR/resources/app"
cp "$APP_DIR/package.json" "$INSTALL_DIR/resources/app/package.json"
cp -a "$APP_DIR/electron" "$INSTALL_DIR/resources/app/electron"
cp -a "$APP_DIR/dist" "$INSTALL_DIR/resources/app/dist"
cp "$ENGINE_DIR/target/release/pdc-engine" "$INSTALL_DIR/resources/pdc-engine"
chmod +x "$INSTALL_DIR/resources/pdc-engine"

echo "==> Installing application icons..."
for size in 16x16 32x32 48x48 64x64 128x128 256x256 512x512; do
  if [[ -f "$APP_DIR/build/icons/${size}.png" ]]; then
    mkdir -p "$ICONS_DIR/${size}/apps"
    cp "$APP_DIR/build/icons/${size}.png" "$ICONS_DIR/${size}/apps/vectra.png"
  fi
done
if [[ -f "$ROOT_DIR/flatpak/icons/vectra-icon.svg" ]]; then
  mkdir -p "$ICONS_DIR/scalable/apps"
  cp "$ROOT_DIR/flatpak/icons/vectra-icon.svg" "$ICONS_DIR/scalable/apps/vectra.svg"
fi

echo "==> Creating launcher and .desktop entry..."
mkdir -p "$BIN_DIR" "$APPS_DIR"
cat > "$BIN_DIR/vectra" <<EOF
#!/usr/bin/env bash
exec "$INSTALL_DIR/vectra" "\$@"
EOF
chmod +x "$BIN_DIR/vectra"

cat > "$APPS_DIR/vectra.desktop" <<EOF
[Desktop Entry]
Name=Vectra
Comment=CPU vs GPU Benchmarking Studio for Parallel & Distributed Computing
Exec=$INSTALL_DIR/vectra %u
Terminal=false
Type=Application
Categories=Development;Science;System;Utility;
Keywords=benchmark;cpu;gpu;parallel;distributed;computing;pdc;flops;throughput;
StartupWMClass=Vectra
Icon=vectra
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "$ICONS_DIR" || true
fi

echo "==> Vectra desktop app installed successfully!"
