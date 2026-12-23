import unittest,pathlib,sys,tempfile,concurrent.futures
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'local'))
from capture_bridge import CaptureBridge

class BridgeTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();p=pathlib.Path(self.temp.name)/'helper'
  p.write_text('#!'+sys.executable+'\n'+'''import sys,json
for line in sys.stdin:
 request=json.loads(line);command=request['command'];reply={'requestId':request['requestId']}
 if command=='list':reply.update({'devices':[{'id':'ios-screen:test','name':'Test iPhone'}]})
 elif command=='invalid':reply['error']='设备不存在'
 elif command=='crash':sys.exit(2)
 else:reply.update({'ok':True,'echo':request.get('value')})
 print('driver diagnostic line',flush=True)
 print(json.dumps(reply),flush=True)
 if command=='shutdown':sys.exit(0)
''');p.chmod(0o755);self.bridge=CaptureBridge(p,pathlib.Path(self.temp.name)/'frame.jpg')
 def tearDown(self):self.bridge.close();self.temp.cleanup()
 def test_discovery_and_start_share_process(self):
  first=self.bridge.call('list');pid=self.bridge.process.pid
  second=self.bridge.call('list');self.assertEqual(first,second)
  self.assertTrue(self.bridge.call('start',device=first['devices'][0]['id'])['ok']);self.assertEqual(pid,self.bridge.process.pid)
 def test_concurrent_replies_are_matched(self):
  with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
   values=list(pool.map(lambda n:self.bridge.call('echo',value=n)['echo'],range(8)))
  self.assertEqual(values,list(range(8)))
 def test_native_error_is_preserved(self):
  with self.assertRaisesRegex(RuntimeError,'设备不存在'):self.bridge.call('invalid')
 def test_native_exit_does_not_leave_request_hanging(self):
  with self.assertRaisesRegex(RuntimeError,'已退出|断开'):self.bridge.call('crash',timeout=2)
if __name__=='__main__':unittest.main()
