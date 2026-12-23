"""Narration in the kit's voice: Chatterbox's built-in voice, slowed and steadied.

  python speak.py "Text to say." -o out.wav                 one file
  python speak.py --batch lines.json --out-dir DIR          many lines (used by narrate.mjs); prints JSON results

Each sentence is generated --takes times (default 3) and the take whose ending is steadiest is kept
(low notes at sentence ends can come out rough). Sentences are joined with a short pause. Every line is then
transcribed back with Whisper; a line that isn't heard word for word is regenerated with new seeds (twice at most).
"""
import argparse, json, os, re, sys
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")   # Apple GPU: run unsupported ops on the CPU
import numpy as np
import torch  # before faster_whisper: torch loads the CUDA libraries it needs
import soundfile as sf
import librosa

# The approved voice. Chosen by ear; change only on purpose.
VOICE = dict(exaggeration=0.35, cfg_weight=0.2)   # built-in voice, slower and calm; temperature: Chatterbox default
PAUSE = 0.45            # seconds between sentences
TAKES = 3


def device():
    d = os.environ.get("DEMO_DEVICE")
    if d: return d
    if torch.cuda.is_available(): return "cuda"
    if torch.backends.mps.is_available(): return "mps"
    return "cpu"


def sentences(text):
    parts = re.split(r"(?<=[.!?])\s+", text.strip())
    return [p for p in parts if p]


def ending_score(x, sr):
    """Unsteadiness of the last 0.7 s of speech (lower is better): pitch wobble, voice drop-outs, roughness."""
    x16 = librosa.resample(x, orig_sr=sr, target_sr=16000)
    idx = np.where(np.abs(x16) > 0.02)[0]
    if not len(idx): return 99.0
    e = idx[-1]; seg = x16[max(0, e - 11200):e]
    f0, v, p = librosa.pyin(seg, fmin=45, fmax=300, sr=16000, frame_length=1024, hop_length=160)
    st = 12 * np.log2(f0[~np.isnan(f0)] / 100)
    jit = float(np.median(np.abs(np.diff(st)))) if len(st) > 3 else 9.0
    brk = max(0, int(np.sum(np.diff(v.astype(int)) == 1)) - 1)
    conf = float(np.mean(p[v])) if v.any() else 0.0
    return jit * 4 + brk * 1.5 + (0.8 - conf) * 5


class Voice:
    def __init__(self, dev):
        from chatterbox.tts import ChatterboxTTS
        self.m = ChatterboxTTS.from_pretrained(device=dev)
        self.sr = self.m.sr

    def sentence(self, text, takes, seed):
        best = None
        for k in range(takes):
            torch.manual_seed(seed * 1000 + k)
            w = self.m.generate(text, **VOICE).squeeze(0).cpu().numpy()
            s = ending_score(w, self.sr) if takes > 1 else 0
            if best is None or s < best[0]: best = (s, w)
        return best[1]

    def line(self, text, takes, seed):
        out = []
        for i, s in enumerate(sentences(text)):
            out += [self.sentence(s, takes, seed + i), np.zeros(int(PAUSE * self.sr), dtype=np.float32)]
        return np.concatenate(out[:-1]) if out else np.zeros(1, dtype=np.float32)


class Checker:
    def __init__(self, dev):
        from faster_whisper import WhisperModel
        gpu = dev == "cuda"
        name = os.environ.get("WHISPER_MODEL", "large-v3" if gpu else "small.en")
        self.m = WhisperModel(name, device="cuda" if gpu else "cpu", compute_type="int8_float16" if gpu else "int8")

    def heard(self, path):
        a, _ = librosa.load(path, sr=16000)
        return " ".join(s.text.strip() for s in self.m.transcribe(a, language="en", beam_size=5)[0])


def norm(s):
    return " ".join(re.sub(r"[^a-z0-9' ]", " ", s.lower()).split())


def free(dev):
    if dev == "cuda": torch.cuda.empty_cache()
    elif dev == "mps": torch.mps.empty_cache()


def run(items, out_dir, takes, seed, check=True, retries=2):
    """items: [{id, text}] -> [{id, text, file, dur, heard, ok}]"""
    dev = device(); os.makedirs(out_dir, exist_ok=True)
    print(f"device: {dev}", file=sys.stderr, flush=True)
    results = {it["id"]: dict(it) for it in items}
    todo = list(items)
    for attempt in range(retries + 1):
        v = Voice(dev)
        for it in todo:
            w = v.line(it["text"], takes, seed + attempt * 101)
            f = os.path.join(out_dir, f"{it['id']}.wav"); sf.write(f, w, v.sr)
            results[it["id"]].update(file=os.path.abspath(f), dur=len(w) / v.sr)
            print(f"spoke {it['id']}", file=sys.stderr, flush=True)
        del v; free(dev)
        if not check:
            for it in todo: results[it["id"]].update(heard=None, ok=True)
            break
        c = Checker(dev)
        for it in todo:
            r = results[it["id"]]; r["heard"] = c.heard(r["file"]); r["ok"] = norm(r["heard"]) == norm(r["text"])
        del c; free(dev)
        todo = [it for it in todo if not results[it["id"]]["ok"]]
        if not todo: break
        print(f"retaking {len(todo)} misheard line(s)", file=sys.stderr, flush=True)
    return [results[it["id"]] for it in items]


if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("text", nargs="?")
    a.add_argument("-o", "--out", help="output .wav for a single text")
    a.add_argument("--batch", help="JSON file: [{id, text}]")
    a.add_argument("--out-dir")
    a.add_argument("--takes", type=int, default=TAKES)
    a.add_argument("--seed", type=int, default=0)
    a.add_argument("--no-check", action="store_true", help="skip the Whisper check")
    args = a.parse_args()
    if args.batch:
        res = run(json.load(open(args.batch, encoding="utf-8")), args.out_dir, args.takes, args.seed, not args.no_check)
    elif args.text and args.out:
        d = os.path.dirname(os.path.abspath(args.out))
        res = run([{"id": os.path.splitext(os.path.basename(args.out))[0], "text": args.text}], d, args.takes, args.seed, not args.no_check)
    else:
        a.error("give TEXT with -o OUT, or --batch FILE --out-dir DIR")
    print(json.dumps(res, ensure_ascii=False))
