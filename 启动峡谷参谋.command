#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -x bin/phone-capture ] || [ native/PhoneCapture.swift -nt bin/phone-capture ]; then
  echo '正在编译 iPhone 采集模块…'
  ./scripts/build-capture.sh
fi
if curl -fsS http://127.0.0.1:5174/api/config >/dev/null 2>&1; then
  open http://127.0.0.1:5174
  exit 0
fi
./scripts/run-local.sh &
bp_server_pid=$!
trap 'kill "$bp_server_pid" 2>/dev/null || true' EXIT INT TERM
sleep 1
open http://127.0.0.1:5174
wait "$bp_server_pid"
