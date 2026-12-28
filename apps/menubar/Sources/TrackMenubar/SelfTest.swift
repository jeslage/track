import AppKit
import Foundation

/// `TRACK_SELFTEST=<file>`: after launch, writes what the menu bar item shows and whether a click opens the
/// popover, then quits. Lets the item be checked on a machine where nobody can look at the menu bar.
@MainActor
enum SelfTest {
  static func runIfRequested(_ delegate: AppDelegate) {
    guard let path = ProcessInfo.processInfo.environment["TRACK_SELFTEST"], !path.isEmpty else { return }
    DispatchQueue.main.asyncAfter(deadline: .now() + 4) {
      MainActor.assumeIsolated {
        var lines = ["title: \(delegate.statusItem.button?.title ?? "<no button>")"]
        lines.append("hasImage: \(delegate.statusItem.button?.image != nil)")
        lines.append("running: \(delegate.store.snapshot.running?.key ?? "none")")
        lines.append("message: \(delegate.store.message?.text ?? "none")")
        lines.append("projects: \(delegate.store.projects.count)")
        lines.append("profile: \(delegate.store.profile ?? "default")")
        lines.append("sync: \(delegate.store.syncState)")
        lines.append("hotkey: \(delegate.form.hotkeyLabel ?? "not registered")")
        lines.append("dashboardApp: \(delegate.form.openDashboard == nil ? "none" : "found")")
        lines.append("dashboardHotkey: \(delegate.form.dashboardHotkeyLabel ?? "not registered")")
        lines.append("tooltip: \(delegate.statusItem.button?.toolTip ?? "none")")
        delegate.statusItem.button?.performClick(nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
          MainActor.assumeIsolated {
            lines.append("popoverShownAfterClick: \(delegate.panel.isVisible)")
            lines.append("popoverSize: \(delegate.panel.contentSize)")
            // The global shortcut toggles it: the handler is exercised with the event the system would send.
            delegate.hotkey?.simulatePress()
          }
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) {
          MainActor.assumeIsolated {
            lines.append("popoverShownAfterHotkey (expect false, it toggles): \(delegate.panel.isVisible)")
            try? lines.joined(separator: "\n").write(toFile: path, atomically: true, encoding: .utf8)
            NSApp.terminate(nil)
          }
        }
      }
    }
  }
}
