import Foundation
import Observation
import TrackKit

/// App state. Every change goes through the `track` CLI; the store never computes durations except to tick the display.
@MainActor
@Observable
final class Store {
  private(set) var snapshot = StatusSnapshot(running: nil, todayMs: 0)
  private(set) var projects: [ProjectInfo] = []
  private(set) var busy = false
  private(set) var binaryMissing = false
  /// Sync, as of the last status: a revoked login, changes waiting, or all good.
  var syncState: SyncState { snapshot.syncState }
  /// A failure from the CLI or a note such as "too short, discarded"; cleared by the next successful action.
  private(set) var message: Message?

  struct Message: Equatable {
    let text: String
    let isError: Bool
  }

  /// Called after every change the menu bar item has to show (status, errors).
  @ObservationIgnored var onUpdate: (() -> Void)?
  private var client: TrackClient?
  private var watcher: DatabaseWatcher?
  private var fallback: Timer?
  private var started = false

  func start() {
    guard !started else { return }
    started = true
    let watcher = DatabaseWatcher { [weak self] in Task { @MainActor in await self?.refresh() } }
    watcher.start()
    self.watcher = watcher
    // Fallback in case a file event is missed (e.g. the db directory was replaced).
    fallback = Timer.scheduledTimer(withTimeInterval: 15, repeats: true) { [weak self] _ in
      Task { @MainActor in await self?.refresh() }
    }
    Task { await refresh() }
  }

  /// Status plus the project list, unless an action is running (it refreshes when done).
  func refresh() async {
    guard !busy, let client = locate() else { return onUpdate?() ?? () }
    defer { onUpdate?() }
    do {
      snapshot = try await client.status()
      projects = try await client.projects().filter { !$0.archived }
      if message?.isError == true { message = nil }
    } catch {
      message = Message(text: error.localizedDescription, isError: true)
    }
  }

  func startTimer(project: String, description: String) async {
    let switching = snapshot.running != nil
    await act { client in
      switching
        ? try await client.switchTo(project: project, description: description)
        : try await client.start(project: project, description: description)
    }
  }

  /// `at` is what the person typed ("17:30", empty = now); the CLI validates it.
  func stopTimer(at: String = "") async {
    await act { client in try await client.stop(at: at) }
  }

  private func act(_ work: (TrackClient) async throws -> ActionResult) async {
    guard !busy, let client = locate() else { return onUpdate?() ?? () }
    busy = true
    defer {
      busy = false
      onUpdate?()
    }
    do {
      let result = try await work(client)
      snapshot = result.snapshot
      message = result.stopped.flatMap { stopped in
        stopped.discarded ? Message(text: "\(stopped.key) was too short to keep, discarded.", isError: false) : nil
      }
      projects = (try? await client.projects().filter { !$0.archived }) ?? projects
    } catch {
      message = Message(text: error.localizedDescription, isError: true)
    }
  }

  private func locate() -> TrackClient? {
    if let client { return client }
    guard let url = TrackClient.locate() else {
      binaryMissing = true
      return nil
    }
    binaryMissing = false
    client = TrackClient(binary: url)
    return client
  }
}
