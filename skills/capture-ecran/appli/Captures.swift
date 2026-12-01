// Captures du studio : petite appli sans fenêtre qui prend la capture d'une fenêtre du Mac pour le monteur.
// Appli à part, lancée par LaunchServices (open), parce que macOS accorde l'« enregistrement de l'écran » à une appli :
// le serveur du studio (node, lancé par launchd) ne peut ni le demander ni le recevoir proprement. Le réglage reste
// valable tant que ce programme ne change pas (signature ad hoc) : ne le reconstruire que si c'est nécessaire.
// Elle n'écrit que le fichier demandé et n'envoie rien. ScreenCaptureKit capture une fenêtre même cachée par une autre.
//   Captures --reponse <fichier.json> etat | demander | fenetres | fenetre <id> <sortie.png>
import AppKit
import CoreGraphics
import ScreenCaptureKit

var args = Array(CommandLine.arguments.dropFirst())
var reponse: String? = nil
if let i = args.firstIndex(of: "--reponse"), i + 1 < args.count { reponse = args[i + 1]; args.removeSubrange(i...(i + 1)) }

func rendre(_ o: [String: Any]) -> Never {
  let d = (try? JSONSerialization.data(withJSONObject: o, options: [.sortedKeys])) ?? Data("{}".utf8)
  if let r = reponse { try? d.write(to: URL(fileURLWithPath: r), options: .atomic) } else { FileHandle.standardOutput.write(d) }
  exit(0)
}

@available(macOS 14.0, *)
func fenetres() async throws -> [SCWindow] {
  let c = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: false)
  return c.windows.filter { $0.windowLayer == 0 && $0.frame.width >= 200 && $0.frame.height >= 150 && $0.owningApplication != nil }
}

@available(macOS 14.0, *)
func agir() async {
  do {
    switch args.first ?? "etat" {
    case "etat": rendre(["autorise": CGPreflightScreenCaptureAccess()])
    case "demander": rendre(["autorise": CGPreflightScreenCaptureAccess() || CGRequestScreenCaptureAccess()])
    case "fenetres":
      if !CGPreflightScreenCaptureAccess() { rendre(["erreur": "PERMISSION"]) }
      let l = try await fenetres().map { w -> [String: Any] in
        ["id": Int(w.windowID), "appli": w.owningApplication?.applicationName ?? "", "identifiant": w.owningApplication?.bundleIdentifier ?? "",
         "pid": Int(w.owningApplication?.processID ?? 0), "titre": w.title ?? "", "visible": w.isOnScreen,
         "largeur": Int(w.frame.width), "hauteur": Int(w.frame.height)]
      }
      rendre(["fenetres": l])
    case "fenetre":
      if !CGPreflightScreenCaptureAccess() { rendre(["erreur": "PERMISSION"]) }
      guard args.count >= 3, let id = UInt32(args[1]) else { rendre(["erreur": "USAGE"]) }
      guard let w = try await fenetres().first(where: { $0.windowID == id }) else { rendre(["erreur": "FENETRE_PERDUE"]) }
      let f = SCContentFilter(desktopIndependentWindow: w)
      let k = CGFloat(max(2, f.pointPixelScale))
      let cfg = SCStreamConfiguration()
      cfg.width = Int(w.frame.width * k); cfg.height = Int(w.frame.height * k)
      cfg.showsCursor = false; cfg.ignoreShadowsSingleWindow = true; cfg.captureResolution = .best
      let img = try await SCScreenshotManager.captureImage(contentFilter: f, configuration: cfg)
      guard let png = NSBitmapImageRep(cgImage: img).representation(using: .png, properties: [:]) else { rendre(["erreur": "IMAGE"]) }
      try png.write(to: URL(fileURLWithPath: args[2]), options: .atomic)
      rendre(["fichier": args[2], "largeur": img.width, "hauteur": img.height])
    default: rendre(["erreur": "USAGE"])
    }
  } catch { rendre(["erreur": "CAPTURE", "detail": "\(error.localizedDescription)"]) }
}

// Sans boucle d'événements, ScreenCaptureKit et la demande d'autorisation ne répondent pas.
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
if #available(macOS 14.0, *) { Task { await agir() } } else { rendre(["erreur": "MACOS"]) }
DispatchQueue.main.asyncAfter(deadline: .now() + 25) { rendre(["erreur": "DELAI"]) }
app.run()
