import AppKit
import SwiftUI
import TrackKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
  let store = Store()
  let form = MenuForm()
  private(set) var statusItem: NSStatusItem!
  private(set) var panel: GlassPanel!
  private var tick: Timer?
  private let reminders = Reminders()
  private(set) var hotkey: Hotkey?
  private var dashboardHotkey: Hotkey?
  private var idle: IdleWatcher?
  private var settingsWindow: NSWindow?

  func applicationDidFinishLaunching(_ notification: Notification) {
    statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    if let button = statusItem.button {
      button.target = self
      button.action = #selector(togglePopover)
      button.sendAction(on: [.leftMouseUp])
      button.imagePosition = .imageLeading
      button.font = .monospacedDigitSystemFont(ofSize: NSFont.systemFontSize, weight: .regular)  // no jitter while counting
    }

    panel = GlassPanel(content: MenuView(store: store, form: form))

    reminders.onOpen = { [weak self] in
      guard let self, !self.panel.isVisible else { return }
      self.togglePopover()
    }
    reminders.onStop = { [weak self] at in
      guard let self else { return tr("Track isn't running.") }
      let name = self.store.snapshot.running.map { "\($0.key) \($0.project)" } ?? tr("The timer")
      await self.store.stopTimer(at: at)
      if let message = self.store.message, message.isError { return message.text }
      return at.isEmpty ? tr("%@ stopped.", name) : tr("%@ stopped at %@.", name, at)
    }
    // After a long break with a timer running, the popover opens by itself (without taking focus) and asks.
    idle = IdleWatcher(running: { [weak self] in self?.store.snapshot.running }) { [weak self] prompt in
      guard let self else { return }
      self.store.askAboutIdle(prompt)
      self.showPopover(activate: false)
    }
    idle?.start()
    store.onUpdate = { [weak self] in
      self?.updateLabel()
      self?.reminders.check(self?.store.snapshot.running)
    }
    // The label counts seconds; ticking is local (no process is spawned for it).
    tick = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.updateLabel() }
    }
    updateLabel()
    form.openSettings = { [weak self] in self?.showSettings() }
    hotkey = Hotkey { [weak self] in self?.togglePopover() }
    hotkey?.register()
    form.hotkeyLabel = hotkey?.registered == true ? Hotkey.label : nil
    // The dashboard app (when there is one): a menu item, a shortcut, and it goes down with this app.
    if let app = dashboardApp() {
      form.openDashboard = { [weak self] in self?.openDashboard(app) }
      dashboardHotkey = Hotkey(keyCode: Hotkey.dashboardKeyCode, slot: 2) { [weak self] in self?.openDashboard(app) }
      dashboardHotkey?.register()
      form.dashboardHotkeyLabel = dashboardHotkey?.registered == true ? Hotkey.dashboardLabel : nil
    }
    form.quit = { [weak self] in self?.quit() }
    store.start()
    SelfTest.runIfRequested(self)
  }

  /// Idle: an empty circle. Running: the client's color dot, the elapsed time.
  func updateLabel() {
    guard let button = statusItem.button else { return }
    let revoked = store.syncState == .loginRevoked
    // Hovering says what sync is up to; a revoked login also marks the item itself.
    button.toolTip = Format.sync(store.syncState)
    if let running = store.snapshot.running {
      let elapsed = Format.elapsedMs(since: running.startedAt)
      // Measured: the button centers the image on its box, but the digits sit higher, so lift the dot.
      let lift: CGFloat = 1.5
      button.image = dotImage(hex: running.client?.color, lift: lift)
      button.title = " \(Format.clock(ms: elapsed))" + (running.forgotten ? " !" : "") + (revoked ? " ⚠︎" : "")
    } else {
      let failing = store.binaryMissing || store.message?.isError == true || revoked
      let symbol = failing ? "exclamationmark.circle" : "circle"
      let image = NSImage(systemSymbolName: symbol, accessibilityDescription: "track")
      image?.isTemplate = true  // follows light and dark menu bars
      button.image = image
      button.title = ""
    }
  }

  @objc func togglePopover() {
    if panel.isVisible {
      panel.close()
    } else {
      showPopover(activate: true)
    }
  }

  /// `activate: false` shows it without taking the keyboard focus from the app you are working in.
  func showPopover(activate: Bool) {
    guard !panel.isVisible, let button = statusItem.button else { return }
    form.search = ""
    form.focusTick += 1
    panel.show(below: button, activate: activate)
    Task { await store.refresh() }
  }

  private func dashboardApp() -> URL? {
    DashboardLocator.locate(lookup: { NSWorkspace.shared.urlForApplication(withBundleIdentifier: $0) })
  }

  /// Opens the dashboard app (or brings its window forward: it is a single-instance app).
  func openDashboard(_ app: URL) {
    panel.close()
    let configuration = NSWorkspace.OpenConfiguration()
    configuration.activates = true
    NSWorkspace.shared.openApplication(at: app, configuration: configuration)
  }

  /// "Quit" ends the dashboard too: one app from the person's point of view.
  func quit() {
    for running in NSRunningApplication.runningApplications(withBundleIdentifier: DashboardLocator.bundleIdentifier) {
      running.terminate()
    }
    NSApp.terminate(nil)
  }

  /// The settings window, created on first use. The app has no dock icon, so it has to be activated to come forward.
  func showSettings() {
    panel.close()
    if settingsWindow == nil {
      let window = NSWindow(contentViewController: NSHostingController(rootView: SettingsView(login: form.login, hotkeyLabel: form.hotkeyLabel, dashboardHotkeyLabel: form.dashboardHotkeyLabel)))
      window.title = tr("Track Settings")
      window.styleMask = [.titled, .closable]
      window.isReleasedWhenClosed = false
      window.center()
      settingsWindow = window
    }
    settingsWindow?.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }
}
