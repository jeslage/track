import SwiftUI
import TrackKit

/// The settings window: launch at login, and the global shortcut for reference. Opened from the popover's footer
/// (⌘,). Settings that live in the CLI's environment (`TRACK_IDLE_MINUTES`, `TRACK_FORGOTTEN_HOURS`) stay there.
struct SettingsView: View {
  let login: LoginItem
  /// The global shortcut, or nil when another app already owns it.
  let hotkeyLabel: String?
  /// The shortcut that opens the dashboard app, when there is one.
  let dashboardHotkeyLabel: String?

  var body: some View {
    Form {
      Section("General") {
        Toggle(
          "Launch Track at login",
          isOn: Binding(get: { login.enabled }, set: { login.set($0) })
        )
        .disabled(!login.available)
        if !login.available {
          Text("Only available when Track runs as an app (Track.app).").font(.caption).foregroundStyle(.secondary)
        }
        if login.needsApproval {
          Text("macOS needs your approval: allow Track in System Settings > General > Login Items.")
            .font(.caption).foregroundStyle(.orange)
        }
        if let error = login.error { Text(error).font(.caption).foregroundStyle(.red) }
      }
      Section("Shortcut") {
        LabeledContent("Open Track from anywhere") {
          if let hotkeyLabel {
            Text(hotkeyLabel).font(.body.monospaced())
          } else {
            Text("In use by another app").foregroundStyle(.secondary)
          }
        }
        if let dashboardHotkeyLabel {
          LabeledContent("Open the dashboard from anywhere") { Text(dashboardHotkeyLabel).font(.body.monospaced()) }
        }
        LabeledContent("Pick a project in the list", value: "⌘1 – ⌘9, ⌘0")
      }
      Section {
        LabeledContent("Version", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "dev")
      }
    }
    .formStyle(.grouped)
    .frame(width: 400)
    .fixedSize(horizontal: false, vertical: true)
    .onAppear { login.refresh() }
  }
}
