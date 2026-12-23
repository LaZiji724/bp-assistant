#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
bp_python=''
for candidate in /usr/local/bin/python3 /opt/homebrew/bin/python3 python3; do
  if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c 'import cv2,numpy' >/dev/null 2>&1; then
    bp_python="$candidate"
    break
  fi
done
if [ -z "$bp_python" ]; then
  bp_python=python3
  echo '提示：头像识别依赖 OpenCV 和 NumPy，当前仅启用文字识别。'
fi
exec "$bp_python" local/server.py
