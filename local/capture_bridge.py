"""Keep CMIO discovery and capture in one native process and match JSON replies."""
import json,queue,subprocess,threading

class CaptureBridge:
    def __init__(self,helper,frame):
        self.process=subprocess.Popen([str(helper),'--serve',str(frame)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True,bufsize=1)
        self._operation=threading.Lock();self._pending_lock=threading.Lock();self._pending={};self._sequence=0
        self._reader=threading.Thread(target=self._read,daemon=True);self._reader.start()
    def _read(self):
        try:
            for line in self.process.stdout:
                try:item=json.loads(line)
                except (ValueError,TypeError):continue
                with self._pending_lock:waiter=self._pending.get(item.get('requestId'))
                if waiter:waiter.put(item)
        finally:
            with self._pending_lock:
                for waiter in self._pending.values():waiter.put({'error':'iPhone 采集模块已退出，请重新检测设备。'})
    def call(self,command,timeout=20,**arguments):
        with self._operation:
            if self.process.poll() is not None:raise RuntimeError('iPhone 采集模块已退出，请重新检测设备。')
            self._sequence+=1;request_id=self._sequence;waiter=queue.Queue()
            with self._pending_lock:self._pending[request_id]=waiter
            try:
                self.process.stdin.write(json.dumps({'requestId':request_id,'command':command,**arguments},ensure_ascii=False)+'\n');self.process.stdin.flush()
                try:result=waiter.get(timeout=timeout)
                except queue.Empty:raise RuntimeError('等待采集模块响应超时，请检查系统权限提示后重试。')
                if result.get('error'):raise RuntimeError(result['error'])
                result.pop('requestId',None);return result
            except (BrokenPipeError,OSError):raise RuntimeError('iPhone 采集连接已断开，请重新检测设备。')
            finally:
                with self._pending_lock:self._pending.pop(request_id,None)
    def close(self):
        if self.process.poll() is None:
            try:self.call('shutdown',timeout=5)
            except RuntimeError:self.process.terminate()
            try:self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:self.process.kill();self.process.wait()
        self._reader.join(timeout=1)
        self.process.stdin.close();self.process.stdout.close()
