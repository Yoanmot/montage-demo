#!/usr/bin/env python3
"""Fabrique le raccourci iOS « Envoyer au studio » et le signe (shortcuts sign --mode anyone).

Lancé depuis son icône (écran d'accueil ou appli Raccourcis), il ouvre le sélecteur de Raccourcis (vidéos et
photos, plusieurs à la fois) : pour chaque fichier, demande une URL d'envoi
au Worker du client (POST /envoi, code d'envoi en en-tête), puis envoie le fichier par PUT directement
dans le stockage en ligne, et le signale fini (POST /fini : le billet prend la taille réelle). Affiche « Envoyé au studio » avec les noms, ou l'erreur en français.

Jamais par le menu Partager de Photos : Photos y remet au raccourci une copie convertie (H.264, environ deux
fois moins de débit, HDR perdu), alors que le sélecteur de Raccourcis donne l'original (essai du 21/12/2026 sur
IMG_8189 : 18,5 Mo H.264 9,6 Mb/s par Partager, 41,7 Mo HEVC 21,7 Mb/s par le sélecteur).

Le code d'envoi est une question d'import : le fichier générique n'en contient aucun.
Avec --code-depuis <r2.env>, la question est pré-remplie avec ENVOI_CODE (fichier personnel du client,
à garder hors de tout dépôt : il porte le code).

Usage :
  fabriquer.py --worker https://... --sortie "Envoyer au studio.shortcut" [--code-depuis r2.env] [--sans-signature]
"""
import argparse
import os
import plistlib
import subprocess
import sys
import tempfile
import uuid

OBJ = "￼"


def u():
    return str(uuid.uuid4()).upper()


def texte(*morceaux):
    """Chaîne avec variables : morceaux = str ou dict d'attachement."""
    s, attach = "", {}
    for m in morceaux:
        if isinstance(m, str):
            s += m
        else:
            attach[f"{{{len(s)}, 1}}"] = m
            s += OBJ
    val = {"string": s}
    if attach:
        val["attachmentsByRange"] = attach
    return {"Value": val, "WFSerializationType": "WFTextTokenString"}


def var(nom):
    return {"Type": "Variable", "VariableName": nom}


def sortie(uuid_, nom):
    return {"Type": "ActionOutput", "OutputUUID": uuid_, "OutputName": nom}


def piece(a):
    return {"Value": a, "WFSerializationType": "WFTextTokenAttachment"}


def dico(paires):
    return {
        "Value": {
            "WFDictionaryFieldValueItems": [
                {"WFItemType": 0, "WFKey": texte(k), "WFValue": v} for k, v in paires
            ]
        },
        "WFSerializationType": "WFDictionaryFieldValue",
    }


def action(ident, **params):
    return {"WFWorkflowActionIdentifier": f"is.workflow.actions.{ident}", "WFWorkflowActionParameters": params}


def condition(groupe, mode, **params):
    return action("conditional", GroupingIdentifier=groupe, WFControlFlowMode=mode, **params)


def construire(worker, code_defaut=""):
    worker = worker.rstrip("/")
    A = {k: u() for k in ("code", "choix", "nom", "ext", "taille", "rep", "err", "url", "id", "type", "put", "putx", "nomtxt", "nb")}
    boucle, g_vide, g_err, g_put = u(), u(), u(), u()
    actions = [
        # 0 : le code d'envoi (question d'import)
        action("gettext", UUID=A["code"], WFTextActionText=code_defaut),
        action("setvariable", WFVariableName="Code", WFInput=piece(sortie(A["code"], "Texte"))),
        condition(g_vide, 0, WFCondition=101, WFInput={"Type": "Variable", "Variable": piece(var("Code"))}),
        action("showresult", Text=texte("Pas de code d'envoi dans ce raccourci. Réinstalle-le avec le code donné par le studio.")),
        action("exit"),
        condition(g_vide, 2),
        action("selectphoto", UUID=A["choix"], WFSelectMultiplePhotos=True),
        action("notification", WFNotificationActionTitle="Envoi au studio",
               WFNotificationActionBody="Garde l'écran allumé et reste ici jusqu'à la fin de l'envoi.",
               WFNotificationActionSound=False),
        action("repeat.each", GroupingIdentifier=boucle, WFControlFlowMode=0,
               WFInput=piece(sortie(A["choix"], "Photos"))),
        action("getitemname", UUID=A["nom"], WFInput=piece(var("Repeat Item"))),
        action("properties.files", UUID=A["ext"], WFContentItemPropertyName="File Extension",
               WFInput=piece(var("Repeat Item"))),
        action("properties.files", UUID=A["taille"], WFContentItemPropertyName="File Size",
               WFInput=piece(var("Repeat Item"))),
        action("downloadurl", UUID=A["rep"], WFURL=f"{worker}/envoi", WFHTTPMethod="POST",
               ShowHeaders=True,
               WFHTTPHeaders=dico([("Authorization", texte("Bearer ", var("Code")))]),
               WFHTTPBodyType="JSON",
               WFJSONValues=dico([
                   ("nom", texte(sortie(A["nom"], "Nom"), ".", sortie(A["ext"], "Extension du fichier"))),
                   ("taille", texte(sortie(A["taille"], "Taille du fichier"))),
               ])),
        action("getvalueforkey", UUID=A["err"], WFGetDictionaryValueType="Value", WFDictionaryKey="erreur",
               WFInput=piece(sortie(A["rep"], "Contenu de l'URL"))),
        condition(g_err, 0, WFCondition=100, WFInput={"Type": "Variable", "Variable": piece(sortie(A["err"], "Valeur du dictionnaire"))}),
        action("showresult", Text=texte("Pas envoyée : ", sortie(A["nom"], "Nom"), ".\n", sortie(A["err"], "Valeur du dictionnaire"))),
        action("exit"),
        condition(g_err, 2),
        action("getvalueforkey", UUID=A["url"], WFGetDictionaryValueType="Value", WFDictionaryKey="url",
               WFInput=piece(sortie(A["rep"], "Contenu de l'URL"))),
        action("getvalueforkey", UUID=A["id"], WFGetDictionaryValueType="Value", WFDictionaryKey="id",
               WFInput=piece(sortie(A["rep"], "Contenu de l'URL"))),
        action("getvalueforkey", UUID=A["type"], WFGetDictionaryValueType="Value", WFDictionaryKey="type",
               WFInput=piece(sortie(A["rep"], "Contenu de l'URL"))),
        action("downloadurl", UUID=A["put"], WFURL=texte(sortie(A["url"], "Valeur du dictionnaire")),
               WFHTTPMethod="PUT", ShowHeaders=True,
               WFHTTPHeaders=dico([("Content-Type", texte(sortie(A["type"], "Valeur du dictionnaire")))]),
               WFHTTPBodyType="File", WFRequestVariable=piece(var("Repeat Item"))),
        action("detect.text", UUID=A["putx"], WFInput=piece(sortie(A["put"], "Contenu de l'URL"))),
        condition(g_put, 0, WFCondition=99, WFConditionalActionString="<Error>",
                  WFInput={"Type": "Variable", "Variable": piece(sortie(A["putx"], "Texte"))}),
        action("showresult", Text=texte("Pas envoyée : ", sortie(A["nom"], "Nom"),
                                        ". Le stockage a refusé le fichier. Relance-la ; si ça recommence, préviens Yoan.")),
        action("exit"),
        condition(g_put, 2),
        action("downloadurl", WFURL=f"{worker}/fini", WFHTTPMethod="POST", ShowHeaders=True,
               WFHTTPHeaders=dico([("Authorization", texte("Bearer ", var("Code")))]),
               WFHTTPBodyType="JSON", WFJSONValues=dico([("id", texte(sortie(A["id"], "Valeur du dictionnaire")))])),
        action("gettext", UUID=A["nomtxt"], WFTextActionText=texte(sortie(A["nom"], "Nom"))),
        action("appendvariable", WFVariableName="Envoyes", WFInput=piece(sortie(A["nomtxt"], "Texte"))),
        action("repeat.each", GroupingIdentifier=boucle, WFControlFlowMode=2),
        action("showresult", Text=texte("Envoyé au studio :\n", var("Envoyes"))),
    ]
    return {
        "WFWorkflowActions": actions,
        "WFWorkflowClientVersion": "2605.0.4",
        "WFWorkflowMinimumClientVersion": 900,
        "WFWorkflowMinimumClientVersionString": "900",
        "WFWorkflowHasShortcutInputVariables": False,
        "WFWorkflowIcon": {"WFWorkflowIconStartColor": 4282601983, "WFWorkflowIconGlyphNumber": 61440},
        "WFWorkflowImportQuestions": [{
            "ActionIndex": 0,
            "Category": "Parameter",
            "DefaultValue": code_defaut,
            "ParameterKey": "WFTextActionText",
            "Text": "Ton code d'envoi (le studio te le donne). Sans lui, rien ne part.",
        }],
        "WFWorkflowInputContentItemClasses": [],
        "WFWorkflowOutputContentItemClasses": [],
        "WFWorkflowTypes": [],
        "WFQuickActionSurfaces": [],
        "WFWorkflowHasOutputFallback": False,
    }


def lire_code(fichier):
    with open(fichier) as f:
        for ligne in f:
            if ligne.startswith("ENVOI_CODE="):
                return ligne.split("=", 1)[1].strip()
    sys.exit(f"Pas de ENVOI_CODE dans {fichier}")


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--worker", required=True)
    p.add_argument("--sortie", required=True)
    p.add_argument("--code-depuis")
    p.add_argument("--sans-signature", action="store_true")
    a = p.parse_args()
    code = lire_code(a.code_depuis) if a.code_depuis else ""
    plist = construire(a.worker, code)
    if a.code_depuis:
        os.umask(0o077)
    with tempfile.TemporaryDirectory() as tmp:
        brut = os.path.join(tmp, "brut.shortcut")
        with open(brut, "wb") as f:
            plistlib.dump(plist, f, fmt=plistlib.FMT_BINARY)
        if a.sans_signature:
            os.replace(brut, a.sortie)
        else:
            r = subprocess.run(["shortcuts", "sign", "--mode", "anyone", "--input", brut, "--output", a.sortie],
                               capture_output=True, text=True)
            if r.returncode != 0 or not os.path.exists(a.sortie):
                sys.exit(f"Signature refusée : {r.stderr.strip() or r.stdout.strip()}")
    print(f"Raccourci écrit : {a.sortie}" + (" (avec le code d'envoi)" if code else " (sans code)"))


if __name__ == "__main__":
    main()
