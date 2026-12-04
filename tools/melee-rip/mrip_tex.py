# mrip.py's texture decoder (decode_tex) and glTF writer (GLB), for tools that don't rip a fighter (mstage.py).
# mrip.py runs a fighter rip at import, so its sections are lifted from its source here rather than copied.
import os, struct, json, io
import numpy as np
_s = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mrip.py'), encoding='utf-8').read()
exec(_s[_s.index('# ---------- textures'):_s.index('# ---------- joints at rest')])
exec(_s[_s.index('class GLB:'):_s.index('REST_T = ')])
