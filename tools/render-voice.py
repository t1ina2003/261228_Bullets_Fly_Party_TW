# Render reveal lines with a male neural voice (zh-CN-YunjianNeural, passionate).
# Usage: PYTHONPATH=tools/pylibs python3 tools/render-voice.py
import ssl, asyncio, os, re, json, subprocess, pathlib
import edge_tts.network as net, edge_tts.voices as vm, edge_tts.communicate as comm
ctx = ssl.create_default_context(cafile='/etc/ssl/certs/ca-certificates.crt')
net.SSL_CTX = ctx; vm.SSL_CTX = ctx; comm.SSL_CTX = ctx
import edge_tts

ROOT = pathlib.Path(__file__).resolve().parent.parent
def djb2(text):
    h = 5381
    for ch in text:
        h = ((h << 5) + h + ord(ch)) & 0xFFFFFFFF
    return format(h, '08x')
def clean(t):
    return re.sub(r'[「『」』]', '', t).strip()
def collect():
    data = (ROOT / 'data.js').read_text()
    texts = set()
    for m in re.finditer(r'"explain":\s*"([^"]+)"', data):
        q = re.search(r'[「『]([^」』]+)[」』]', m.group(1))
        if q: texts.add(clean(q.group(1)))
    # cards + act quotes are plain strings in arrays; take from a node dump instead
    out = subprocess.check_output(['node', '-e',
        "import('./data.js').then(m=>console.log(JSON.stringify({cards:m.cards,act:m.act.map(a=>a.quote)})))"],
        cwd=ROOT, text=True)
    d = json.loads(out)
    for t in d['cards'] + d['act']: texts.add(clean(t))
    return sorted(texts)
def prosody(t):
    if re.search(r'讓子彈飛|彼時彼刻|沒有你|殺人|哭也算', t): return ('-32%', '-28Hz', '+10%')
    if re.search(r'公平|驚喜|槍在手|欺負老實人|涼粉', t): return ('+4%', '-8Hz', '+25%')
    return ('-14%', '-20Hz', '+15%')
async def render_one(text, dest):
    rate, pitch, vol = prosody(text)
    raw = dest.with_suffix('.raw.mp3')
    c = edge_tts.Communicate(text, 'zh-CN-YunjianNeural', rate=rate, pitch=pitch,
                             volume=vol, proxy=os.environ.get('https_proxy'))
    await c.save(str(raw))
    # heavier chest resonance + loudness, mono small file
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(raw),
                    '-af', 'equalizer=f=110:width_type=o:width=2:g=7,loudnorm=I=-14:TP=-1.5',
                    '-ac', '1', '-ar', '24000', '-b:a', '40k', str(dest)], check=True)
    raw.unlink()
async def main():
    outdir = ROOT / 'audio'; outdir.mkdir(exist_ok=True)
    texts = collect(); print(len(texts), 'lines')
    sem = asyncio.Semaphore(6)
    async def job(t):
        dest = outdir / (djb2(t) + '.mp3')
        if dest.exists(): return
        async with sem:
            for attempt in range(3):
                try:
                    await render_one(t, dest); print('ok', t[:18]); return
                except Exception as e:
                    print('retry', t[:18], e); await asyncio.sleep(2)
            print('FAIL', t)
    await asyncio.gather(*[job(t) for t in texts])
    manifest = {djb2(t): t for t in texts}
    (outdir / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
asyncio.run(main())
