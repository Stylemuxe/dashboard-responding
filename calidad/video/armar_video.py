# Graba el recorrido, comprueba el encuadre, mezcla la narración y deja el video listo.
# Uso: python armar_video.py <carpeta de trabajo> <video de salida>
import subprocess, json, re, os, shutil, sys

D = os.path.dirname(os.path.abspath(__file__)).replace("\\", "/")  # la carpeta de estos scripts
DT = sys.argv[1]; SAL = sys.argv[2]; VOZ = D + "/voz"
os.makedirs(DT + "/rev", exist_ok=True); shutil.copyfile(D + "/piloto.js", DT + "/piloto.js")


def dur(f):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip())


def medida(f):
    return subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip()


def lufs(f):
    e = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", f, "-af", "ebur128=peak=true", "-vn", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", e)[-1]), float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", e)[-1])


r = subprocess.run(["node", D + "/grabar.js", DT, DT + "/piloto.js", "solo"], capture_output=True, text=True, encoding="utf-8")
print(r.stdout[-1600:]); print(r.stderr[-400:])
m = re.search(r"tiempos: (\[.*\])", r.stdout)
if r.returncode != 0 or not m:
    raise SystemExit("la grabación falló")
T = json.loads(m.group(1))

import struct


def tam(p):
    b = open(p, "rb").read(); i = 2
    while i < len(b) - 9:
        if b[i] != 0xFF:
            i += 1; continue
        k = b[i + 1]
        if k in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack(">HH", b[i + 5:i + 9]); return "%d,%d" % (w, h)
        if k in (0xD8, 0x01) or 0xD0 <= k <= 0xD7:
            i += 2; continue
        i += 2 + struct.unpack(">H", b[i + 2:i + 4])[0]
    return "?"


cuadros = sorted(os.listdir(DT + "/cuadros"))
medidas = {}
for c in cuadros:
    k = tam(DT + "/cuadros/" + c); medidas[k] = medidas.get(k, 0) + 1
print("medidas de TODOS los cuadros:", medidas)
if list(medidas) != ["1440,810"]:
    raise SystemExit("ENCUADRE MAL: hay cuadros de otro tamaño; no armo el video")
ds = [float(x) for x in re.findall(r"duration ([\d.]+)", open(DT + "/lista.txt", encoding="utf-8").read())]
acum = 0.0; pausas = []
for d in ds[:-1]:
    if d > 0.5:
        pausas.append((round(acum, 2), round(d, 2)))
    acum += d
print("cuadros quietos de más de 0.5 s (segundo, duración):", pausas[:25])

subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", "lista.txt", "-vf", "scale=1280:720:flags=lanczos,format=yuv420p", "-fps_mode", "cfr", "-r", "30", "-c:v", "libx264", "-crf", "20", "-preset", "veryfast", "-movflags", "+faststart", DT + "/silencio.mp4"], cwd=DT, check=True)
arch = [VOZ + "/v00_nuevo.mp3"] + [VOZ + "/v%02d.mp3" % i for i in range(1, 13)]
ini = [300] + [int(t * 1000) + 200 for n, t in T if n != "fin"] + [int([t for n, t in T if n == "fin"][0] * 1000) + 450]
assert len(ini) == 13, ini
total = dur(DT + "/silencio.mp4")
for i in range(13):
    fin = ini[i] / 1000 + dur(arch[i]); sig = ini[i + 1] / 1000 if i < 12 else total
    print("linea %2d  %6.2f → %6.2f  (sigue %6.2f)%s" % (i, ini[i] / 1000, fin, sig, "   ¡SE ENCIMA!" if fin > sig - 0.02 else ""))
cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
for a in arch:
    cmd += ["-i", a]
f = "".join("[%d:a]adelay=%d:all=1[a%d];" % (i, ms, i) for i, ms in enumerate(ini)) + "".join("[a%d]" % i for i in range(13)) + "amix=inputs=13:normalize=0:dropout_transition=0,apad=whole_dur=%.3f[m]" % total
subprocess.run(cmd + ["-filter_complex", f, "-map", "[m]", "-ar", "48000", "-ac", "2", DT + "/mezcla.wav"], check=True)
i0, p0 = lufs(DT + "/mezcla.wav"); g = -14.0 - i0
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", DT + "/silencio.mp4", "-i", DT + "/mezcla.wav", "-filter_complex", "[1:a]volume=%.2fdB,alimiter=limit=0.84:level=false:attack=3:release=60[a]" % g, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", SAL], check=True)
i1, p1 = lufs(SAL)
print("cuadros %d · duración %.2f s · tamaño %.2f MB · volumen %.1f LUFS (antes %.1f) · pico %.1f dBFS" % (len(cuadros), dur(SAL), os.path.getsize(SAL) / 1048576, i1, i0, p1))
e = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-ss", "12", "-t", "50", "-i", SAL, "-vf", "crop=1280:56:0:8,select='gt(scene,0.01)',showinfo", "-an", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
print("saltos de encuadre en la barra de arriba:", e.count("pts_time"))
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", SAL, "-vf", "fps=1/6.3,scale=640:360,tile=4x3", "-frames:v", "1", DT + "/rev/hoja.jpg"])
for n, t in (("a", 2.0), ("b", 7.5), ("c", 40), ("d", dur(SAL) - 1.5)):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-ss", "%.2f" % t, "-i", SAL, "-frames:v", "1", "-vf", "scale=960:540", DT + "/rev/%s.jpg" % n])
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", DT + "/rev/a.jpg", "-i", DT + "/rev/b.jpg", "-i", DT + "/rev/c.jpg", "-i", DT + "/rev/d.jpg", "-filter_complex", "[0][1]hstack[x];[2][3]hstack[y];[x][y]vstack", "-frames:v", "1", DT + "/rev/cuatro.jpg"])
print("video listo")
