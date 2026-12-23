"""Loopback-only companion. Captures only the explicitly chosen USB muxed device.
Frames stay in an ephemeral directory and are removed when capture stops.
"""
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse
import atexit,base64,binascii,io,json,os,secrets,subprocess,tempfile,threading,time,signal,shutil
from recognizer import validate_regions,read_frame
from ranked import read_ranked_frame
from capture_bridge import CaptureBridge
from device_profiles import DeviceProfiles,usb_fingerprint,inventory_fingerprint,PROFILE_ID,PROFILE_LABEL
from bp_round import BPRound
ROOT=Path(__file__).resolve().parents[1];PORT=int(os.environ.get('BP_PORT','5174'));TOKEN=secrets.token_urlsafe(32)
TEMP=Path(tempfile.mkdtemp(prefix='gorge-bp-'));FRAME=TEMP/'frame.jpg';HELPER=ROOT/'bin/phone-capture'
bridge_lock=threading.Lock();bridge=None
lock=threading.RLock();capture=None;regions=[];recognition={'matches':[]};last_scan=0;generation=0;capture_started=0;capture_message='';stopping=False
profiles=DeviceProfiles();connection_lock=threading.RLock();active_identity=None;active_profile=None;auto_paused=os.environ.get('BP_AUTO_PAUSED')=='1'
bp_round=BPRound()

def get_bridge():
    global bridge
    with bridge_lock:
        if not HELPER.exists():raise RuntimeError('iPhone 采集模块缺失，请重新运行启动文件。')
        if bridge is None or bridge.process.poll() is not None:bridge=CaptureBridge(HELPER,FRAME)
        return bridge

def get_device_inventory():
    inventory=get_bridge().call('list');devices=inventory.get('devices',[])
    fingerprint=inventory_fingerprint(devices,usb_fingerprint());binding=profiles.get(fingerprint)
    for device in devices:device['fixedProfile']={'id':PROFILE_ID,'label':PROFILE_LABEL} if binding else None
    return inventory
def get_devices():return get_device_inventory().get('devices',[])

def stop_capture(pause_auto=False):
    global capture,recognition,last_scan,generation,capture_message,capture_started,active_identity,active_profile,auto_paused
    with connection_lock:
        if pause_auto:auto_paused=True
        if bridge is not None and bridge.process.poll() is None:bridge.call('stop')
        with lock:
            capture=None;recognition={'matches':[]};last_scan=0;generation+=1;capture_message='';capture_started=0;active_identity=None;active_profile=None
            FRAME.unlink(missing_ok=True);(TEMP/'ocr-frame.jpg').unlink(missing_ok=True)

def start_capture(device,inventory=None):
    global capture,capture_started,capture_message,active_identity,active_profile,auto_paused,regions
    with connection_lock:
        inventory=inventory or get_device_inventory();devices=inventory.get('devices',[])
        if device not in [d['id'] for d in devices]:raise ValueError('未找到所选 iPhone，请重新检测设备')
        fingerprint=inventory_fingerprint(devices,usb_fingerprint());binding=profiles.get(fingerprint)
        stop_capture();current_bridge=get_bridge();current_bridge.call('start',device=device)
        with lock:
            capture=current_bridge.process;capture_started=time.time();capture_message='';auto_paused=False
            active_identity=fingerprint;active_profile=binding
            if binding:regions=[]

def device_monitor():
    global capture_message
    while not stopping:
        try:
            if profiles.has_auto_connect() and not auto_paused:
                fingerprint=usb_fingerprint()
                if active_profile and fingerprint!=active_identity:stop_capture()
                binding=profiles.get(fingerprint)
                if binding and binding['autoConnect'] and not (capture and capture.poll() is None):
                    inventory=get_device_inventory();devices=inventory.get('devices',[])
                    if inventory_fingerprint(devices,fingerprint):start_capture(devices[0]['id'],inventory)
        except Exception as exc:
            with lock:capture_message='自动连接暂未成功：'+str(exc)
        for _ in range(50):
            if stopping:return
            time.sleep(.1)

def status():
    with lock:
        exists=FRAME.exists();age=time.time()-FRAME.stat().st_mtime if exists else None
        running=bool(capture and capture.poll() is None)
        return {'running':running,'fresh':bool(running and age is not None and age<5),'frameAge':round(age,1) if age is not None else None,'hasFrame':exists,'regions':regions,'profile':active_profile['profile'] if active_profile else None,'deviceProfile':{'id':PROFILE_ID,'label':PROFILE_LABEL,'bound':True,'autoSync':active_profile['autoSync']} if active_profile else None,'autoPaused':auto_paused,'recognition':recognition if running and age is not None and age<5 and time.time()-recognition.get('frameAt',0)<5 else {'matches':[]},'error':capture_message,'waitingPermission':bool(running and not exists and time.time()-capture_started<65)}

def worker():
    global recognition,last_scan
    while not stopping:
        time.sleep(1.5)
        with lock:
            if not capture or capture.poll() is not None or not FRAME.exists():continue
            stamp=FRAME.stat().st_mtime
            if stamp<=last_scan or time.time()-stamp>5:continue
            current_regions=list(regions);current_generation=generation;fixed=bool(active_profile)
            snapshot=TEMP/'ocr-frame.jpg';shutil.copyfile(FRAME,snapshot)
        try:
            output=read_ranked_frame(snapshot,trusted_layout=True) if fixed else read_frame(snapshot,current_regions) if current_regions else {'matches':[],'warning':'当前设备未绑定固定 BP 模板，请绑定模板或手动框选。'}
            output['at']=time.time();output['frameAt']=stamp
            if fixed:output['roundId']=bp_round.observe(output.get('active',False))
        except Exception as exc:output={'matches':[],'error':str(exc),'at':time.time(),'frameAt':stamp}
        with lock:
            if current_generation==generation and capture and capture.poll() is None:
                recognition=output;last_scan=stamp
        snapshot.unlink(missing_ok=True)

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(ROOT/'dist'),**kwargs)
    def log_message(self,*args):pass
    def end_headers(self):
        self.send_header('X-Content-Type-Options','nosniff');self.send_header('Cache-Control','no-store');super().end_headers()
    def valid_host(self):return self.headers.get('Host') in [f'127.0.0.1:{PORT}',f'localhost:{PORT}']
    def reply(self,data,code=200):
        payload=json.dumps(data,ensure_ascii=False).encode();self.send_response(code);self.send_header('Content-Type','application/json; charset=utf-8');self.send_header('Content-Length',str(len(payload)));self.end_headers();self.wfile.write(payload)
    def do_GET(self):
        if not self.valid_host():return self.reply({'error':'仅允许本机访问'},403)
        path=urlparse(self.path).path
        try:
            if path=='/api/config':return self.reply({'token':TOKEN,'local':True,'captureAvailable':HELPER.exists(),'templateConfigured':profiles.configured(),'fixedProfileLabel':PROFILE_LABEL})
            if path=='/api/devices':return self.reply(get_device_inventory())
            if path=='/api/status':return self.reply(status())
            if path=='/api/frame':
                with lock:
                    if not FRAME.exists():return self.reply({'error':'尚未收到手机画面'},404)
                    data=FRAME.read_bytes()
                self.send_response(200);self.send_header('Content-Type','image/jpeg');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
            if path.startswith('/api/'):return self.reply({'error':'接口不存在'},404)
            return super().do_GET()
        except Exception as exc:return self.reply({'error':str(exc)},500)
    def do_POST(self):
        global capture,regions,generation,recognition,capture_started,capture_message,last_scan,active_identity,active_profile,auto_paused
        if not self.valid_host() or self.headers.get('X-BP-Token')!=TOKEN:return self.reply({'error':'本机请求校验失败'},403)
        origin=self.headers.get('Origin')
        if origin and origin not in [f'http://127.0.0.1:{PORT}',f'http://localhost:{PORT}']:return self.reply({'error':'请求来源不允许'},403)
        try:
            size=int(self.headers.get('Content-Length','0'))
            path=urlparse(self.path).path
            if size>(12*1024*1024 if path=='/api/analyze-image' else 65536):return self.reply({'error':'图片过大，请选择 8 MB 以内的截图'},413)
            body=json.loads(self.rfile.read(size) or '{}');path=urlparse(self.path).path
            if path=='/api/analyze-image':
                from PIL import Image,UnidentifiedImageError
                try:
                    encoded=body.get('image','')
                    if not isinstance(encoded,str) or ',' not in encoded:raise ValueError('请选择 PNG 或 JPEG 截图')
                    content=base64.b64decode(encoded.split(',',1)[1],validate=True)
                    if len(content)>8*1024*1024:raise ValueError('图片请小于 8 MB')
                    with Image.open(io.BytesIO(content)) as image:
                        if image.format not in ['PNG','JPEG'] or image.width*image.height>20_000_000:raise ValueError('请使用不超过 2000 万像素的 PNG 或 JPEG 截图')
                        image.verify()
                except (binascii.Error,UnidentifiedImageError,OSError,Image.DecompressionBombError) as exc:raise ValueError('图片无法读取，请重新选择截图') from exc
                with tempfile.TemporaryDirectory(prefix='gorge-bp-import-') as directory:
                    path=Path(directory)/'screenshot';path.write_bytes(content)
                    result=read_ranked_frame(path);result['at']=time.time()
                return self.reply(result)
            if path=='/api/authorize':return self.reply(get_bridge().call('authorize',timeout=65))
            if path=='/api/stop':stop_capture(pause_auto=True);return self.reply({'ok':True})
            if path=='/api/bind-profile':
                inventory=get_device_inventory();devices=inventory.get('devices',[])
                if len(devices)!=1 or body.get('device')!=devices[0]['id']:raise ValueError('请仅连接这部 iPhone 并重新检测，再绑定模板')
                fingerprint=inventory_fingerprint(devices,usb_fingerprint());binding=profiles.bind(fingerprint)
                with connection_lock,lock:
                    auto_paused=False;regions=[];generation+=1;recognition={'matches':[]};last_scan=0
                    if capture and capture.poll() is None:active_identity=fingerprint;active_profile=binding
                return self.reply({'ok':True,'label':PROFILE_LABEL})
            if path=='/api/start':
                device=body.get('device')
                if not isinstance(device,str) or not device.startswith('ios-screen:'):
                    return self.reply({'error':'请重新检测并选择 iPhone 的 USB 屏幕设备'},400)
                start_capture(device)
                return self.reply({'ok':True})
            if path=='/api/regions':
                value=validate_regions(body.get('regions'))
                with lock:
                    ignored=bool(active_profile);regions=[] if ignored else value;generation+=1;recognition={'matches':[]};last_scan=0
                return self.reply({'ok':True,'regions':regions,'fixedProfile':ignored})
            return self.reply({'error':'接口不存在'},404)
        except (ValueError,TypeError,KeyError) as exc:return self.reply({'error':str(exc)},400)
        except Exception as exc:return self.reply({'error':str(exc)},500)

def cleanup():
    global stopping
    stopping=True
    try:stop_capture()
    except RuntimeError:pass
    if bridge is not None:bridge.close()
    shutil.rmtree(TEMP,ignore_errors=True)
atexit.register(cleanup)
if __name__=='__main__':
    signal.signal(signal.SIGTERM,lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
    threading.Thread(target=worker,daemon=True).start()
    threading.Thread(target=device_monitor,daemon=True).start()
    server=ThreadingHTTPServer(('127.0.0.1',PORT),Handler)
    print(f'峡谷参谋已启动：http://127.0.0.1:{PORT}',flush=True)
    try:server.serve_forever()
    except KeyboardInterrupt:pass
    finally:server.server_close();cleanup()
