"""Local, versioned layout calibrated from the user's two ranked BP screenshots.

The assets contain only lane icons and confirmation checkmarks. Hero identities
are compared with the full official roster, never saved as a fixed team lineup.
Other aspect ratios/stages are rejected. Unknown heroes and bans stay unknown.
"""
import json,re,subprocess
from functools import lru_cache
from recognizer import ROOT,HEROES,portrait_matches
from ban_recognizer import match_bans

PROFILE=ROOT/'local/profiles/ranked-wide-v1'
TEMPLATE=json.loads((PROFILE/'layout.json').read_text())
SIZE=tuple(TEMPLATE['analysisSize'])
ROWS=TEMPLATE['portraitRows']
BY_ID={h['id']:h for h in HEROES}
LANES={'对抗路':1,'打野':2,'中路':3,'发育路':4,'游走':5}

def layout():
    regions=[]
    for kind,x in TEMPLATE['portraitX'].items():
        for seat,y in enumerate(ROWS):regions.append({'kind':kind,'slot':seat,'box':[x/SIZE[0],y/SIZE[1],TEMPLATE['portraitSize']/SIZE[0],TEMPLATE['portraitSize']/SIZE[1]]})
    for slot,x in enumerate(TEMPLATE['banX']):
        regions.append({'kind':'ban','slot':slot,'box':[x/SIZE[0],TEMPLATE['banY']/SIZE[1],TEMPLATE['banSize']/SIZE[0],TEMPLATE['banSize']/SIZE[1]]})
    return regions

def header_state(texts):
    header=' '.join(t['text'] for t in texts if t['box'][1]<.10 and .30<t['box'][0]<.72)
    active=bool(re.search('选择|预选|禁用|禁选|调整|确认阵容',header))
    own=next((number for name,number in LANES.items() if name in header),None)
    return active,own,header

def draft_phase(header):
    if re.search('禁用|禁选|禁英雄|禁掉|ban',header,re.I):return 'ban'
    if '预选' in header:return 'preselect'
    if re.search('选择|选人|调整|确认阵容',header):return 'pick'
    return 'inactive'

@lru_cache(maxsize=8)
def reference(name):
    import cv2,numpy as np
    return cv2.imdecode(np.fromfile(str(PROFILE/name),dtype=np.uint8),cv2.IMREAD_COLOR)

def similarity(a,b):
    import cv2
    a=cv2.cvtColor(a,cv2.COLOR_BGR2GRAY);b=cv2.cvtColor(b,cv2.COLOR_BGR2GRAY)
    return float(cv2.matchTemplate(a,b,cv2.TM_CCOEFF_NORMED)[0,0])

def own_marker(image,seat):
    import cv2,numpy as np
    x=TEMPLATE['confirmationX']['ally'];y=ROWS[seat]+TEMPLATE['confirmationOffsetY']
    hsv=cv2.cvtColor(image[y+12:y+38,x+4:x+38],cv2.COLOR_BGR2HSV)
    gold=(hsv[:,:,0]>=12)&(hsv[:,:,0]<=45)&(hsv[:,:,1]>=70)&(hsv[:,:,2]>=80)
    return float(np.mean(gold))>.35 and marker_score(image,'ally',seat,'lock-own.png')>=.95

def marker_score(image,kind,seat,asset):
    import cv2
    x=TEMPLATE['confirmationX'][kind];y=ROWS[seat]+TEMPLATE['confirmationOffsetY']
    # Match only the interior check, excluding the portrait behind the diamond.
    roi=cv2.cvtColor(image[y+12:y+38,x+4:x+38],cv2.COLOR_BGR2GRAY)
    ref=cv2.cvtColor(reference(asset)[16:34,8:34],cv2.COLOR_BGR2GRAY)
    return float(cv2.matchTemplate(roi,ref,cv2.TM_CCOEFF_NORMED).max())

def locked_marker(image,kind,seat):
    return marker_score(image,kind,seat,'lock-'+kind+'.png')>=.95 or (kind=='ally' and own_marker(image,seat))

def lane_marker(image,seat):
    y=ROWS[seat]+TEMPLATE['laneOffsetY'];x=TEMPLATE['laneX'];size=TEMPLATE['laneSize'];roi=image[y:y+size,x:x+size]
    scores=sorted([(similarity(roi,reference(f'lane-{lane}.png')),lane) for lane in [1,2,3,4,5]],reverse=True)
    if scores[0][0]>=.92 and scores[0][0]-scores[1][0]>=.10:return scores[0][1]-1
    return None

def assign_lanes(matches,own_lane=None):
    """Keep icon evidence; infer a common-role lane only if every solution agrees.

    Incomplete/ambiguous teams keep a null lane, requiring an explicit choice.
    Cross-lane play remains editable in the UI.
    """
    for kind in ['ally','enemy']:
        team=[m for m in matches if m['kind']==kind]
        reserved={own_lane-1} if kind=='ally' and own_lane and len(team)<5 else set()
        solutions=[]
        def visit(index,used,chosen):
            if index==len(team):solutions.append(chosen);return
            m=team[index]
            options=[m['slot']] if m['slot'] is not None else [lane-1 for lane in BY_ID[m['id']]['roles']]
            for lane in options:
                if lane not in used:visit(index+1,used|{lane},chosen+[lane])
        visit(0,reserved,[])
        for index,m in enumerate(team):
            if m['slot'] is not None:continue
            options={s[index] for s in solutions}
            if len(options)==1:m['slot']=options.pop();m['slotSource']='roles'
    return matches

def read_ranked_frame(path,texts=None,trusted_layout=False):
    import cv2,numpy as np
    image=cv2.imdecode(np.fromfile(str(path),dtype=np.uint8),cv2.IMREAD_COLOR)
    if image is None:raise ValueError('图片无法读取，请使用 PNG 或 JPEG 截图')
    h,w=image.shape[:2]
    empty={'matches':[],'regions':[],'profile':'ranked-wide-v1','active':False,'ownLane':None,'phase':'inactive','bansComplete':False}
    if abs(w/h-SIZE[0]/SIZE[1])>.035:
        return {**empty,'warning':'当前截图比例与已校准的横屏排位布局不同，请使用手动框选。'}
    if texts is None:
        process=subprocess.run([str(ROOT/'bin/phone-capture'),'--ocr',str(path)],capture_output=True,text=True,timeout=15)
        if process.returncode:raise RuntimeError('本地文字识别失败')
        texts=json.loads(process.stdout.strip().splitlines()[-1]).get('texts',[])
    active,own,header=header_state(texts)
    if not active:return {**empty,'stage':'非 BP 阶段','warning':'当前画面未确认处于 BP 阶段，暂停识别和自动同步。'}
    image=cv2.resize(image,SIZE)
    # A header alone is insufficient: require the calibrated confirmation UI too.
    marks={(kind,seat):locked_marker(image,kind,seat) for kind in ['ally','enemy'] for seat in range(5)}
    if not trusted_layout and sum(marks.values())<2:
        return {**empty,'warning':'尚未确认已校准的排位选人布局；预选 / 禁用阶段请手动框选。'}
    phase=draft_phase(header)
    regions=layout();matches,warning=portrait_matches(path,regions,set(range(10,20)),ranked=True,frame=image)
    matches+=match_bans(image,regions,phase)
    for m in matches:
        if m['kind']=='ban':continue
        m['seat']=m['slot'];m['slot']=lane_marker(image,m['seat']) if m['kind']=='ally' else None
        m['slotSource']='corner-icon' if m['slot'] is not None else None
        m['lockedEvidence']=marks[(m['kind'],m['seat'])]
        m['status']='已锁定' if m['lockedEvidence'] else '待确认'
        if m['kind']=='ally' and own_marker(image,m['seat']) and m['slot'] is not None:own=m['slot']+1
        if m['kind']=='ally' and not m['lockedEvidence']:
            _,y,w,h=regions[m['region']]['box']
            pre=next((t for t in texts if '预选' in t['text'] and t.get('confidence',0)>=.45 and t['box'][0]<.13 and y<=t['box'][1]<=y+h),None)
            if pre:m['kind']='preselect';m['status']='预选';m['preselectEvidence']=True
    # Both teams may ban the same hero. Keep both slots, then the UI deduplicates
    # the excluded-hero set. Duplicate picks remain invalid.
    counts={m['id']:sum(n['id']==m['id'] and n['kind']!='ban' for n in matches) for m in matches}
    matches=[m for m in matches if m['kind']=='ban' or counts[m['id']]==1]
    assign_lanes(matches,own)
    notes=['仅匹配官方标准头像；未匹配的皮肤、空位不会猜测。']
    bans=sum(m['kind']=='ban' for m in matches)
    if bans<10:notes.append(f'左右禁用位识别到 {bans}/10 格，空 ban 或未知头像请核对。')
    if phase=='pick':notes.append('禁用阶段已结束，已识别禁用英雄将从选人推荐中排除。')
    if warning:notes.append(warning)
    return {'matches':matches,'regions':regions,'profile':'ranked-wide-v1','fixedLayout':trusted_layout,'active':True,'ownLane':own,'phase':phase,'bansComplete':phase=='pick','stage':header,'textCount':len(texts),'warning':' '.join(notes)}
