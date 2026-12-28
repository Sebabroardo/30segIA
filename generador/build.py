#!/usr/bin/env python3
"""Arma un video de "30 Segundos de IA" a partir de un guion JSON.

Uso: python3 build.py guion.json carpeta_salida
Genera la voz por escena (Kokoro, voz "suave"), arma la composición HyperFrames,
renderiza el video mudo y le mezcla voz + música de fondo.
"""
import json, os, re, shutil, subprocess, sys, html, wave, contextlib

HERE = os.path.dirname(os.path.abspath(__file__))
HF = ["npx", "--prefix", "/home/claude/hf-test", "hyperframes"]
VOICE = "ef_dora"
SPEED = "1.08"
VOZ = os.environ.get("VOZ", "suave")   # "suave" (actual) o "dora" (la anterior)
DICHO = {"Claude": "Clod", "Gemini": "Jémini"}  # cómo se escribe -> cómo lo dice la voz
_kokoro = None
LEAD = 0.15   # silencio antes de cada frase
TAIL = 0.35   # aire después de cada frase


def run(cmd, cwd=None):
    r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"Falló: {' '.join(cmd)}\n{r.stdout[-2000:]}\n{r.stderr[-2000:]}")
    return r.stdout


def wav_len(path):
    with contextlib.closing(wave.open(path)) as w:
        return w.getnframes() / w.getframerate()


def tts(text, out):
    if VOZ == "dora":
        run(HF + ["tts", text, "--voice", VOICE, "--speed", SPEED, "-o", out])
        return wav_len(out)
    # voz "suave" (elegida por Sebastian el 26/12/2026): mezcla de dos voces de Kokoro
    import soundfile
    from kokoro_onnx import Kokoro
    global _kokoro
    if _kokoro is None:
        d = os.environ.get("KOKORO_DIR", os.path.join(HERE, "voz"))
        _kokoro = Kokoro(os.path.join(d, "kokoro-v1.0.onnx"), os.path.join(d, "voices-v1.0.bin"))
    estilo = _kokoro.get_voice_style("ef_dora") * 0.4 + _kokoro.get_voice_style("af_heart") * 0.6
    for escrito, dicho in DICHO.items():
        text = text.replace(escrito, dicho)
    audio, sr = _kokoro.create(text, voice=estilo, speed=float(SPEED), lang="es-419")
    soundfile.write(out, audio, sr, subtype="PCM_16")
    return wav_len(out)


def esc(s):
    return html.escape(s)


def scene_html(i, sc):
    t = sc["type"]
    if t == "hook":
        # opcionales: "pill" (etiqueta arriba, ej. HISTORIA REAL) y "emoji"
        extra = f'<div class="pill a">{esc(sc["pill"])}</div>' if sc.get("pill") else ""
        extra += f'<div class="big-emoji a">{sc["emoji"]}</div>' if sc.get("emoji") else ""
        return f'''<div class="center">{extra}<div class="hook-title a">{esc(sc["title"])}</div>
<div class="hook-sub a">{esc(sc["sub"])}</div></div>'''
    if t == "text":
        return f'''<div class="center"><div class="big-emoji a">{sc["emoji"]}</div>
<div class="body a">{esc(sc["text"])}</div></div>'''
    if t == "step":
        return f'''<div class="center"><div class="pill a">PASO {sc["n"]}</div>
<div class="big-emoji a">{sc["emoji"]}</div><div class="body a">{esc(sc["text"])}</div></div>'''
    if t == "chat":
        chars = "".join(f'<span class="ch">{esc(c)}</span>' for c in sc["prompt"])
        label = f'<div class="pill a">PASO {sc["n"]}</div>' if sc.get("n") else ""
        return f'''<div class="center">{label}<div class="chat a"><div class="chat-head">Tu chat de IA</div>
<div class="bubble">{chars}<span class="caret">|</span></div></div></div>'''
    if t == "cards":
        cards = "".join(f'<div class="card">{esc(x)}</div>' for x in sc["items"])
        return f'''<div class="center"><div class="res-title a">{esc(sc["title"])}</div>
<div class="cards">{cards}</div></div>'''
    if t == "outro":
        return '''<div class="center"><div class="logo a"><div class="l30">30s</div><div class="lia">IA</div></div>
<div class="body a">Seguime: un truco<br>de IA por día</div><div class="follow a">+ Seguir</div></div>'''
    raise ValueError(t)


def scene_anim(i, sc, start, dur):
    sel = f"#s{i}"
    if i == 0:
        # la primera escena se ve entera desde el cuadro 0: es la portada en TikTok
        js = [f'tl.from("{sel} .a", {{scale:1.08, duration:0.5, ease:"power3.out"}}, 0);']
    else:
        js = [f'tl.from("{sel} .a", {{opacity:0, y:60, scale:0.92, duration:0.45, ease:"back.out(1.7)", stagger:0.12}}, {start + 0.05:.2f});']
    if sc["type"] == "hook" and i > 0:
        js.append(f'tl.from("{sel} .hook-title", {{scale:1.6, duration:0.35, ease:"power4.out"}}, {start:.2f});')
    if sc["type"] in ("text", "step"):
        js.append(f'tl.to("{sel} .big-emoji", {{rotation:-8, yoyo:true, repeat:3, duration:0.25, ease:"sine.inOut"}}, {start + 0.6:.2f});')
    if sc["type"] == "chat":
        n = len(sc["prompt"])
        type_time = min(max(dur - 1.4, 1.2), n * 0.045)
        js.append(f'tl.from("{sel} .ch", {{opacity:0, duration:0.01, stagger:{type_time / n:.4f}}}, {start + 0.6:.2f});')
    if sc["type"] == "cards":
        js.append(f'tl.from("{sel} .card", {{opacity:0, x:-120, duration:0.4, ease:"power3.out", stagger:0.45}}, {start + 0.6:.2f});')
    if sc["type"] == "outro":
        js.append(f'tl.to("{sel} .follow", {{scale:1.12, yoyo:true, repeat:3, duration:0.3, ease:"sine.inOut"}}, {start + 0.9:.2f});')
    # salida rápida
    js.append(f'tl.to("{sel} .center", {{opacity:0, y:-40, duration:0.2, ease:"power2.in"}}, {start + dur - 0.2:.2f});')
    return "\n".join(js)


def main(spec_path, out_dir):
    spec = json.load(open(spec_path))
    out_dir = os.path.abspath(out_dir)
    os.makedirs(out_dir, exist_ok=True)
    proj = os.path.join(out_dir, "proyecto")
    if os.path.exists(proj):
        shutil.rmtree(proj)
    shutil.copytree(os.path.join(HERE, "tpl"), proj, ignore=shutil.ignore_patterns("node_modules"))
    assets = os.path.join(proj, "assets")
    os.makedirs(assets, exist_ok=True)
    shutil.copy(os.path.join(HERE, "node_modules/gsap/dist/gsap.min.js"), assets)
    for w in ("800", "900"):
        shutil.copy(os.path.join(HERE, f"node_modules/@fontsource/nunito/files/nunito-latin-{w}-normal.woff2"), assets)

    # 1) voz por escena y tiempos
    starts, durs, voice_files = [], [], []
    t = 0.0
    for i, sc in enumerate(spec["scenes"]):
        f = os.path.join(out_dir, f"voz_{i}.wav")
        L = tts(sc["narr"], f)
        d = max(LEAD + L + TAIL, sc.get("min", 1.6))
        if sc["type"] == "outro":
            d = max(d, 2.6)
        starts.append(t); durs.append(d); voice_files.append(f)
        t += d
    total = round(t, 2)

    # 2) composición
    scenes = "\n".join(
        f'<div id="s{i}" class="clip scene" data-start="{starts[i]:.2f}" data-duration="{durs[i]:.2f}" data-track-index="1">{scene_html(i, sc)}</div>'
        for i, sc in enumerate(spec["scenes"]))
    anims = "\n".join(scene_anim(i, sc, starts[i], durs[i]) for i, sc in enumerate(spec["scenes"]))
    page = open(os.path.join(HERE, "plantilla.html")).read()
    page = page.replace("{{TOTAL}}", f"{total}").replace("{{SCENES}}", scenes).replace("{{ANIMS}}", anims)
    open(os.path.join(proj, "index.html"), "w").write(page)

    if os.environ.get("SNAP"):
        mids = ",".join(f"{starts[i] + durs[i] * 0.7:.2f}" for i in range(len(starts)))
        print(run(HF + ["snapshot", "--at", mids], cwd=proj)[-1500:])
        return
    # 3) render mudo
    silent = os.path.join(out_dir, "mudo.mp4")
    if not (os.environ.get("REUSE") and os.path.exists(silent)):
        run(HF + ["render", "-o", silent], cwd=proj)

    # 4) pista de voz con silencios
    inputs, filt = [], []
    for i, f in enumerate(voice_files):
        inputs += ["-i", f]
        filt.append(f"[{i + 1}:a]adelay={int((starts[i] + LEAD) * 1000)}:all=1[v{i}]")
    n = len(voice_files)
    mix = "".join(f"[v{i}]" for i in range(n)) + f"amix=inputs={n}:normalize=0,apad,atrim=0:{total}[voz]"
    # música: acordes suaves sintetizados + pulso leve
    music = (f"aevalsrc='0.05*sin(2*PI*220*t)*(0.6+0.4*sin(2*PI*0.5*t))+0.04*sin(2*PI*277.18*t)+0.035*sin(2*PI*329.63*t)"
             f"+0.03*sin(2*PI*110*t)*exp(-6*mod(t,0.5))':s=44100:d={total}[mus0];"
             f"[mus0]lowpass=f=1800,afade=t=in:d=1,afade=t=out:st={total - 1.2}:d=1.2,volume=0.55[mus]")
    full_filter = ";".join(filt) + ";" + mix + ";" + music + ";[voz][mus]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=44100[a]"
    final = os.path.join(out_dir, spec["file"])
    tmp = final[:-4] + ".tmp.mp4"
    run(["ffmpeg", "-y", "-i", silent] + inputs + ["-filter_complex", full_filter,
         "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", tmp])
    os.replace(tmp, final)
    print(json.dumps({"video": final, "duracion": total, "escenas": [round(s, 2) for s in starts]}))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
