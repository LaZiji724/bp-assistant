#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p bin
swiftc native/PhoneCapture.swift -o bin/phone-capture -framework AVFoundation -framework CoreMediaIO -framework Vision -framework CoreImage -Xlinker -sectcreate -Xlinker __TEXT -Xlinker __info_plist -Xlinker native/Info.plist
