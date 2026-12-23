"""Conservative recognition: calibrated regions, exact OCR names, optional portrait similarity.
Never infers a locked pick from a portrait alone. Similarity is not a probability.
"""
import json, pathlib, re, subprocess
ROOT=pathlib.Path(__file__).resolve().parents[1]
DATA=json.loads((ROOT/'dist/data.js').read_text().removeprefix('window.BP_DATA = ').strip().removesuffix(';'))
HEROES=DATA['heroes']

def validate_regions(regions):
    if not isinstance(regions,list) or len(regions)>30: raise ValueError('最多设置 30 个识别区')
    result=[]
    for r in regions:
        if r.get('kind') not in ['ally','enemy','preselect','ban']: raise ValueError('识别区类型无效')
        b=r.get('box',[])
        if len(b)!=4 or any(type(x) not in (int,float) or not 0<=x<=1 for x in b) or b[2]<.005 or b[3]<.005 or b[0]+b[2]>1.001 or b[1]+b[3]>1.001: raise ValueError('识别区超出画面')
        slot=r.get('slot',0)
        if type(slot)!=int or not 0<=slot<(10 if r['kind']=='ban' else 5): raise ValueError('位置编号无效')
        result.append({'kind':r['kind'],'slot':slot,'box':b})
    return result

def names_in_text(text):
    text=re.sub(r'[\s·:：()（）]','',text)
    result=[]
    for h in HEROES:
        name=re.sub(r'[\s()（）]','',h['name'])
        if text==name or (len(name)>1 and name in text): result.append(h)
    # Do not interpret an ambiguous sentence/list as a single selected hero.
    return result if len(result)==1 else []

def recognize_texts(texts,regions):
    matches=[]
    for i,r in enumerate(regions):
        x,y,w,h=r['box']
        found=[];local=[]
        for t in texts:
            bx,by,bw,bh=t['box'];cx=bx+bw/2;cy=by+bh/2
            if x<=cx<=x+w and y<=cy<=y+h:
                local.append(t['text'])
                for hero in names_in_text(t['text']):
                    if t.get('confidence',0)>=.45:found.append((hero,t))
        unique={item[0]['id']:item for item in found}
        if len(unique)!=1:continue
        hero,t=next(iter(unique.values()));context=' '.join(local)
        pre=bool(re.search('预选|想玩|想用',context)) or r['kind']=='preselect'
        # A player's default hero name is not evidence that they pressed lock-in.
        locked=bool(re.search('已锁定|已选定|已选择',context)) and not pre and t.get('confidence',0)>=.75
        kind='preselect' if pre and r['kind']=='ally' else r['kind']
        matches.append({'region':i,'kind':kind,'slot':r['slot'],'id':hero['id'],'name':hero['name'],'confidence':round(t['confidence'],3),'method':'ocr','status':'预选' if pre else '已锁定' if locked else '待确认','lockedEvidence':locked,'text':t['text']})
    return matches

def read_frame(path,regions):
    p=subprocess.run([str(ROOT/'bin/phone-capture'),'--ocr',str(path)],capture_output=True,text=True,timeout=15)
    if p.returncode: raise RuntimeError('本地文字识别失败，请重新获取画面')
    result=json.loads(p.stdout.strip().splitlines()[-1]);texts=result.get('texts',[])
    return {'matches':recognize_texts(texts,regions),'textCount':len(texts),'regions':len(regions)}

_portraits=None
def portrait_matches(path,regions,matched,ranked=False,frame=None):
    global _portraits
    try:
        import cv2
        import numpy as np
    except ImportError as exc:
        return [], '头像匹配模块不可用，当前只使用文字识别：'+str(exc)
    def read(p):return cv2.imdecode(np.fromfile(str(p),dtype=np.uint8),cv2.IMREAD_COLOR)
    def vector(image,mode='plain'):
        gray=cv2.cvtColor(cv2.resize(image,(48,48)),cv2.COLOR_BGR2GRAY).astype(np.float32)
        mask=np.ones((48,48),dtype=bool)
        if mode=='ranked':
            # Exclude the lane badge and ornamental border, not the hero's face.
            mask[:13,:13]=False;mask[:2]=False;mask[-2:]=False;mask[:,:2]=False;mask[:,-2:]=False
        if mode=='circle':
            yy,xx=np.ogrid[:48,:48];mask=(xx-24)**2+(yy-24)**2<21**2;mask[38:]=False
        gray=gray[mask]
        gray-=gray.mean(); norm=np.linalg.norm(gray)
        return gray/max(float(norm),1e-6)
    if _portraits is None:
        _portraits=[]
        for hero in HEROES:
            try:
                image=read(ROOT/'dist/assets'/f'{hero["id"]}.jpg')
                _portraits.append((hero,{mode:vector(image,mode) for mode in ['plain','ranked','circle']}))
            except Exception:continue
    image=read(path) if frame is None else frame
    if image is None:return [],'画面读取失败'
    height,width=image.shape[:2];result=[]
    for index,r in enumerate(regions):
        if index in matched:continue
        x,y,w,h=r['box'];x1,y1,x2,y2=round(x*width),round(y*height),round((x+w)*width),round((y+h)*height)
        roi=image[y1:y2,x1:x2]
        if roi.size==0 or not .65<=roi.shape[1]/roi.shape[0]<=1.6 or min(roi.shape[:2])<14:continue
        mode=('circle' if r['kind']=='ban' else 'ranked') if ranked else 'plain'
        v=vector(roi,mode)
        scores=sorted([(float(np.dot(v,ref[mode])),hero) for hero,ref in _portraits],key=lambda a:a[0],reverse=True)
        threshold,margin=(.80,.18) if mode=='ranked' else (.90,.15 if mode=='circle' else .08)
        if len(scores)<2 or scores[0][0]<threshold or scores[0][0]-scores[1][0]<margin:continue
        score,hero=scores[0]
        result.append({'region':index,'kind':r['kind'],'slot':r['slot'],'id':hero['id'],'name':hero['name'],'confidence':None,'similarity':round(score,3),'method':'portrait','status':'预选' if r['kind']=='preselect' else '待确认','lockedEvidence':False,'text':''})
    return result,None

_text_read_frame=read_frame
def read_frame(path,regions):
    result=_text_read_frame(path,regions)
    extra,warning=portrait_matches(path,regions,{m['region'] for m in result['matches']})
    result['matches']+=extra
    if warning:result['warning']=warning
    return result
