import json, sys, wave
import numpy as np
spot=json.load(open(sys.argv[1])); sr=44100; n=int(sr*spot["duration"])
t=np.arange(n)/sr
fade=np.minimum(1,t/.5)*np.minimum(1,(spot["duration"]-t)/1.2)
tone=(np.sin(2*np.pi*110*t)+.35*np.sin(2*np.pi*164.81*t)+.2*np.sin(2*np.pi*220*t))*fade*.12
for at in (0.2,4.2,8.8):
    i=int(at*sr); length=min(int(.18*sr),n-i)
    if length>0: tone[i:i+length]+=.08*np.sin(2*np.pi*880*np.arange(length)/sr)*np.exp(-np.arange(length)/sr*24)
st=np.stack([tone,tone],axis=1); st=np.clip(st,-.95,.95)
with wave.open(sys.argv[2],"wb") as out:
    out.setnchannels(2);out.setsampwidth(2);out.setframerate(sr);out.writeframes((st*32767).astype(np.int16).tobytes())
