#!/bin/bash
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"
echo "Starting Looplayer Expo server on port 8086..."
exec ./node_modules/.bin/expo start --lan --port 8086
