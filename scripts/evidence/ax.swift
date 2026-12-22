// Evidence only (#1475). ax <pid> dump | press <label> [seconds]: drives an app through the macOS accessibility API.
import ApplicationServices
import Foundation

let pid = pid_t(CommandLine.arguments[1])!
let command = CommandLine.arguments[2]
let app = AXUIElementCreateApplication(pid)
AXUIElementSetAttributeValue(app, "AXManualAccessibility" as CFString, kCFBooleanTrue)
AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)

func attribute(_ element: AXUIElement, _ name: String) -> AnyObject? {
  var value: AnyObject?
  return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}
func label(_ element: AXUIElement) -> String {
  for name in ["AXTitle", "AXDescription", "AXValue"] {
    if let text = attribute(element, name) as? String, !text.isEmpty { return text }
  }
  return ""
}
func walk(_ element: AXUIElement, _ depth: Int, _ visit: (AXUIElement, String, String, Int) -> Bool) -> Bool {
  if depth > 60 { return false }
  if visit(element, attribute(element, "AXRole") as? String ?? "", label(element), depth) { return true }
  for child in attribute(element, "AXChildren") as? [AXUIElement] ?? [] where walk(child, depth + 1, visit) { return true }
  return false
}

if command == "dump" {
  print("trusted: \(AXIsProcessTrusted())")
  _ = walk(app, 0) { _, role, text, _ in
    if !text.isEmpty { print("\(role) | \(text.prefix(90))") }
    return false
  }
  exit(0)
}
let wanted = CommandLine.arguments[3]
let end = Date().addingTimeInterval(Double(CommandLine.arguments.count > 4 ? CommandLine.arguments[4] : "20")!)
while Date() < end {
  let pressed = walk(app, 0) { element, role, text, _ in
    guard role == "AXButton", text.trimmingCharacters(in: .whitespaces) == wanted else { return false }
    let result = AXUIElementPerformAction(element, kAXPressAction as CFString)
    print("pressed \(wanted): \(result.rawValue)")
    return true
  }
  if pressed { exit(0) }
  usleep(500_000)
}
print("not found: \(wanted)")
exit(1)
