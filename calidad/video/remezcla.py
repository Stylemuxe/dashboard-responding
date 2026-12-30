# Vuelve a mezclar la narración sobre la misma imagen (sin regrabar) con otra primera frase.
import subprocess, json, re, os, sys, statistics
D = os.path.dirname(os.path.abspath(__file__)).replace("\\", "/")  # la carpeta de estos scripts
DT = D + "/v6"; VOZ = D + "/voz"; SAL = sys.argv[2]; PRIMERA = sys.argv[1]; ONCE = sys.argv[3] if len(sys.argv) > 3 else None
T = [[1, 4.71], [2, 12.04], [3, 17.99], [4, 23.53], [5, 35.6], [6, 41.72], [7, 45.56], [8, 54.89], [9, 59.13], [10, 62.04], [11, 66.86], ["fin", 70.86]]


def dur(f):
    return float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f], capture_output=True, text=True).stdout.strip())


def lufs(f):
    e = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-i", f, "-af", "ebur128=peak=true", "-vn", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", e)[-1]), float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", e)[-1])


otras = [VOZ + "/v%02d.mp3" % i for i in range(1, 13)]
niveles = [lufs(a)[0] for a in otras[:10]]; meta = statistics.median(niveles)
arch = [PRIMERA] + otras
if ONCE: arch[11] = ONCE
G = {0: max(-6.0, min(6.0, meta - lufs(arch[0])[0]))}
if ONCE: G[11] = max(-6.0, min(6.0, meta - lufs(ONCE)[0]))
print("nivel de las otras frases (mediana) %.1f LUFS · ajustes de las frases nuevas:" % meta, {k: round(v, 1) for k, v in G.items()})
ini = [300] + [int(t * 1000) + 200 for n, t in T if n != "fin"] + [int([t for n, t in T if n == "fin"][0] * 1000) + 450]
total = dur(DT + "/silencio.mp4"); mal = 0
ini[12] = max(ini[12], int((ini[11] / 1000 + dur(arch[11]) + 0.22) * 1000))
for i in range(13):
    fin = ini[i] / 1000 + dur(arch[i]); sig = ini[i + 1] / 1000 if i < 12 else total
    if fin > sig - 0.02 or (i == 12 and fin > total - 0.6): mal += 1
    print("linea %2d  %6.2f → %6.2f  (sigue %6.2f)%s" % (i, ini[i] / 1000, fin, sig, "   ¡SE ENCIMA!" if fin > sig - 0.02 else ""))
if mal: raise SystemExit("hay frases encimadas")
cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y"]
for a in arch: cmd += ["-i", a]
f = "".join("[%d:a]%sadelay=%d:all=1[a%d];" % (i, ("volume=%.2fdB," % G[i]) if i in G else "", ms, i) for i, ms in enumerate(ini)) + "".join("[a%d]" % i for i in range(13)) + "amix=inputs=13:normalize=0:dropout_transition=0,apad=whole_dur=%.3f[m]" % total
subprocess.run(cmd + ["-filter_complex", f, "-map", "[m]", "-ar", "48000", "-ac", "2", DT + "/mezcla2.wav"], check=True)
i0, p0 = lufs(DT + "/mezcla2.wav"); g = -14.0 - i0
subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-y", "-i", DT + "/silencio.mp4", "-i", DT + "/mezcla2.wav", "-filter_complex", "[1:a]volume=%.2fdB,alimiter=limit=0.84:level=false:attack=3:release=60[a]" % g, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", SAL], check=True)
i1, p1 = lufs(SAL)
v = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate,codec_name", "-of", "csv=p=0", SAL], capture_output=True, text=True).stdout.strip()
print("video %s · duración %.2f s · tamaño %.2f MB · volumen %.1f LUFS (antes %.1f) · pico %.1f dBFS" % (v, dur(SAL), os.path.getsize(SAL) / 1048576, i1, i0, p1))
