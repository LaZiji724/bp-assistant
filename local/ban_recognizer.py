"""Masked circular ban icons; calibrated crops supplement all official portraits.

The circle and lower padlock obscure a square portrait. Use only the upper
interior; aggregate by hero before applying a strict distinct-runner-up margin.
"""
from functools import lru_cache
from recognizer import ROOT,HEROES

@lru_cache(maxsize=1)
def bank():
    import cv2,numpy as np
    result=[]
    for hero in HEROES:
        for path in [ROOT/'dist/assets'/f'{hero["id"]}.jpg',ROOT/'local/profiles/ranked-wide-v1/ban-portraits'/f'{hero["id"]}.png']:
            if not path.exists():continue
            image=cv2.imdecode(np.fromfile(str(path),dtype=np.uint8),cv2.IMREAD_COLOR)
            if image is not None:result.append((hero,vector(image)))
    return result

def vector(image):
    import cv2,numpy as np
    n=40;yy,xx=np.ogrid[:n,:n]
    mask=((xx-19.5)**2+(yy-19.5)**2<(n*.42)**2)&(yy<n*.73)
    pixels=cv2.cvtColor(cv2.resize(image,(n,n)),cv2.COLOR_BGR2GRAY).astype(np.float32)[mask]
    pixels-=pixels.mean();return pixels/max(float(np.linalg.norm(pixels)),1e-6)

def match_bans(image,regions,phase):
    import cv2,numpy as np
    height,width=image.shape[:2];result=[]
    references=bank();lock_path=ROOT/'local/profiles/ranked-wide-v1/ban-lock.png'
    padlock=cv2.imdecode(np.fromfile(str(lock_path),dtype=np.uint8),cv2.IMREAD_GRAYSCALE)
    # The interior body/keyhole is stable; the arch/background overlaps each
    # hero differently and must not decide whether the ban was confirmed.
    padlock=padlock[6:18,5:20]
    for index,region in enumerate(regions):
        if region['kind']!='ban':continue
        x,y,w,h=region['box'];x,y,w,h=round(x*width),round(y*height),round(w*width),round(h*height)
        roi=image[y:y+h,x:x+w]
        if roi.size==0:continue
        value=vector(roi);scores={}
        for hero,ref in references:
            score=float(np.dot(value,ref))
            if hero['id'] not in scores or score>scores[hero['id']][0]:scores[hero['id']]=(score,hero)
        ranked=sorted(scores.values(),key=lambda pair:pair[0],reverse=True)
        if len(ranked)<2 or ranked[0][0]<.92 or ranked[0][0]-ranked[1][0]<.12:continue
        score,hero=ranked[0]
        # During picks these fixed slots are already the completed ban list.
        # During bans require the padlock, so an unconfirmed preview stays pending.
        patch=cv2.cvtColor(image[y+41:y+68,x+12:x+42],cv2.COLOR_BGR2GRAY)
        confirmed=phase=='pick' or float(cv2.matchTemplate(patch,padlock,cv2.TM_CCOEFF_NORMED).max())>=.93
        result.append({'region':index,'kind':'ban','slot':region['slot'],'id':hero['id'],'name':hero['name'],'confidence':None,'similarity':round(score,3),'method':'ban-portrait','status':'已禁用' if confirmed else '待确认','lockedEvidence':False,'bannedEvidence':confirmed,'text':''})
    return result
