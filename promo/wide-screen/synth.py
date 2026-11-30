import json, sys, wave
import numpy as np
spot=json.load(open(sys.argv[1])); sr=44100; n=int(sr*spot["duration"])
t=np.arange(n)/sr; fade=np.minimum(1,t/.6)*np.minimum(1,(spot["duration"]-t)/1)
tone=(np.sin(2*np.pi*130.81*t)+.4*np.sin(2*np.pi*196*t)+.25*np.sin(2*np.pi*261.63*t))*fade*.11
for at in (0.2,4.0,9.0):
    i=int(at*sr); k=min(int(.2*sr),n-i)
    if k>0: tone[i:i+k]+=.07*np.sin(2*np.pi*783.99*np.arange(k)/sr)*np.exp(-np.arange(k)/sr*20)
with wave.open(sys.argv[2],"wb") as out:
    out.setnchannels(2);out.setsampwidth(2);out.setframerate(sr)
    out.writeframes((np.clip(np.stack([tone,tone],1),-.95,.95)*32767).astype(np.int16).tobytes())
