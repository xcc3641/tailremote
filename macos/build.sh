#!/bin/bash
set -eu
cd "$(dirname "$0")"

configuration=${CONFIGURATION:-release}
ui_test=${TAILREMOTE_UI_TEST:-0}
for arg in "$@"; do
    case "$arg" in
        --release) configuration=release ;;
        --debug) configuration=debug ;;
        --ui-test) ui_test=1 ;;
        *)
            echo "Unknown argument: $arg" >&2
            exit 2
            ;;
    esac
done
# Pin the local Mbed TLS build explicitly: SwiftPM caches manifest results and would keep a
# fallback prefix evaluated before tailrtc/scripts/build_mbedtls_min.sh ran.
if [[ -z "${TAILRTC_MBEDTLS_PREFIX:-}" && -f ../tailrtc/.deps/mbedtls-min/lib/libmbedtls.a ]]; then
    export TAILRTC_MBEDTLS_PREFIX="$(cd ../tailrtc/.deps/mbedtls-min && pwd)"
fi
sdk_version=$(xcrun --show-sdk-version)
arch=${ARCH:-$(uname -m)}
build_flags=(
  -Xlinker -platform_version -Xlinker macos -Xlinker 13.0 -Xlinker "$sdk_version"
)
if [[ "$configuration" == "release" ]]; then
    export TAILRTC_DTLS_SERVER_ONLY=1
    build_flags+=(-Xswiftc -DTAILREMOTE_RELEASE_APP -Xswiftc -Osize -Xswiftc -whole-module-optimization -Xswiftc -Xfrontend -Xswiftc -enable-single-module-llvm-emission -Xswiftc -Xfrontend -Xswiftc -disable-reflection-metadata -Xswiftc -Xfrontend -Xswiftc -disable-async-frame-push-pop-metadata -Xswiftc -enforce-exclusivity=unchecked -Xcc -Oz -Xcc -flto=thin -Xcc -ffunction-sections -Xcc -fdata-sections -Xcc -fno-unwind-tables -Xcc -fno-asynchronous-unwind-tables -Xlinker -dead_strip -Xlinker -dead_strip_dylibs -Xlinker -no_exported_symbols -Xlinker -no_function_starts -Xlinker -no_compact_unwind -Xlinker -merge_zero_fill_sections)
    if [[ "$ui_test" == "1" ]]; then
        build_flags+=(-Xswiftc -DTAILREMOTE_UI_TEST)
    fi
    swift_frontend_help="$(swiftc -frontend -help-hidden 2>/dev/null || true)"
    for flag in \
        -internalize-at-link \
        -disable-concrete-type-metadata-mangled-name-accessors \
        -disable-reflection-names \
        -disable-generic-metadata-prespecialization \
        -experimental-hermetic-seal-at-link \
        -disable-preallocated-instantiation-caches \
        -disable-cond-fail-message-annotation \
        -mergeable-traps \
        -disable-async-frame-pointer-all; do
        if grep -Eq -- "(^|[[:space:]])${flag}([[:space:]]|$)" <<< "$swift_frontend_help"; then
            build_flags+=(-Xswiftc -Xfrontend -Xswiftc "$flag")
        fi
    done
    if grep -Eq -- '(^|[[:space:]])-sil-inline-caller-benefit-reduction-factor([[:space:]]|$)' <<< "$swift_frontend_help"; then
        build_flags+=(-Xswiftc -Xfrontend -Xswiftc -sil-inline-caller-benefit-reduction-factor -Xswiftc -Xfrontend -Xswiftc 4)
    fi
    swift_llvm_help="$(swiftc -frontend -Xllvm -help-hidden -parse-stdlib -c - </dev/null 2>&1 || true)"
    if grep -Eq -- '(^|[[:space:]])-{1,2}enable-machine-outliner=' <<< "$swift_llvm_help"; then
        build_flags+=(-Xswiftc -Xllvm -Xswiftc -enable-machine-outliner=never)
    fi
    ld_probe_dir=$(mktemp -d)
    if printf 'int main(void){return 0;}\n' > "$ld_probe_dir/p.c" \
        && xcrun clang -arch "$arch" -flto=thin -c "$ld_probe_dir/p.c" -o "$ld_probe_dir/p.o" 2>/dev/null; then
        if xcrun clang -arch "$arch" -mllvm -enable-machine-outliner=never -c "$ld_probe_dir/p.c" -o "$ld_probe_dir/p_c.o" 2>/dev/null; then
            build_flags+=(-Xcc -mllvm -Xcc -enable-machine-outliner=never)
        fi
        for ld_flag in -objc_relative_method_lists -no_eh_labels; do
            if xcrun clang -arch "$arch" -flto=thin -Wl,"$ld_flag" "$ld_probe_dir/p.o" -o "$ld_probe_dir/p" 2>/dev/null; then
                build_flags+=(-Xlinker "$ld_flag")
            fi
        done
        for mllvm_flag in -enable-machine-outliner=never -inline-threshold=5; do
            if xcrun clang -arch "$arch" -flto=thin -Wl,-mllvm,"$mllvm_flag" "$ld_probe_dir/p.o" -o "$ld_probe_dir/p" 2>/dev/null; then
                build_flags+=(-Xlinker -mllvm -Xlinker "$mllvm_flag")
            fi
        done
    fi
    rm -rf "$ld_probe_dir"
fi
export TAILREMOTE_SKIP_WEBRTC=1
swift build -c "$configuration" --arch "$arch" --product TailRemote "${build_flags[@]}"
products=$(swift build -c "$configuration" --arch "$arch" --show-bin-path)
app="$PWD/.build/TailRemote.app"
# Packaging/Info.plist is the single source of truth for the bundle identifier.
bundle_id=$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" Packaging/Info.plist)
daemon_plist="${bundle_id}.daemon.plist"

rm -rf "$app/Contents/Frameworks"
mkdir -p "$app/Contents/"{MacOS,Resources,Library/LaunchDaemons}
cp Packaging/Info.plist "$app/Contents/Info.plist"
# Self-built: show "<upstream tag>+<MMDD>.<commit>" so the footer says exactly which build is installed.
build_version="$(git describe --tags --abbrev=0 --match 'v[0-9]*' 2>/dev/null | sed 's/^v//')"
build_version="${build_version:-0.0.0}+$(date +%m%d).$(git rev-parse --short HEAD)$(git diff --quiet HEAD -- . ../web 2>/dev/null || echo .dirty)"
/usr/libexec/PlistBuddy -c "Set :CFBundleShortVersionString $build_version" "$app/Contents/Info.plist"
rm -f "$app/Contents/Resources/Assets.car"
cp Packaging/TailRemote.icns "$app/Contents/Resources/"
rm -f "$app/Contents/Library/LaunchDaemons/"*.daemon.plist
cp "Packaging/$daemon_plist" "$app/Contents/Library/LaunchDaemons/"
cp "$products/TailRemote" "$app/Contents/MacOS/"
rsync -a --delete ../web/ "$app/Contents/Resources/Web/"

if [[ "$configuration" == "release" ]]; then
    # Served dynamically (180x180 PNG cached from TailRemote.icns) by Server.swift.
    rm -f "$app/Contents/Resources/Web/icon-180.png"
    python3 ../scripts/minify-web.py "$app/Contents/Resources/Web"
    strip -N "$app/Contents/MacOS/TailRemote"
fi

# Signing identity: SIGN_IDENTITY overrides (use "-" to opt into ad-hoc explicitly).
# Otherwise: first "Developer ID Application", then the "Apple Development" certificate whose
# name ends in "(PREFERRED_SIGN_CERT_ID)". Never fall back to ad-hoc silently: an ad-hoc
# signature changes on every build and drops TCC grants.
# Machine-specific preference lives in macos/signing.local (gitignored), e.g. PREFERRED_SIGN_CERT_ID=ABCDE12345
if [[ -z "${PREFERRED_SIGN_CERT_ID:-}" && -f signing.local ]]; then
    # shellcheck source=/dev/null
    source signing.local
fi
preferred_cert_id=${PREFERRED_SIGN_CERT_ID:-}
if [[ -n "${SIGN_IDENTITY:-}" ]]; then
    identity=$SIGN_IDENTITY
else
    identities=$(security find-identity -v -p codesigning)
    identity=$(awk -F'"' '/"Developer ID Application:/ {print $2; exit}' <<< "$identities")
    if [[ -z "$identity" ]]; then
        identity=$(awk -F'"' -v suffix="($preferred_cert_id)" \
            'index($2, "Apple Development:") == 1 && substr($2, length($2) - length(suffix) + 1) == suffix {print $2; exit}' \
            <<< "$identities")
    fi
    if [[ -z "$identity" ]]; then
        {
            echo "error: no Developer ID Application or Apple Development (...($preferred_cert_id)) identity in the keychain."
            echo "Set SIGN_IDENTITY, or PREFERRED_SIGN_CERT_ID (env or macos/signing.local), to one of:"
            printf '%s\n' "$identities"
            echo "or SIGN_IDENTITY=- to sign ad-hoc on purpose."
        } >&2
        exit 1
    fi
fi
sign_flags=(--force --sign "$identity")
if [[ "${HARDENED_RUNTIME:-0}" == "1" ]]; then
    sign_flags+=(--options runtime --timestamp)
elif [[ "$identity" == "Developer ID Application:"* ]]; then
    sign_flags+=(--options runtime --timestamp=none)
else
    sign_flags+=(--timestamp=none)
fi
codesign "${sign_flags[@]}" "$app"
codesign --verify --deep --strict "$app"
built_id=$(defaults read "$app/Contents/Info" CFBundleIdentifier)
if [[ "$built_id" != "$bundle_id" ]]; then
    echo "error: built CFBundleIdentifier $built_id != $bundle_id" >&2
    exit 1
fi
echo "Signed $bundle_id with: $identity" >&2
# Finder tracks the bundle's modification time when refreshing its icon.
touch "$app"
printf '%s\n' "$app"
