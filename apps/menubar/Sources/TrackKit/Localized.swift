import Foundation

/// Looks a string up in the app bundle's `Localizable.strings` (`Resources/<lang>.lproj`, copied into the .app by
/// `scripts/build-app.sh`) and fills in the arguments. The English text is the key, so a missing table or entry
/// (a bare binary, the unit tests, a language without a file) reads as English. SwiftUI literals (`Text("…")`) are
/// looked up by the same keys on their own; this is for strings built in code.
public func tr(_ key: String, _ arguments: CVarArg...) -> String {
  let format = Bundle.main.localizedString(forKey: key, value: key, table: nil)
  return arguments.isEmpty ? format : String(format: format, locale: Locale.current, arguments: arguments)
}
