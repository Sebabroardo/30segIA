# Generador de videos de 30 Segundos de IA

Arma cada video gratis con HyperFrames (código abierto) y la voz local Kokoro (`ef_dora`).

## Preparar el entorno (una vez por sesión)
```bash
mkdir -p /home/claude/hf-test && cd /home/claude/hf-test && npm i hyperframes@0.10.58 && npx hyperframes telemetry disable
pip install --break-system-packages kokoro-onnx soundfile
cd <este repo>/generador && npm init -y && npm i gsap @fontsource/nunito
```

## Hacer un video
1. Escribir el guion en `guiones/AAAA-MM-DD-tema.json` (ver el ejemplo del 21/12).
2. `SNAP=1 python3 build.py guiones/X.json out/X` para mirar cuadros antes de renderizar.
3. `python3 build.py guiones/X.json out/X` para el MP4 final (voz + música + volumen normalizado).
4. Copiar el MP4 a `../videos/`, hacer push y programarlo en Metricool (blogId 9101334) con la URL
   `https://raw.githubusercontent.com/Sebabroardo/30segIA/main/videos/<archivo>.mp4`, como borrador.

Tipos de escena: `hook`, `text`, `step`, `chat`, `cards`, `outro`.
