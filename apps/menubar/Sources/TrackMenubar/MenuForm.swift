import Foundation
import Observation
import SwiftUI

/// What the popover remembers between redraws: the text fields, the "when did you stop?" question and the row under
/// the pointer. This is `@State` in spirit, but on macOS 27 `@State` is a compiler macro whose plugin only ships with
/// Xcode, and this app has to build with the Command Line Tools alone. `@Observable` (whose plugin is part of the
/// Command Line Tools) does the same job.
@MainActor
@Observable
final class MenuForm {
  let login = LoginItem()
  /// Opens the settings window (set by the app delegate).
  var openSettings: (() -> Void)?
  /// The global shortcut, once it is registered (nil when another app owns it).
  var hotkeyLabel: String?
  /// Opens the dashboard app; set only when there is one (the combined app, or one registered on this Mac).
  var openDashboard: (() -> Void)?
  /// Quits this app and the dashboard.
  var quit: (() -> Void)?
  var dashboardHotkeyLabel: String?
  /// The project search field.
  var search = ""
  /// Bumped each time the popover opens, so the search field can take focus.
  var focusTick = 0
  /// Set while the person is asked when work really ended (a forgotten timer).
  var askingStopTime = false
  var stopTime = ""
  /// The project row the pointer is over (its key), if any.
  var hoveredKey: String?
  /// The footer action the pointer is over ("dashboard", "settings", "quit"), if any.
  var hoveredAction: String?

  /// A two-way binding to one of the text fields, for `TextField`.
  func binding(_ keyPath: ReferenceWritableKeyPath<MenuForm, String>) -> Binding<String> {
    Binding(get: { self[keyPath: keyPath] }, set: { self[keyPath: keyPath] = $0 })
  }

  /// The pointer entered or left a row. Leaving only clears the highlight if it is still that row's.
  func hover(_ key: String, _ inside: Bool) {
    if inside { hoveredKey = key } else if hoveredKey == key { hoveredKey = nil }
  }

  /// Same for the footer actions.
  func hoverAction(_ name: String, _ inside: Bool) {
    if inside { hoveredAction = name } else if hoveredAction == name { hoveredAction = nil }
  }
}
