import Foundation
import Testing

@testable import TrackKit

// Fixtures are real CLI output (see apps/cli/test/json.test.ts for the shapes the CLI guarantees).
let statusRunning = """
  {"running":{"key":"MA-1","project":"Feedback","description":null,"startedAt":"2026-11-25T08:14:26.132Z",\
  "elapsedMs":1313770,"forgotten":false,"client":{"name":"MA for animals","color":"#f97316"}},"todayMs":1313770}
  """
let statusIdle = #"{"running":null,"todayMs":0}"#

@Test func decodesRunningStatus() throws {
  let status = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(statusRunning.utf8))
  #expect(status.running?.key == "MA-1")
  #expect(status.running?.description == nil)
  #expect(status.running?.client?.color == "#f97316")
  #expect(status.todayMs == 1_313_770)
  #expect(status.running?.startedAt.timeIntervalSince1970 == 1_795_594_466.132)
}

@Test func decodesIdleStatusAndToleratesMissingRunning() throws {
  let idle = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(statusIdle.utf8))
  #expect(idle.running == nil)
  // older CLI versions left the key out entirely when idle
  let legacy = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(#"{"todayMs":5}"#.utf8))
  #expect(legacy.running == nil)
}

@Test func decodesActionResultAndProjects() throws {
  let json = """
    {"running":null,"todayMs":60000,"stopped":{"key":"INT-2","project":"Beta","durationMs":60000,"discarded":false},"extra":1}
    """
  let result = try TrackDecoding.decoder().decode(ActionResult.self, from: Data(json.utf8))
  #expect(result.stopped?.project == "Beta")
  #expect(result.snapshot.running == nil)

  let list = #"[{"key":"INT-2","name":"Beta","client":null,"archived":false}]"#
  let projects = try TrackDecoding.decoder().decode([ProjectInfo].self, from: Data(list.utf8))
  #expect(projects.first?.id == "INT-2")
}

@Test func cliErrorsBecomeMessages() throws {
  let client = TrackClient(binary: URL(fileURLWithPath: "/bin/echo"))
  let failure = TrackClient.Output(stdout: Data(#"{"error":"Nothing is being tracked."}"#.utf8), stderr: Data(), exitCode: 1)
  #expect(throws: TrackClientError.cli("Nothing is being tracked.")) { try client.decode(StatusSnapshot.self, from: failure) }
  let garbage = TrackClient.Output(stdout: Data("oops".utf8), stderr: Data("boom".utf8), exitCode: 1)
  #expect(throws: TrackClientError.badOutput("boom")) { try client.decode(StatusSnapshot.self, from: garbage) }
}

@Test func runsABinaryAndHandlesFailures() async throws {
  let sh = TrackClient(binary: URL(fileURLWithPath: "/bin/sh"))
  let output = try await sh.run(["-c", #"printf '{"running":null,"todayMs":7}'"#])
  #expect(try sh.decode(StatusSnapshot.self, from: output).todayMs == 7)

  await #expect(throws: TrackClientError.notFound) {
    try await TrackClient(binary: URL(fileURLWithPath: "/nonexistent/track")).status()
  }
  var slow = TrackClient(binary: URL(fileURLWithPath: "/bin/sleep"))
  slow.timeout = 0.3
  await #expect(throws: TrackClientError.timeout) { try await slow.run(["5"]) }
}

@Test func locatesTheBinary() {
  let found = TrackClient.locate(
    environment: ["TRACK_BIN": "/custom/track", "PATH": "/a:/b"], home: "/home/x",
    isExecutable: { $0 == "/custom/track" || $0 == "/b/track" })
  #expect(found?.path == "/custom/track")
  let viaPath = TrackClient.locate(environment: ["PATH": "/a:/b"], home: "/home/x", isExecutable: { $0 == "/b/track" })
  #expect(viaPath?.path == "/b/track")
  #expect(TrackClient.locate(environment: [:], home: "/home/x", isExecutable: { _ in false }) == nil)
}

@Test func formatsDurations() {
  #expect(Format.clock(ms: 0) == "00:00")
  #expect(Format.clock(ms: 200_000) == "03:20")
  #expect(Format.clock(ms: 3_599_999) == "59:59")
  #expect(Format.clock(ms: 3_600_000) == "1:00:00")
  #expect(Format.clock(ms: 3_909_999) == "1:05:09")
  #expect(Format.clock(ms: -5) == "00:00")
  #expect(Format.long(ms: 90 * 60_000) == "1h 30m")
  #expect(Format.long(ms: 45 * 60_000) == "45m")
  #expect(Format.elapsedMs(since: Date(timeIntervalSinceNow: -90)) >= 90_000)
}

@Test func parsesHexColors() {
  #expect(Format.rgb(hex: "#ff0000")?.r == 1)
  #expect(Format.rgb(hex: "00ff00")?.g == 1)
  #expect(Format.rgb(hex: "#fff") == nil)
  #expect(Format.rgb(hex: nil) == nil)
}

@Test func databasePathFollowsTrackDb() {
  #expect(DatabaseWatcher.databasePath(environment: ["TRACK_DB": "/tmp/x.db"]) == "/tmp/x.db")
  #expect(DatabaseWatcher.databasePath(environment: ["XDG_DATA_HOME": "/xdg"]) == "/xdg/track/track.db")
  #expect(DatabaseWatcher.databasePath(environment: [:]).hasSuffix("/.local/share/track/track.db"))
}

@Test func watcherFiresWhenTheDatabaseFileChanges() async throws {
  let dir = FileManager.default.temporaryDirectory.appendingPathComponent("track-watch-\(UUID().uuidString)")
  try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
  let db = dir.appendingPathComponent("t.db")
  try Data("a".utf8).write(to: db)

  let counter = Counter()
  let watcher = DatabaseWatcher(path: db.path, debounce: 0.05) { counter.increment() }
  watcher.start()
  try await Task.sleep(nanoseconds: 200_000_000)
  let handle = try FileHandle(forWritingTo: db)
  try handle.seekToEnd()
  try handle.write(contentsOf: Data("b".utf8))
  try handle.close()
  try await Task.sleep(nanoseconds: 600_000_000)
  watcher.stop()
  #expect(counter.value >= 1)
}

final class Counter: @unchecked Sendable {
  private let lock = NSLock()
  private var count = 0
  func increment() { lock.lock(); count += 1; lock.unlock() }
  var value: Int { lock.lock(); defer { lock.unlock() }; return count }
}

// MARK: - Sync

let statusSynced = """
  {"sync":{"linked":true,"lastSyncedAt":"2026-11-27T10:21:00.000Z","pending":0,"authFailed":false},"running":null,"todayMs":0}
  """

@Test func decodesSyncStatus() throws {
  let status = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(statusSynced.utf8))
  #expect(status.sync == SyncInfo(linked: true, lastSyncedAt: Date(timeIntervalSince1970: 1_795_774_860), pending: 0))
  #expect(status.syncState == .upToDate(lastSyncedAt: Date(timeIntervalSince1970: 1_795_774_860)))
}

@Test func olderCLIsHaveNoSyncOrOnlyPartOfIt() throws {
  // no sync field at all (before sync existed): nothing to show
  let none = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(statusIdle.utf8))
  #expect(none.sync == nil)
  #expect(none.syncState == .notLinked)
  // a CLI from before `authFailed` existed: it counts as false
  let partial = #"{"running":null,"todayMs":0,"sync":{"linked":true,"lastSyncedAt":null,"pending":3}}"#
  let status = try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(partial.utf8))
  #expect(status.sync?.authFailed == false)
  #expect(status.syncState == .pending(3))
}

@Test func theMostImportantSyncStateWins() {
  let last = Date(timeIntervalSince1970: 1_795_774_860)
  #expect(SyncInfo(linked: true, lastSyncedAt: last, pending: 5, authFailed: true).state == .loginRevoked)  // over pending
  #expect(SyncInfo(linked: false, lastSyncedAt: nil, pending: 5, authFailed: true).state == .loginRevoked)  // even when unlinked
  #expect(SyncInfo(linked: false, lastSyncedAt: nil, pending: 9).state == .notLinked)  // pending means nothing then
  #expect(SyncInfo(linked: true, lastSyncedAt: last, pending: 2).state == .pending(2))
  #expect(SyncInfo(linked: true, lastSyncedAt: last, pending: 0).state == .upToDate(lastSyncedAt: last))
}

@Test func statusNamesTheProfileOnlyWhenItIsNotTheDefault() throws {
  let named = #"{"running":null,"todayMs":0,"profile":"work"}"#
  #expect(try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(named.utf8)).profile == "work")
  let null = #"{"running":null,"todayMs":0,"profile":null}"#
  #expect(try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(null.utf8)).profile == nil)
  // a CLI from before profiles has no field at all
  #expect(try TrackDecoding.decoder().decode(StatusSnapshot.self, from: Data(statusIdle.utf8)).profile == nil)
}

@Test func profileShowTellsWhereTheDatabaseIs() throws {
  let json = #"{"name":"work","db":"/d/work/track.db","config":"/c/work/server.json"}"#
  let info = try TrackDecoding.decoder().decode(ProfileInfo.self, from: Data(json.utf8))
  #expect(info == ProfileInfo(name: "work", db: "/d/work/track.db", config: "/c/work/server.json"))
}

@Test func actionResultsCarrySyncToo() throws {
  let json = #"{"sync":{"linked":true,"lastSyncedAt":null,"pending":1,"authFailed":true},"running":null,"todayMs":0}"#
  let result = try TrackDecoding.decoder().decode(ActionResult.self, from: Data(json.utf8))
  #expect(result.snapshot.syncState == .loginRevoked)
}

@Test func syncIsDescribedInWords() {
  let now = Date(timeIntervalSince1970: 1_795_774_860 + 5 * 60)
  let last = Date(timeIntervalSince1970: 1_795_774_860)
  #expect(Format.sync(.notLinked) == nil)  // nothing set up, nothing to say
  #expect(Format.sync(.upToDate(lastSyncedAt: last), now: now) == "Synced 5m ago")
  #expect(Format.sync(.upToDate(lastSyncedAt: nil)) == "Synced")
  #expect(Format.sync(.pending(1)) == "1 change waiting to sync")
  #expect(Format.sync(.pending(4)) == "4 changes waiting to sync")
  #expect(Format.sync(.loginRevoked)?.contains("track login") == true)
}

@Test func agoUsesTheCLIsWords() {
  let t = Date(timeIntervalSince1970: 1_795_774_860)
  #expect(Format.ago(since: t, now: t.addingTimeInterval(20)) == "just now")
  #expect(Format.ago(since: t, now: t.addingTimeInterval(5 * 60)) == "5m ago")
  #expect(Format.ago(since: t, now: t.addingTimeInterval(3 * 3600)) == "3h ago")
  #expect(Format.ago(since: t, now: t.addingTimeInterval(2 * 86_400)) == "2d ago")
  #expect(Format.ago(since: t, now: t.addingTimeInterval(-60)) == "just now")  // a clock a bit off never says "-1m ago"
}

private func timer(startedAt: Date, forgotten: Bool) -> RunningTimer {
  RunningTimer(key: "MA-1", project: "Feedback", description: nil, startedAt: startedAt, elapsedMs: 0, forgotten: forgotten, client: nil)
}

@Test func remindsOncePerForgottenTimer() {
  var reminder = ForgottenReminder()
  let first = Date(timeIntervalSince1970: 1_000)
  let second = Date(timeIntervalSince1970: 2_000)
  let results = [
    reminder.shouldRemind(for: nil),
    reminder.shouldRemind(for: timer(startedAt: first, forgotten: false)),
    reminder.shouldRemind(for: timer(startedAt: first, forgotten: true)),
    reminder.shouldRemind(for: timer(startedAt: first, forgotten: true)),
    // a different timer that is forgotten too is a new reminder
    reminder.shouldRemind(for: timer(startedAt: second, forgotten: true)),
  ]
  #expect(results == [false, false, true, false, true])
  // a restored state (app relaunch) doesn't repeat it
  var restored = ForgottenReminder(lastNotified: reminder.lastNotified)
  let again = restored.shouldRemind(for: timer(startedAt: second, forgotten: true))
  #expect(!again)
}

@Test func reminderTextNamesTheTimer() {
  let start = Date(timeIntervalSince1970: 0)
  let running = timer(startedAt: start, forgotten: true)
  #expect(ForgottenReminder.title(for: running) == "MA-1 Feedback is still running")
  #expect(ForgottenReminder.body(for: running, now: Date(timeIntervalSince1970: 12 * 3600 + 300)).contains("12h 05m"))
}

private func project(_ key: String, _ name: String, client: String? = nil) -> ProjectInfo {
  ProjectInfo(key: key, name: name, client: client.map { ClientInfo(name: $0, color: nil) }, archived: false)
}

private let searchable = [
  project("MA-1", "Feedback", client: "MA for animals"),
  project("MA-12", "Café redesign", client: "MA for animals"),
  project("INT-3", "Admin"),
  project("ACME-2", "Maintenance", client: "Acme"),
]

private func keys(_ query: String) -> [String] { ProjectSearch.filter(searchable, query: query).map(\.key) }

@Test func searchMatchesTheShortcode() {
  #expect(keys("ma-1") == ["MA-1", "MA-12"])  // exact key first, then the longer one
  #expect(keys("ma1") == ["MA-1", "MA-12"])  // the dash is optional
  #expect(keys("ma12") == ["MA-12"])
  #expect(keys("12") == ["MA-12"])  // a bare number matches the key's number
  #expect(keys("INT") == ["INT-3", "ACME-2"])  // the key first, then "Maintenance" which merely contains it
}

@Test func searchMatchesNameAndClientIgnoringCaseAndAccents() {
  #expect(keys("CAFE") == ["MA-12"])
  #expect(keys("animals") == ["MA-1", "MA-12"])
  #expect(keys("feed ma") == ["MA-1"])  // every word has to match
  #expect(keys("nothing").isEmpty)
}

@Test func searchRanksKeyPrefixBeforeNameMatches() {
  // "ma": the keys MA-1 and MA-12 start with it, "Maintenance" starts with it, ACME-2 only contains it in the client
  #expect(keys("ma") == ["MA-1", "MA-12", "ACME-2"])
  #expect(keys("  ") == searchable.map(\.key))  // blank query: unchanged
}

// Idle detection ----------------------------------------------------------------------------------------------

private let t0 = Date(timeIntervalSince1970: 1_000_000)
private func at(_ minutes: Double) -> Date { t0.addingTimeInterval(minutes * 60) }

@Test func idleThresholdComesFromTheEnvironment() {
  #expect(IdleMonitor.threshold(environment: [:]) == 600)
  #expect(IdleMonitor.threshold(environment: ["TRACK_IDLE_MINUTES": "5"]) == 300)
  #expect(IdleMonitor.threshold(environment: ["TRACK_IDLE_MINUTES": "0"]) == 0)
  #expect(IdleMonitor.threshold(environment: ["TRACK_IDLE_MINUTES": "soon"]) == 600)
  #expect(IdleMonitor.threshold(environment: ["TRACK_IDLE_MINUTES": "-3"]) == 600)
}

@Test func asksAboutALongBreakOnceTheyAreBack() {
  var monitor = IdleMonitor(threshold: 600)
  let running = timer(startedAt: at(-60), forgotten: false)
  // working, then no input from minute 0 on
  let polls = [
    monitor.observe(now: at(0), idleSeconds: 2, running: running),
    monitor.observe(now: at(11), idleSeconds: 11 * 60, running: running),  // away since minute 0
    monitor.observe(now: at(25), idleSeconds: 25 * 60, running: running),
  ]
  #expect(polls.allSatisfy { $0 == nil })
  // back at minute 30, a second after the first input
  let prompt = monitor.observe(now: at(30), idleSeconds: 1, running: running)
  #expect(prompt?.awaySince == at(0).addingTimeInterval(0))
  #expect(prompt?.returnedAt == at(30).addingTimeInterval(-1))
  #expect(prompt?.timerStartedAt == running.startedAt)
  // asked once only
  #expect(monitor.observe(now: at(31), idleSeconds: 1, running: running) == nil)
}

@Test func shortBreaksAndOtherTimersAreLeftAlone() {
  var monitor = IdleMonitor(threshold: 600)
  let running = timer(startedAt: at(-60), forgotten: false)
  // 5 minutes without input never reaches the threshold
  #expect(monitor.observe(now: at(5), idleSeconds: 300, running: running) == nil)
  #expect(monitor.observe(now: at(6), idleSeconds: 1, running: running) == nil)
  // away while no timer runs, then one is started: nothing to ask
  #expect(monitor.observe(now: at(20), idleSeconds: 1200, running: nil) == nil)
  #expect(monitor.observe(now: at(21), idleSeconds: 1, running: running) == nil)
  // a timer that started during the break (CLI, another device) has no idle time in it
  #expect(monitor.observe(now: at(50), idleSeconds: 1200, running: running) == nil)
  #expect(monitor.observe(now: at(60), idleSeconds: 1, running: timer(startedAt: at(55), forgotten: false)) == nil)
}

@Test func aForgottenTimerAsksItsOwnQuestionAndIdleDetectionCanBeOff() {
  var monitor = IdleMonitor(threshold: 600)
  let forgotten = timer(startedAt: at(-900), forgotten: true)
  #expect(monitor.observe(now: at(20), idleSeconds: 1200, running: forgotten) == nil)
  #expect(monitor.observe(now: at(21), idleSeconds: 1, running: forgotten) == nil)

  var off = IdleMonitor(threshold: 0)
  let running = timer(startedAt: at(-60), forgotten: false)
  #expect(off.observe(now: at(20), idleSeconds: 1200, running: running) == nil)
  #expect(off.observe(now: at(21), idleSeconds: 1, running: running) == nil)
}

@Test func sleepCountsAsABreakFromTheLastInput() {
  var monitor = IdleMonitor(threshold: 600)
  let running = timer(startedAt: at(-60), forgotten: false)
  // typing until minute 0, lid closed at minute 1; the poll timer doesn't run while asleep
  monitor.noteSleep(now: at(1), idleSeconds: 60)
  // awake again at minute 90, input resets the counter
  let prompt = monitor.observe(now: at(90), idleSeconds: 3, running: running)
  #expect(prompt?.awaySince == at(0))
  #expect((prompt?.duration ?? 0) > 80 * 60)
  // a short nap isn't asked about
  var nap = IdleMonitor(threshold: 600)
  nap.noteSleep(now: at(1), idleSeconds: 0)
  #expect(nap.observe(now: at(4), idleSeconds: 2, running: running) == nil)
}

// Translations (Resources/<lang>.lproj/Localizable.strings): the English text is the key, so a value must keep its
// placeholders, and a missing language never breaks a string.
private func placeholders(_ text: String) -> [String] {
  let pattern = try! NSRegularExpression(pattern: "%(?:\\d+\\$)?0?\\d*(?:@|lld|d)")
  let range = NSRange(text.startIndex..., in: text)
  return pattern.matches(in: text, range: range).map { String(text[Range($0.range, in: text)!]) }.sorted()
}

@Test func germanStringsKeepTheirPlaceholders() throws {
  let url = URL(fileURLWithPath: #filePath)
    .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    .appendingPathComponent("Resources/de.lproj/Localizable.strings")
  let table = try #require(NSDictionary(contentsOf: url) as? [String: String])
  #expect(table.count > 40)
  for (key, value) in table {
    #expect(!value.isEmpty, "empty translation for \(key)")
    #expect(placeholders(key) == placeholders(value), "placeholders differ in \(key)")
  }
}

@Test func untranslatedStringsReadAsEnglish() {
  // Under `swift test` the main bundle has no tables, which is the same as a language without a file.
  #expect(tr("Synced %@", "5m ago") == "Synced 5m ago")
  #expect(tr("%lldh %02lldm", 1, 5) == "1h 05m")
}

@Test func dashboardIsTheAppAroundTheHelper() {
  let helper = URL(fileURLWithPath: "/Applications/Track.app/Contents/Library/LoginItems/Track Menu.app")
  #expect(DashboardLocator.enclosingApp(of: helper)?.path == "/Applications/Track.app")
  #expect(DashboardLocator.locate(bundle: helper, environment: [:], exists: { _ in true })?.path == "/Applications/Track.app")
  // a menu bar app installed on its own has no enclosing app
  let alone = URL(fileURLWithPath: "/Applications/Track.app")
  #expect(DashboardLocator.enclosingApp(of: alone) == nil)
  #expect(DashboardLocator.enclosingApp(of: URL(fileURLWithPath: "/Applications/Other.app/Contents/MacOS/Track Menu.app")) == nil)
}

@Test func dashboardFallsBackToTheBundleIdAndHonorsTheEnvironment() {
  let alone = URL(fileURLWithPath: "/Applications/Track.app")
  let registered = URL(fileURLWithPath: "/Users/me/Apps/Track.app")
  #expect(DashboardLocator.locate(bundle: alone, environment: [:], lookup: { $0 == "com.track.desktop" ? registered : nil }) == registered)
  #expect(DashboardLocator.locate(bundle: alone, environment: [:]) == nil)
  let override = DashboardLocator.locate(bundle: alone, environment: ["TRACK_DASHBOARD_APP": "/x/Track.app"], exists: { _ in true })
  #expect(override?.path == "/x/Track.app")
  #expect(DashboardLocator.locate(bundle: alone, environment: ["TRACK_DASHBOARD_APP": "/x/Track.app"], exists: { _ in false }) == nil)
}
