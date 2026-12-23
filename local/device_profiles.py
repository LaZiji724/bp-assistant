"""Persist a BP layout against the attached USB iPhone's hashed serial.

AVFoundation screen selection keys use names and are NOT physical identities.
Only pair an inventory with a USB serial when exactly one iPhone and one screen
are present. Ambiguous or unavailable identity never inherits another binding.
"""
import hashlib,json,os,pathlib,plistlib,re,subprocess,tempfile,threading
from recognizer import ROOT

PROFILE_ID='ranked-wide-v1'
PROFILE_LABEL='这部 iPhone · 固定 BP 模板'

def usb_fingerprint(tree=None):
    if tree is None:
        try:
            result=subprocess.run(['ioreg','-p','IOUSB','-a','-l'],capture_output=True,timeout=8)
            if result.returncode:return None
            tree=plistlib.loads(result.stdout)
        except (OSError,ValueError,subprocess.TimeoutExpired):return None
    serials=set()
    def visit(node):
        if isinstance(node,dict):
            if node.get('USB Product Name')=='iPhone' and isinstance(node.get('USB Serial Number'),str) and node['USB Serial Number']:
                serials.add(node['USB Serial Number'])
            for value in node.values():visit(value)
        elif isinstance(node,list):
            for value in node:visit(value)
    visit(tree)
    if len(serials)!=1:return None
    return 'usb:'+hashlib.sha256(next(iter(serials)).encode()).hexdigest()

def inventory_fingerprint(devices,fingerprint):
    return fingerprint if len(devices)==1 and fingerprint else None

class DeviceProfiles:
    def __init__(self,directory=None):
        directory=pathlib.Path(directory or os.environ.get('BP_SETTINGS_DIR',str(ROOT/'local/settings')))
        self.path=directory/'device-profiles.json';self.lock=threading.RLock()
        self.bindings={}
        try:
            data=json.loads(self.path.read_text())
            self.bindings={key:{'profile':PROFILE_ID,'autoSync':value.get('autoSync',True),'autoConnect':value.get('autoConnect',True)} for key,value in data.get('bindings',{}).items() if re.fullmatch(r'usb:[0-9a-f]{64}',key) and value.get('profile')==PROFILE_ID}
        except (OSError,ValueError,AttributeError):pass
    def get(self,fingerprint):
        with self.lock:return dict(self.bindings[fingerprint]) if fingerprint in self.bindings else None
    def has_auto_connect(self):
        with self.lock:return any(value['autoConnect'] for value in self.bindings.values())
    def configured(self):
        with self.lock:return bool(self.bindings)
    def bind(self,fingerprint):
        if not isinstance(fingerprint,str) or not re.fullmatch(r'usb:[0-9a-f]{64}',fingerprint):raise ValueError('无法唯一确定这部 iPhone，请仅连接一部手机后重新检测')
        with self.lock:
            self.bindings[fingerprint]={'profile':PROFILE_ID,'autoSync':True,'autoConnect':True};self._save()
            return self.get(fingerprint)
    def _save(self):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        fd,path=tempfile.mkstemp(prefix='.profiles-',dir=self.path.parent)
        try:
            with os.fdopen(fd,'w') as stream:json.dump({'version':1,'bindings':self.bindings},stream,ensure_ascii=False,indent=2)
            os.replace(path,self.path)
        finally:pathlib.Path(path).unlink(missing_ok=True)
