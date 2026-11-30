#!/usr/bin/env python3
"""visage.py : les visages sur des images (Apple Vision, la même détection que la brique zooms), pour reconnaître une
face caméra arrivée dans la Galerie (Galerie d'abord, studio de Yoan).

Usage : visage.py --video <vidéo> <image.jpg> [<image.jpg> ...]   (--video n'est lu que pour le journal)
Sortie JSON : { "images": [{ "image": "<nom>", "visages": [{ "l": 0.31, "h": 0.17, "x": 0.35, "y": 0.42 }] }] }
l, h : largeur et hauteur du visage en part de l'image ; x, y : coin en bas à gauche (repère de Vision).
Dépendances : /usr/bin/python3 avec pyobjc (Quartz, Vision)."""
import json, sys


def visages(chemin):
    import Quartz, Vision
    from Foundation import NSURL
    src = Quartz.CGImageSourceCreateWithURL(NSURL.fileURLWithPath_(chemin), None)
    if src is None: return []
    cg = Quartz.CGImageSourceCreateImageAtIndex(src, 0, None)
    if cg is None: return []
    req = Vision.VNDetectFaceRectanglesRequest.alloc().init()
    h = Vision.VNImageRequestHandler.alloc().initWithCGImage_options_(cg, {})
    ok, _ = h.performRequests_error_([req], None)
    if not ok or not req.results(): return []
    r = []
    for o in req.results():
        bb = o.boundingBox()
        r.append(dict(l=round(bb.size.width, 4), h=round(bb.size.height, 4), x=round(bb.origin.x, 4), y=round(bb.origin.y, 4)))
    return r


def main():
    a = sys.argv[1:]
    if len(a) >= 2 and a[0] == "--video": a = a[2:]
    print(json.dumps(dict(images=[dict(image=p.rsplit("/", 1)[-1], visages=visages(p)) for p in a])))


if __name__ == "__main__":
    main()
