import Foundation

/// Filters the project list for the search field. Pure, so it is tested like `Format`.
///
/// The query is split on whitespace and every word has to match (AND). A word matches the project key (the
/// shortcode, `MA-1`), the name or the client name. For keys the dash is optional: `ma1` finds `MA-1`, `ma` finds
/// every key of that client, a bare `12` finds `MA-12`. Case and accents don't matter.
public enum ProjectSearch {
  public static func filter(_ projects: [ProjectInfo], query: String) -> [ProjectInfo] {
    let words = fold(query).split(whereSeparator: \.isWhitespace).map(String.init)
    guard let first = words.first else { return projects }
    let matching = projects.enumerated().filter { _, project in words.allSatisfy { matches(project, $0) } }
    // Best match first; within a tier the incoming order (most recently tracked first) stays.
    return matching.sorted { a, b in
      let (ta, tb) = (tier(a.element, first), tier(b.element, first))
      return ta != tb ? ta < tb : a.offset < b.offset
    }.map(\.element)
  }

  static func fold(_ text: String) -> String {
    text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
  }

  private static func compact(_ text: String) -> String { text.replacingOccurrences(of: "-", with: "") }

  /// The part of the key after the last dash: "12" for "MA-12".
  private static func number(of key: String) -> Substring? {
    key.lastIndex(of: "-").map { key[key.index(after: $0)...] }
  }

  private static func keyMatches(_ key: String, _ word: String) -> Bool {
    if key.hasPrefix(word) || compact(key).hasPrefix(compact(word)) { return true }
    if word.allSatisfy(\.isNumber), let number = number(of: key) { return number.hasPrefix(word) }
    return false
  }

  private static func matches(_ project: ProjectInfo, _ word: String) -> Bool {
    keyMatches(fold(project.key), word)
      || fold(project.name).contains(word)
      || fold(project.client?.name ?? "").contains(word)
  }

  /// 0 exact key, 1 key prefix, 2 name (or a word of it) starts with it, 3 anything else.
  private static func tier(_ project: ProjectInfo, _ word: String) -> Int {
    let key = fold(project.key)
    if key == word || compact(key) == compact(word) { return 0 }
    if keyMatches(key, word) { return 1 }
    let name = fold(project.name)
    if name.hasPrefix(word) || name.split(whereSeparator: { !$0.isLetter && !$0.isNumber }).contains(where: { $0.hasPrefix(word) }) {
      return 2
    }
    return 3
  }
}
