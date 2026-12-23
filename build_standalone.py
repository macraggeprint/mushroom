from base64 import b64encode
from pathlib import Path
import json

ROOT = Path(__file__).resolve().parent


def data_url(path, mime_type):
    encoded = b64encode(path.read_bytes()).decode('ascii')
    return f'data:{mime_type};base64,{encoded}'


def inline_javascript(path):
    return path.read_text(encoding='utf-8').replace('</script', '<\\/script')


def main():
    textures = {
        path.name: data_url(path, 'image/png')
        for path in sorted((ROOT / 'assets/truffle-man/textures').glob('*.png'))
    }
    data = {
        'fbx': data_url(ROOT / 'assets/truffle-man/source/Shroom.fbx', 'application/octet-stream'),
        'watcher': data_url(ROOT / 'assets/sea_keep_lonely_watcher.glb', 'model/gltf-binary'),
        'textures': textures,
    }
    html = (ROOT / 'game.html').read_text(encoding='utf-8')
    for name in ('three.min.js', 'fflate.min.js', 'FBXLoader.js', 'GLTFLoader.js'):
        tag = f'  <script src="vendor/{name}"></script>'
        script = inline_javascript(ROOT / 'vendor' / name)
        html = html.replace(tag, f'  <script>\n{script}\n  </script>')
    payload = 'window.MUSHROOM_DATA = ' + json.dumps(data, separators=(',', ':')) + ';'
    game = inline_javascript(ROOT / 'game.js')
    html = html.replace('  <script src="game.js"></script>', f'  <script>\n{payload}\n{game}\n  </script>')
    html = html.replace('<title>Mushroom 3D</title>', '<title>Mushroom 3D — autonome</title>')
    html = html.replace('<span>Serveur : python3 -m http.server 8000</span>', '<span>Double-clic : jouer directement</span>')
    (ROOT / 'play.html').write_text(html, encoding='utf-8')


if __name__ == '__main__':
    main()
