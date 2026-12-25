#!/bin/bash

cd -- "$(dirname "$0")" || exit 1

if ! command -v npm >/dev/null 2>&1 && [ -x "$PWD/.node/bin/npm" ]; then
    export PATH="$PWD/.node/bin:$PATH"
fi

if ! command -v npm >/dev/null 2>&1; then
    echo "Node.js and npm are required to start the development server." >&2
    exit 1
fi

if ! npm run dev -- --open; then
    echo "Failed to start the development server." >&2
    exit 1
fi
