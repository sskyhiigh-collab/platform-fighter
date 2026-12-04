import numpy as np
def eul2q(r):
    # Melee: R = Rz @ Ry @ Rx -> quaternion (x, y, z, w)
    rx, ry, rz = r
    cx, sx = np.cos(rx / 2), np.sin(rx / 2); cy, sy = np.cos(ry / 2), np.sin(ry / 2); cz, sz = np.cos(rz / 2), np.sin(rz / 2)
    w = cz * cy * cx + sz * sy * sx
    x = cz * cy * sx - sz * sy * cx
    y = cz * sy * cx + sz * cy * sx
    z = sz * cy * cx - cz * sy * sx
    return np.array([x, y, z, w])
