"""Embed the standalone presentation formatter in every manifest provider."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
START = "/* CLOUDBANK_PLAYIMDB_DISPLAY_START */"
END = "/* CLOUDBANK_PLAYIMDB_DISPLAY_END */"


def main():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    formatter = (ROOT / "scripts/stream-display.js").read_text().rstrip()
    for provider in manifest["scrapers"]:
        path = ROOT / provider["filename"]
        source = path.read_text()
        old_marker = "/* CLOUDBANK_PLAYIMDB_DISPLAY_V1"
        marker = START if START in source else old_marker
        if marker in source:
            before, tail = source.split(marker, 1)
            if not tail.endswith(END + "\n"):
                raise ValueError(f"Unexpected formatter boundary in {path}")
            source = before
        source = source.rstrip("\n") + "\n\n" + START + "\n" + formatter + "\n"
        arguments = (provider["name"], provider["id"], provider.get("logo"))
        source += "module.exports = cloudbankDisplayInstall(module.exports, " + ", ".join(
            json.dumps(value, ensure_ascii=False) for value in arguments
        ) + ");\n"
        source += "if (typeof globalThis !== \"undefined\") globalThis.getStreams = module.exports.getStreams;\n"
        source += 'if (typeof global !== "undefined") global.getStreams = module.exports.getStreams;\n'
        source += 'if (typeof self !== "undefined") self.getStreams = module.exports.getStreams;\n'
        source += END + "\n"
        path.write_text(source)


if __name__ == "__main__":
    main()
