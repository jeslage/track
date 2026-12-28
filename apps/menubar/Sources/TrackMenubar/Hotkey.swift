import Carbon.HIToolbox
import Foundation

/// A system-wide shortcut that opens (or closes) the popover from any app. Carbon's `RegisterEventHotKey` needs no
/// permission (unlike a key event tap, which asks for Accessibility) and works in an app without a window.
@MainActor
final class Hotkey {
  /// Command + Shift + Space. It needs a modifier besides Option (macOS 15 stopped delivering Option-only and
  /// Option+Shift-only hotkeys), and ⌘⇧Space is unused by default.
  static let keyCode = UInt32(kVK_Space)
  static let modifiers = UInt32(cmdKey | shiftKey)
  static let label = "⌘⇧Space"
  /// Command + Shift + D opens the dashboard app (only registered when there is one to open).
  static let dashboardKeyCode = UInt32(kVK_ANSI_D)
  static let dashboardLabel = "⌘⇧D"

  private var ref: EventHotKeyRef?
  private var handler: EventHandlerRef?
  private let action: () -> Void
  private let code: UInt32
  fileprivate let slot: UInt32

  /// `registered` is false when another app already owns the combination.
  private(set) var registered = false

  init(keyCode: UInt32 = UInt32(kVK_Space), slot: UInt32 = 1, action: @escaping () -> Void) {
    self.code = keyCode
    self.slot = slot
    self.action = action
  }

  func register() {
    guard ref == nil else { return }
    var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
    let context = Unmanaged.passUnretained(self).toOpaque()
    InstallEventHandler(
      GetApplicationEventTarget(),
      { _, event, context in
        guard let context, let event else { return noErr }
        let hotkey = Unmanaged<Hotkey>.fromOpaque(context).takeUnretainedValue()
        // Every Hotkey listens on the app's one event target: only act on our own combination.
        var pressed = EventHotKeyID()
        GetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), nil, MemoryLayout<EventHotKeyID>.size, nil, &pressed)
        guard pressed.id == hotkey.slot else { return OSStatus(eventNotHandledErr) }  // let the other Hotkey see it
        DispatchQueue.main.async { MainActor.assumeIsolated { hotkey.action() } }
        return noErr
      }, 1, &spec, context, &handler)
    let id = EventHotKeyID(signature: OSType(0x7472_6B21), id: slot)  // trk!
    let status = RegisterEventHotKey(code, Self.modifiers, id, GetApplicationEventTarget(), 0, &ref)
    registered = status == noErr
  }

  /// Sends the event the system sends for the shortcut, so the self-test can check the handler without a key press.
  func simulatePress() {
    var event: EventRef?
    guard CreateEvent(nil, OSType(kEventClassKeyboard), UInt32(kEventHotKeyPressed), 0, 0, &event) == noErr, let event else { return }
    var id = EventHotKeyID(signature: OSType(0x7472_6B21), id: slot)
    SetEventParameter(event, EventParamName(kEventParamDirectObject), EventParamType(typeEventHotKeyID), MemoryLayout<EventHotKeyID>.size, &id)
    SendEventToEventTarget(event, GetApplicationEventTarget())
    ReleaseEvent(event)
  }

  func unregister() {
    if let ref { UnregisterEventHotKey(ref) }
    if let handler { RemoveEventHandler(handler) }
    ref = nil
    handler = nil
    registered = false
  }
}
