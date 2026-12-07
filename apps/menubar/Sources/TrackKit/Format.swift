import Foundation

public enum Format {
  /// A running clock: "03:20" under an hour, "1:05:09" from one hour on.
  public static func clock(ms: Int) -> String {
    let total = max(0, ms) / 1000
    let (hours, minutes, seconds) = (total / 3600, total / 60 % 60, total % 60)
    return hours > 0 ? "\(hours):" + String(format: "%02d:%02d", minutes, seconds) : String(format: "%02d:%02d", minutes, seconds)
  }

  /// Same style as `track status`: "<1m", "45m", "1h 30m".
  public static func long(ms: Int) -> String {
    let minutes = max(0, ms) / 60_000
    if ms <= 0 { return tr("0m") }
    if minutes < 1 { return tr("<1m") }
    let hours = minutes / 60
    return hours > 0 ? tr("%lldh %02lldm", hours, minutes % 60) : tr("%lldm", minutes)
  }

  /// "just now", "5m ago", "3h ago", "2d ago": the same words as `track status`.
  public static func ago(since date: Date, now: Date = Date()) -> String {
    let minutes = max(0, Int(now.timeIntervalSince(date) / 60))
    if minutes < 1 { return tr("just now") }
    if minutes < 60 { return tr("%lldm ago", minutes) }
    if minutes < 60 * 24 { return tr("%lldh ago", minutes / 60) }
    return tr("%lldd ago", minutes / 60 / 24)
  }

  /// One line about sync for the popover and the tooltip; nil when sync isn't set up (nothing to say).
  public static func sync(_ state: SyncState, now: Date = Date()) -> String? {
    switch state {
    case .notLinked: return nil
    case .loginRevoked: return tr("Your login was revoked. Run `track login` in a terminal.")
    case .pending(let count): return count == 1 ? tr("1 change waiting to sync") : tr("%lld changes waiting to sync", count)
    case .upToDate(let last): return last.map { tr("Synced %@", ago(since: $0, now: now)) } ?? tr("Synced")
    }
  }

  /// "#f97316" → (r, g, b) in 0...1; nil for anything that isn't a 6 digit hex color.
  public static func rgb(hex: String?) -> (r: Double, g: Double, b: Double)? {
    guard var text = hex?.trimmingCharacters(in: .whitespaces) else { return nil }
    if text.hasPrefix("#") { text.removeFirst() }
    guard text.count == 6, let value = UInt32(text, radix: 16) else { return nil }
    return (Double((value >> 16) & 0xFF) / 255, Double((value >> 8) & 0xFF) / 255, Double(value & 0xFF) / 255)
  }

  /// Elapsed milliseconds right now, from the start time, so the UI can tick without calling the CLI.
  public static func elapsedMs(since start: Date, now: Date = Date()) -> Int {
    max(0, Int(now.timeIntervalSince(start) * 1000))
  }
}
