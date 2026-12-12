"""Copia el Manual de Responding (MANUAL_DATA.equilibrio de index.html) dentro de agente_responding.gs.

Úsalo cada vez que cambie el manual del dashboard:
    python agente/construir.py
y vuelve a pegar agente_responding.gs en Apps Script.
"""
import json
import re
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
INDEX = RAIZ / "index.html"
GS = RAIZ / "agente" / "agente_responding.gs"
MARCA = "equilibrio"


def main():
    html = INDEX.read_text(encoding="utf-8")
    clave = "const MANUAL_DATA = "
    i = html.index(clave) + len(clave)
    data, _ = json.JSONDecoder().raw_decode(html[i:])
    manual = data[MARCA]
    # solo lo que usa el agente (sin direcciones exactas ni links de mapa: no deben salir en público)
    limpio = {
        "name": manual["name"],
        "categories": [
            {"title": c["title"], "when": c["when"], "tips": c.get("tips", []),
             "versions": [{"message": v["message"], "cta": v.get("cta", "")} for v in c["versions"]]}
            for c in manual["categories"]
        ],
        "directorio": [
            {"sucursal": d["sucursal"], "referencia": d.get("referencia", ""), "horario": d.get("horario", "")}
            for d in manual["directorio"]
        ],
    }
    bloque = "// <<MANUAL_INICIO>>\nvar MANUAL = " + json.dumps(limpio, ensure_ascii=False, indent=1) + ";\n// <<MANUAL_FIN>>"
    gs = GS.read_text(encoding="utf-8")
    nuevo, n = re.subn(r"// <<MANUAL_INICIO>>.*?// <<MANUAL_FIN>>", lambda _: bloque, gs, flags=re.S)
    if n != 1:
        sys.exit("No encontré las marcas <<MANUAL_INICIO>> / <<MANUAL_FIN>> en agente_responding.gs")
    GS.write_text(nuevo, encoding="utf-8")
    print(f"Manual copiado: {len(limpio['categories'])} categorías, {len(limpio['directorio'])} sucursales.")


if __name__ == "__main__":
    main()
