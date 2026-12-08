import Foundation

/// Decides when to nudge about a forgotten timer: once per timer, the first time the CLI reports it as forgotten.
/// A timer is identified by its start time, so stopping and starting again (or switching) re-arms the reminder.
/// Pure: the caller keeps `lastNotified` (persisted, so relaunching the app doesn't repeat a reminder).
public struct ForgottenReminder: Equatable, Sendable {
  public private(set) var lastNotified: Date?

  public init(lastNotified: Date? = nil) {
    self.lastNotified = lastNotified
  }

  /// True exactly once for a forgotten timer; records it. False when idle, not forgotten or already reminded.
  public mutating func shouldRemind(for running: RunningTimer?) -> Bool {
    guard let running, running.forgotten, running.startedAt != lastNotified else { return false }
    lastNotified = running.startedAt
    return true
  }

  /// "MA-1 Feedback" / "MA-1 Feedback: writing tests", the way the popover names a timer.
  public static func title(for running: RunningTimer) -> String {
    tr("%@ %@ is still running", running.key, running.project)
  }

  public static func body(for running: RunningTimer, now: Date = Date()) -> String {
    let elapsed = Format.long(ms: Format.elapsedMs(since: running.startedAt, now: now))
    return tr("Running for %@. Stop it and say when work really ended.", elapsed)
  }
}
