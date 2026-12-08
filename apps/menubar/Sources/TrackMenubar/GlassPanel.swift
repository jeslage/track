import AppKit
import SwiftUI

/// The SwiftUI view hosted in the panel; reports when its wanted size changes (a message appears, the search opens).
private final class SizingHostingView<Content: View>: NSHostingView<Content> {
  var onResize: (() -> Void)?

  required init(rootView: Content) {
    super.init(rootView: rootView)
    sizingOptions = [.intrinsicContentSize]
  }

  @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

  override func invalidateIntrinsicContentSize() {
    super.invalidateIntrinsicContentSize()
    DispatchQueue.main.async { [weak self] in self?.onResize?() }
  }
}

/// The menu's window: a borderless panel under the status item whose background is Liquid Glass (macOS 26+; older
/// systems get the popover material), like the system's own menu bar popovers. It replaces `NSPopover`, which keeps
/// its old material whatever the SDK. Closes on a click anywhere else, on Escape and when the app is deactivated.
@MainActor
final class GlassPanel: NSPanel {
  private static let cornerRadius: CGFloat = 20
  private static let gap: CGFloat = 4
  private static let screenMargin: CGFloat = 8

  private let host: SizingHostingView<AnyView>
  private weak var anchor: NSStatusBarButton?
  private var monitors: [Any] = []
  private var observer: NSObjectProtocol?

  /// The size the content wants (the self test reports it).
  var contentSize: NSSize { host.fittingSize }

  init<Content: View>(content: Content) {
    host = SizingHostingView(rootView: AnyView(content))
    super.init(contentRect: .zero, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
    isOpaque = false
    backgroundColor = .clear
    // No window shadow on glass: it is drawn from the window's alpha, so it shows as a dark outline around the rim.
    // The older popover material has no rim of its own, so it keeps one.
    if #available(macOS 26, *) { hasShadow = false } else { hasShadow = true }
    level = .popUpMenu
    isReleasedWhenClosed = false
    collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
    animationBehavior = .utilityWindow

    if #available(macOS 26, *) {
      let glass = NSGlassEffectView()
      glass.cornerRadius = Self.cornerRadius
      glass.contentView = host
      contentView = glass
    } else {
      let material = NSVisualEffectView()
      material.material = .popover
      material.state = .active
      material.wantsLayer = true
      material.layer?.cornerRadius = Self.cornerRadius
      material.layer?.masksToBounds = true
      host.translatesAutoresizingMaskIntoConstraints = false
      material.addSubview(host)
      NSLayoutConstraint.activate([
        host.leadingAnchor.constraint(equalTo: material.leadingAnchor),
        host.trailingAnchor.constraint(equalTo: material.trailingAnchor),
        host.topAnchor.constraint(equalTo: material.topAnchor),
        host.bottomAnchor.constraint(equalTo: material.bottomAnchor),
      ])
      contentView = material
    }
    host.onResize = { [weak self] in self?.fit() }
  }

  override var canBecomeKey: Bool { true }

  override func cancelOperation(_ sender: Any?) { close() }

  /// Shows the panel under the status item. `activate: false` keeps the keyboard focus in the app you are working in.
  func show(below button: NSStatusBarButton, activate: Bool) {
    anchor = button
    fit()
    if activate {
      NSApp.activate(ignoringOtherApps: true)  // so the text fields can take focus
      makeKeyAndOrderFront(nil)
    } else {
      orderFrontRegardless()
    }
    watchForOutsideClicks()
  }

  override func close() {
    for monitor in monitors { NSEvent.removeMonitor(monitor) }
    monitors = []
    if let observer { NotificationCenter.default.removeObserver(observer) }
    observer = nil
    super.close()
  }

  /// Sizes the panel to its content and keeps its top edge under the status item, inside the screen.
  private func fit() {
    guard let button = anchor, let buttonWindow = button.window else { return }
    let size = host.fittingSize
    guard size.width > 0, size.height > 0 else { return }
    let item = buttonWindow.frame
    let visible = (buttonWindow.screen ?? NSScreen.main)?.visibleFrame ?? item
    var x = item.midX - size.width / 2
    x = min(max(x, visible.minX + Self.screenMargin), visible.maxX - size.width - Self.screenMargin)
    let top = item.minY - Self.gap
    setFrame(NSRect(x: x, y: top - size.height, width: size.width, height: size.height), display: true)
    if hasShadow { invalidateShadow() }  // the shadow follows the content's shape; after a resize the old outline would linger
  }

  private func watchForOutsideClicks() {
    guard monitors.isEmpty else { return }
    let clicks: NSEvent.EventTypeMask = [.leftMouseDown, .rightMouseDown, .otherMouseDown]
    // Clicks in other apps.
    if let global = NSEvent.addGlobalMonitorForEvents(matching: clicks, handler: { [weak self] _ in
      MainActor.assumeIsolated { self?.close() }
    }) { monitors.append(global) }
    // Clicks in this app's other windows; the status item itself is left to its own toggle.
    if let local = NSEvent.addLocalMonitorForEvents(matching: clicks, handler: { [weak self] event in
      MainActor.assumeIsolated {
        if let self, event.window !== self, event.window !== self.anchor?.window { self.close() }
      }
      return event
    }) { monitors.append(local) }
    observer = NotificationCenter.default.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { [weak self] _ in
      MainActor.assumeIsolated { if self?.isKeyWindow == true { self?.close() } }
    }
  }
}
