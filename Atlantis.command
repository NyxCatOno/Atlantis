#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ ! -f dist/index.html ]]; then
  npm run build
fi
echo "Atlantis
Keep this window open while exploring. Press Control + C to stop."
exec ./node_modules/.bin/vite preview --host 127.0.0.1 --port 4186 --open
