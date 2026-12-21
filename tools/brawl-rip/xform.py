import numpy as np
def rot(rx,ry,rz):
    cx,sx,cy,sy,cz,sz=np.cos(rx),np.sin(rx),np.cos(ry),np.sin(ry),np.cos(rz),np.sin(rz)
    Rx=np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]]); Ry=np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]]); Rz=np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])
    return Rz@Ry@Rx
def srt(S,R,T):
    M=np.eye(4); M[:3,:3]=rot(*R)@np.diag(S); M[:3,3]=T; return M
def worlds(bones, deg=True):
    W=[None]*len(bones)
    for b in bones:
        R=np.radians(b['R']) if deg else b['R']
        L=srt(b['S'],R,b['T']); W[b['index']]=(W[b['parent']]@L) if b['parent']>=0 else L
    return W
