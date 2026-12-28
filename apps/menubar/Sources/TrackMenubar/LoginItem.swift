import Foundation
import Observation
import ServiceManagement
import TrackKit

/// "Launch at login" through `SMAppService`. Only works from a real app bundle, so `available` is false for a bare
/// binary (`swift run`), and the popover hides the toggle there.
@MainActor
@Observable
final class LoginItem {
  private(set) var enabled = false
  /// macOS wants the person to allow it in System Settings > General > Login Items.
  private(set) var needsApproval = false
  private(set) var error: String?

  var available: Bool { Bundle.main.bundleURL.pathExtension == "app" }

  /// In the combined app this is the helper inside `Track.app/Contents/Library/LoginItems`, which is registered as a
  /// login item of its own (the dashboard app is not meant to start at login). Standalone it is the main app.
  private var service: SMAppService {
    if DashboardLocator.enclosingApp(of: Bundle.main.bundleURL) != nil, let id = Bundle.main.bundleIdentifier {
      return SMAppService.loginItem(identifier: id)
    }
    return SMAppService.mainApp
  }

  init() { refresh() }

  func refresh() {
    guard available else { return }
    let status = service.status
    enabled = status == .enabled
    needsApproval = status == .requiresApproval
  }

  func set(_ on: Bool) {
    guard available else { return }
    do {
      if on { try service.register() } else { try service.unregister() }
      error = nil
    } catch {
      self.error = error.localizedDescription
    }
    refresh()
  }
}
