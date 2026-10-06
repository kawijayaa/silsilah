#!/bin/sh
set -eu

# A named node_modules volume survives image rebuilds. Refresh it when dependencies change.
dependency_hash="$(sha256sum package.json package-lock.json | sha256sum | cut -d ' ' -f 1)"
stamp_file="node_modules/.silsilah-dependencies"
installed_hash=""
if [ -f "$stamp_file" ]; then
  installed_hash="$(cat "$stamp_file")"
fi

if [ "$dependency_hash" != "$installed_hash" ] || [ ! -d node_modules/next ] || [ ! -d node_modules/@tailwindcss/postcss ] || [ ! -f node_modules/react-image-crop/dist/ReactCrop.css ]; then
  echo 'Updating development dependencies from package-lock.json…'
  npm ci --include=dev
  # Turbopack can retain failed module resolution across dependency updates.
  rm -rf .next/dev
  printf '%s\n' "$dependency_hash" > "$stamp_file"
fi

exec npm run dev
