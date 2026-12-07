import Foundation
import TrackKit
import UserNotifications

/// A macOS notification when a timer turns "forgotten" (`$TRACK_FORGOTTEN_HOURS`, decided by the CLI). Clicking it
/// opens the popover, which already asks for the real end time. Needs the app bundle: a bare binary has no
/// notification center, so everything here is a no-op there.
@MainActor
final class Reminders: NSObject, UNUserNotificationCenterDelegate {
  private static let key = "forgottenReminder.lastNotified"
  private var reminder: ForgottenReminder
  private var asked = false
  /// Called when the notification is clicked.
  var onOpen: (() -> Void)?
  /// "Stop now" and "Stop at…": stops the timer (`at` is what was typed, empty = now) and says what happened.
  var onStop: ((String) async -> String)?

  private static let category = "forgotten-timer"
  private static let stopNow = "stop-now"
  private static let stopAt = "stop-at"

  private var center: UNUserNotificationCenter? {
    Bundle.main.bundleIdentifier == nil || Bundle.main.bundleURL.pathExtension != "app"
      ? nil : UNUserNotificationCenter.current()
  }

  override init() {
    let saved = UserDefaults.standard.object(forKey: Self.key) as? Date
    reminder = ForgottenReminder(lastNotified: saved)
    super.init()
    center?.delegate = self
    center?.setNotificationCategories([
      UNNotificationCategory(
        identifier: Self.category,
        actions: [
          UNNotificationAction(identifier: Self.stopNow, title: tr("Stop now"), options: []),
          UNTextInputNotificationAction(
            identifier: Self.stopAt, title: tr("Stop at…"), options: [], textInputButtonTitle: tr("Stop"),
            textInputPlaceholder: tr("When did you stop? e.g. 17:30")),
        ], intentIdentifiers: [], options: [])
    ])
  }

  func check(_ running: RunningTimer?) {
    guard let center, reminder.shouldRemind(for: running), let running else { return }
    UserDefaults.standard.set(reminder.lastNotified, forKey: Self.key)
    center.requestAuthorization(options: [.alert, .sound]) { granted, _ in
      guard granted else { return }
      let content = UNMutableNotificationContent()
      content.title = ForgottenReminder.title(for: running)
      content.body = ForgottenReminder.body(for: running)
      content.sound = .default
      content.categoryIdentifier = Self.category
      content.interruptionLevel = .timeSensitive
      center.add(UNNotificationRequest(identifier: "forgotten-\(running.startedAt.timeIntervalSince1970)", content: content, trigger: nil))
    }
  }

  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
  ) async {
    let action = response.actionIdentifier
    let typed = (response as? UNTextInputNotificationResponse)?.userText ?? ""
    switch action {
    case Self.stopNow, Self.stopAt:
      let text = await MainActor.run { [weak self] in self?.onStop }
      guard let text else { return }
      let outcome = await text(action == Self.stopAt ? typed.trimmingCharacters(in: .whitespaces) : "")
      let content = UNMutableNotificationContent()
      content.title = "Track"
      content.body = outcome
      try? await center.add(UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil))
    default:
      await MainActor.run { onOpen?() }
    }
  }

  /// Show it even while the popover has the focus.
  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification
  ) async -> UNNotificationPresentationOptions {
    [.banner, .sound]
  }
}
