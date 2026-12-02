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
        lines.append("tooltip: \(delegate.statusItem.button?.toolTip ?? "none")")
        delegate.statusItem.button?.performClick(nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
          MainActor.assumeIsolated {
            lines.append("popoverShownAfterClick: \(delegate.popover.isShown)")
            lines.append("popoverSize: \(delegate.popover.contentViewController?.view.fittingSize ?? .zero)")
            try? lines.joined(separator: "\n").write(toFile: path, atomically: true, encoding: .utf8)
            NSApp.terminate(nil)
          }
        }
      }
    }
  }
}
