"""Optional local CosyVoice3 sidecar; run inside the official CosyVoice Python environment.
No automatic model or reference-audio download. Only use a voice you have permission to use.
"""
import io, json, os, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import torch
import torchaudio

root = Path(os.environ["COSYVOICE_REPO"]).resolve(strict=True)
model = Path(os.environ["COSYVOICE_MODEL_DIR"]).resolve(strict=True)
reference = Path(os.environ["COSYVOICE_REFERENCE_WAV"]).resolve(strict=True)
prompt = os.environ["COSYVOICE_REFERENCE_TEXT"].strip()
if not model.is_dir() or not reference.is_file() or not prompt:
    raise ValueError("Local model directory and authorized WAV + matching transcript required")
sys.path[:0] = [str(root), str(root / "third_party" / "Matcha-TTS")]
from cosyvoice.cli.cosyvoice import AutoModel
voice = AutoModel(model_dir=str(model))
lock = threading.Lock()
port = int(os.environ.get("TTS_LOCAL_PORT", "50000"))

class Handler(BaseHTTPRequestHandler):
    def reply(self, status, payload, mime="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == "/health":
            self.reply(200, b'{"ready":true}')
        else:
            self.reply(404, b'{}')

    def do_POST(self):
        if self.path != "/synthesize":
            return self.reply(404, b'{}')
        if not lock.acquire(blocking=False):
            return self.reply(429, b'{"error":"busy"}')
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 2048:
                return self.reply(400, b'{"error":"invalid request"}')
            text = json.loads(self.rfile.read(size)).get("text")
            if not isinstance(text, str) or not 1 <= len(text) <= 100:
                return self.reply(400, b'{"error":"invalid text"}')
            # Local, authorized reference; CosyVoice3 prompt delimiter per upstream example.
            items = voice.inference_zero_shot(text, "You are a helpful assistant.<|endofprompt|>" + prompt, str(reference), stream=False)
            parts = [item["tts_speech"].cpu() for item in items]
            if not parts:
                raise RuntimeError("empty voice")
            buf = io.BytesIO()
            torchaudio.save(buf, torch.cat(parts, dim=-1), voice.sample_rate, format="wav", encoding="PCM_S", bits_per_sample=16)
            self.reply(200, buf.getvalue(), "audio/wav")
        except Exception:
            self.reply(503, b'{"error":"local synthesis failed"}')
        finally:
            lock.release()

    def log_message(self, fmt, *args):
        pass  # No request/text logging.

if __name__ == "__main__":
    print(f"Local CosyVoice bridge ready: http://127.0.0.1:{port}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
