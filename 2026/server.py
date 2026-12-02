#%%
import argparse
import json
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent


def make_handler(data_path: Path):
    class Handler(SimpleHTTPRequestHandler):
        def _send_json(self, payload, status=200):
            body = json.dumps(payload).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path.split("?", 1)[0] != "/api/armies":
                return super().do_GET()
            try:
                armies = json.loads(data_path.read_text(encoding="utf-8"))
            except FileNotFoundError:
                return self._send_json({"error": f"{data_path.name} not found"}, 404)
            except json.JSONDecodeError as exc:
                return self._send_json({"error": f"Invalid JSON: {exc}"}, 500)
            if not isinstance(armies, list):
                return self._send_json({"error": "data.json must be a list of armies"}, 500)
            self._send_json(armies)

    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--data", default="data.json", help="path to the armies JSON file")
    args, _ = parser.parse_known_args()

    data_path = Path(args.data)
    if not data_path.is_absolute():
        data_path = HERE / data_path
    if not data_path.exists():
        print(f"Warning: {data_path} does not exist yet.")

    handler = partial(make_handler(data_path), directory=str(HERE))
    with ThreadingHTTPServer((args.host, args.port), handler) as httpd:
        print(f"Serving {data_path.name} at http://{args.host}:{args.port}")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")


main()

#%%