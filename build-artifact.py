"""Builds the Artifact copy of the game into ./artifact-build.

Artifacts serve .js but not .glb or .wav, so each model in models/ is packed into models/<name>.js (sets
window.PACKED_MODELS[path] to the model's base64 bytes) and each sound folder into sounds/<folder>.js
(window.PACKED_SOUNDS); the game reads those instead of fetching the files.
The page is index.html with its <!doctype>/<html>/<head>/<body> wrappers dropped (the Artifact adds its own) and the
packed-data <script> tags inserted before the import map. Classic scripts run before the deferred module script,
so the packed data is there when src/main.js starts. src/**/*.js and css/*.css are copied alongside as-is.
Usage: python build-artifact.py   (prints the files to publish)
"""
import base64, os, shutil

here = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(here, 'artifact-build')
os.makedirs(os.path.join(out, 'models'), exist_ok=True)

s = open(os.path.join(here, 'index.html'), encoding='utf-8').read()
for t in ['<!doctype html>\n', '<html lang="en">\n', '<head>\n', '<meta charset="utf-8">\n',
          '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n',
          '</head>\n', '<body>\n', '</body>\n', '</html>\n']:
    assert s.count(t) == 1, t
    s = s.replace(t, '')

published = []   # paths relative to artifact-build, besides the page itself

# Pack every model as a script, subfolders included (a skin's files can sit in their own folder). The key stays the
# model's real path (what the game asks for); the script's own name swaps spaces and other odd characters for '-'.
import re
shutil.rmtree(os.path.join(out, 'models'), ignore_errors=True)
os.makedirs(os.path.join(out, 'models'), exist_ok=True)
glbs = []
for dp, _, fs in os.walk(os.path.join(here, 'models')):
    for f in fs:
        if f.endswith('.glb'):
            glbs.append(os.path.relpath(os.path.join(dp, f), os.path.join(here, 'models')).replace(os.sep, '/'))
tags = []
for name in sorted(glbs):
    data = base64.b64encode(open(os.path.join(here, 'models', name), 'rb').read()).decode()
    safe = re.sub(r'[^A-Za-z0-9._/-]', '-', name)
    os.makedirs(os.path.dirname(os.path.join(out, 'models', safe)), exist_ok=True)
    # Artifacts take files up to 16 MB: a bigger model goes in parts (models/<name>.js, <name>.2.js...), each later
    # part adding its stretch of the base64 to the first
    CH = 12 * 1024 * 1024
    for k in range(0, len(data), CH):
        js = 'models/' + safe[:-4] + ('.js' if k == 0 else '.%d.js' % (k // CH + 1))
        op = '(window.PACKED_MODELS = window.PACKED_MODELS || {})' if k == 0 else 'window.PACKED_MODELS'
        open(os.path.join(out, js), 'w', encoding='utf-8').write(
            "%s['models/%s'] %s '%s';\n" % (op, name, '=' if k == 0 else '+=', data[k:k + CH]))
        tags.append('<script src="%s"></script>' % js)
        published.append(js)
# Pack the sounds too: one script per folder (common, then each fighter's), keyed by path under sounds/ without .wav
snd_root = os.path.join(here, 'sounds')
if os.path.isdir(snd_root):
    os.makedirs(os.path.join(out, 'sounds'), exist_ok=True)
    groups = {}
    for dp, _, fs in os.walk(snd_root):
        for f in sorted(fs):
            if f.lower().endswith(('.wav', '.ogg')):   # keys: the path without .wav (an .ogg keeps its extension)
                rel = os.path.relpath(os.path.join(dp, f), snd_root).replace(os.sep, '/')
                if rel.lower().endswith('.wav'): rel = rel[:-4]
                top = rel.split('/')[0] if '/' in rel else 'common'
                groups.setdefault(top, []).append(rel)
    for g, rels in sorted(groups.items()):
        lines = ['window.PACKED_SOUNDS = window.PACKED_SOUNDS || {};']
        for rel in rels:
            data = base64.b64encode(open(os.path.join(snd_root, rel if rel.endswith('.ogg') else rel + '.wav'), 'rb').read()).decode()
            lines.append('window.PACKED_SOUNDS[%r] = %r;' % (rel, data))
        js = 'sounds/' + re.sub(r'[^A-Za-z0-9._-]', '-', g) + '.js'
        open(os.path.join(out, js), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
        tags.append('<script src="%s"></script>' % js)
        published.append(js)
# Textures (textures/*.png): one script, window.PACKED_TEXTURES[path] = a data URL (core/util.js texUrl reads it)
tex_root = os.path.join(here, 'textures')
if os.path.isdir(tex_root):
    lines = ['window.PACKED_TEXTURES = window.PACKED_TEXTURES || {};']
    for f in sorted(os.listdir(tex_root)):
        if f.lower().endswith('.png'):
            data = base64.b64encode(open(os.path.join(tex_root, f), 'rb').read()).decode()
            lines.append('window.PACKED_TEXTURES[%r] = %r;' % ('textures/' + f, 'data:image/png;base64,' + data))
    os.makedirs(os.path.join(out, 'textures'), exist_ok=True)
    open(os.path.join(out, 'textures', 'pack.js'), 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    tags.append('<script src="textures/pack.js"></script>')
    published.append('textures/pack.js')
anchor = '<script type="importmap">\n'
assert s.count(anchor) == 1
s = s.replace(anchor, ''.join(t + '\n' for t in tags) + anchor)

# Copy the game's modules and stylesheet
for sub, ext in (('src', '.js'), ('css', '.css')):
    shutil.rmtree(os.path.join(out, sub), ignore_errors=True)
    for dp, _, fs in os.walk(os.path.join(here, sub)):
        for f in sorted(fs):
            if f.endswith(ext):
                rel = os.path.relpath(os.path.join(dp, f), here).replace(os.sep, '/')
                os.makedirs(os.path.dirname(os.path.join(out, rel)), exist_ok=True)
                shutil.copyfile(os.path.join(here, rel), os.path.join(out, rel))
                published.append(rel)

# The model loader already reads window.PACKED_MODELS (and the sound loader PACKED_SOUNDS) when they exist
assert 'window.PACKED_MODELS' in open(os.path.join(here, 'src', 'fighter', 'rig.js'), encoding='utf-8').read()
assert 'window.PACKED_SOUNDS' in open(os.path.join(here, 'src', 'core', 'audio.js'), encoding='utf-8').read()

stale = os.path.join(out, 'red-ball-roll.html')   # the page's name before the module split
if os.path.exists(stale):
    os.remove(stale)
open(os.path.join(out, 'index.html'), 'w', encoding='utf-8', newline='\n').write(s)
print('built', os.path.join(out, 'index.html'), '+', len(published), 'files:')
for p in published:
    print(' ', p)
