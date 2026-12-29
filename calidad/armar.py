"""Arma el Portal de Reseñas de Google a partir de calidad/portal.src.html.

La página se escribe UNA sola vez (portal.src.html) y de ahí salen dos copias:

  resenas-google/index.html  la que publica GitHub Pages
                          (https://stylemuxe.github.io/dashboard-responding/resenas-google/).
                          Habla con el libro por la puerta doPost de la app.
                          En esa carpeta viven también el manifest y los iconos.
  calidad/app_calidad.gs  la misma página dentro del bloque PAGINA, para el link /exec.
                          Ahí habla con el libro por google.script.run.

Uso:   python calidad/armar.py
Luego: pegar app_calidad.gs en el editor de Apps Script y publicar "Versión nueva";
       git push para que GitHub Pages tome resenas-google/index.html.
       El servidor va primero: la página nueva guarda campo por campo y la versión vieja no lo entiende.

Aquí no va ninguna clave: la del área vive en las Propiedades del script (CLAVE_CALIDAD).
"""
import base64
import pathlib
import re

AQUI = pathlib.Path(__file__).resolve().parent
RAIZ = AQUI.parent
# Dirección pública de la app web (la misma de siempre; no es secreta).
API = "https://script.google.com/macros/s/AKfycbyb17L-dNL1hx3vojDUiOEtPC3y46JGvpbUrVIug15uquEtWv3vw1DJWTRY8iCUI76Q_g/exec"


def main():
    src = (AQUI / "portal.src.html").read_text(encoding="utf-8").replace("\r\n", "\n")
    logo = base64.b64encode((RAIZ / "assets" / "logo-eth.png").read_bytes()).decode()
    assert src.count("__API__") == 1 and src.count("__LOGO__") == 1, "faltan o sobran marcas en portal.src.html"

    # 1) GitHub Pages: página completa, con el logo adentro y la dirección de la app.
    pages = src.replace("<!--PAGES-->", "").replace("<!--/PAGES-->", "")
    pages = pages.replace("__API__", API).replace("__LOGO__", logo)
    (RAIZ / "resenas-google").mkdir(exist_ok=True)
    (RAIZ / "resenas-google" / "index.html").write_text(pages, encoding="utf-8", newline="\n")

    # 2) Apps Script: sin lo que solo sirve en Pages, sin dirección (usa google.script.run)
    #    y con __LOGO__ intacto: doGet lo cambia por LOGO_ETH al servir.
    dentro = re.sub(r"<!--PAGES-->.*?<!--/PAGES-->\n?", "", src, flags=re.S).replace("__API__", "")
    literal = dentro.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")
    ruta = AQUI / "app_calidad.gs"
    gs = ruta.read_text(encoding="utf-8").replace("\r\n", "\n")
    i = gs.index("var PAGINA = `")
    j = gs.index("\nvar LOGO_ETH = ")
    gs = gs[:i] + "var PAGINA = `" + literal + "`;\n" + gs[j:]
    gs = re.sub(r'var LOGO_ETH = "[^"]*";', lambda m: 'var LOGO_ETH = "' + logo + '";', gs)
    ruta.write_text(gs, encoding="utf-8", newline="\n")

    print("index.html      %7d letras" % len(pages))
    print("app_calidad.gs  %7d letras" % len(gs))


if __name__ == "__main__":
    main()
