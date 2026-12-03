"""Demander à iCloud Drive un fichier pas encore sur le Mac (studio de Yoan, 03/12/2026).

  /usr/bin/python3 icloud.py telecharger <chemin>...   -> une ligne par fichier : DEMANDE <chemin> | ERREUR <chemin> <raison>
  /usr/bin/python3 icloud.py etat <chemin>...          -> une ligne JSON par fichier (téléchargé, en cours, envoyé)
  /usr/bin/python3 icloud.py evincer <chemin>...       -> (essais seulement) retire la copie du Mac, le fichier reste dans iCloud

« brctl download » n'existe plus sur macOS 15 : c'est la demande de NSFileManager (startDownloadingUbiquitousItemAtURL),
la même que le Finder quand on clique sur le nuage. Rien n'est lu ni déplacé ici ; la demande rend la main tout de suite,
le téléchargement se fait en fond et le studio voit le fichier arriver au passage suivant.
Dépendances : /usr/bin/python3 avec pyobjc (Foundation), comme visage.py."""
import json, sys


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ("telecharger", "etat", "evincer"):
        print("usage : icloud.py telecharger|etat|evincer <chemin>...", file=sys.stderr)
        return 2
    from Foundation import NSURL, NSFileManager
    fm = NSFileManager.defaultManager()
    code = 0
    for c in sys.argv[2:]:
        u = NSURL.fileURLWithPath_(c)
        if sys.argv[1] == "etat":
            cles = ["NSURLIsUbiquitousItemKey", "NSURLUbiquitousItemDownloadingStatusKey", "NSURLUbiquitousItemIsDownloadingKey",
                    "NSURLUbiquitousItemIsUploadedKey"]
            d, err = u.resourceValuesForKeys_error_(cles, None)
            d = d or {}
            statut = str(d.get("NSURLUbiquitousItemDownloadingStatusKey") or "")
            print(json.dumps({"chemin": c, "icloud": bool(d.get("NSURLIsUbiquitousItemKey")),
                              "sur_le_mac": statut.endswith("StatusCurrent") or statut.endswith("StatusDownloaded"),
                              "telechargement": bool(d.get("NSURLUbiquitousItemIsDownloadingKey")),
                              "envoye": bool(d.get("NSURLUbiquitousItemIsUploadedKey")), "statut": statut}, ensure_ascii=False))
            continue
        if sys.argv[1] == "telecharger":
            ok, err = fm.startDownloadingUbiquitousItemAtURL_error_(u, None)
        else:
            ok, err = fm.evictUbiquitousItemAtURL_error_(u, None)
        if ok:
            print(("DEMANDE " if sys.argv[1] == "telecharger" else "EVINCE ") + c)
        else:
            code = 1
            print("ERREUR %s %s" % (c, (str(err.localizedDescription()) if err else "inconnue").replace("\n", " ")[:200]))
    return code


if __name__ == "__main__":
    sys.exit(main())
