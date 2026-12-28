import Foundation

/// Where the dashboard app (the Electron `Track.app`) is, as seen from the menu bar app. In the combined app the menu
/// bar app is a helper inside it (`Track.app/Contents/Library/LoginItems/Track Menu.app`), so the dashboard is the
/// enclosing `.app`; a menu bar app installed on its own looks the dashboard up by its bundle id.
public enum DashboardLocator {
  /// The bundle id of the dashboard app (`appId` in apps/desktop/electron-builder.yml).
  public static let bundleIdentifier = "com.track.desktop"

  /// The `.app` that contains `bundle` as a login-item helper, if it is one.
  public static func enclosingApp(of bundle: URL) -> URL? {
    // …/Track.app/Contents/Library/LoginItems/Track Menu.app
    let parts = bundle.standardizedFileURL.pathComponents
    guard parts.count >= 5, parts.last?.hasSuffix(".app") == true,
      Array(parts[(parts.count - 4)..<(parts.count - 1)]) == ["Contents", "Library", "LoginItems"],
      parts[parts.count - 5].hasSuffix(".app")
    else { return nil }
    return URL(fileURLWithPath: parts.dropLast(4).joined(separator: "/").replacingOccurrences(of: "//", with: "/"))
  }

  /// `$TRACK_DASHBOARD_APP` (a path, for tests and odd installs), the enclosing app, then the app registered under the
  /// dashboard's bundle id.
  public static func locate(
    bundle: URL = Bundle.main.bundleURL,
    environment: [String: String] = ProcessInfo.processInfo.environment,
    lookup: (String) -> URL? = { _ in nil },
    exists: (URL) -> Bool = { FileManager.default.fileExists(atPath: $0.path) }
  ) -> URL? {
    if let path = environment["TRACK_DASHBOARD_APP"], !path.isEmpty {
      let url = URL(fileURLWithPath: path)
      return exists(url) ? url : nil
    }
    if let outer = enclosingApp(of: bundle), exists(outer) { return outer }
    return lookup(bundleIdentifier)
  }
}
