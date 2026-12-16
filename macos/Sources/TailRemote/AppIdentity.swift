import Foundation

/// Single source of truth for bundle/daemon identifiers. Keep in sync with
/// `macos/Packaging/Info.plist` and the `bundle_id` variable in `macos/build.sh`.
enum AppIdentity {
    static let bundleIdentifier = "com.yichenlab.tailremote"
    /// User-visible name; keep the bundle folder/executable as TailRemote(.app) for CLI lookups.
    static let displayName = "TailRemote+"
    static let daemonLabel = bundleIdentifier + ".daemon"
    static let daemonPlistName = daemonLabel + ".plist"

    /// Optional `TailRemoteUpdateManifestURL` in Info.plist. Absent (the default for this
    /// fork) disables the self-updater so upstream releases never replace a self-signed build.
    static let updateManifestURL: URL? = {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "TailRemoteUpdateManifestURL") as? String,
              let url = URL(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)),
              url.scheme == "https" else {
            return nil
        }
        return url
    }()
}
