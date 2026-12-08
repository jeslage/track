import Foundation
import Observation
import ServiceManagement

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

  init() { refresh() }

  func refresh() {
    guard available else { return }
    let status = SMAppService.mainApp.status
    enabled = status == .enabled
    needsApproval = status == .requiresApproval
  }

  func set(_ on: Bool) {
    guard available else { return }
    do {
      if on { try SMAppService.mainApp.register() } else { try SMAppService.mainApp.unregister() }
      error = nil
    } catch {
      self.error = error.localizedDescription
    }
    refresh()
  }
}
