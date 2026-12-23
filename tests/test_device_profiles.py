import pathlib,sys,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'local'))
from device_profiles import DeviceProfiles,usb_fingerprint,inventory_fingerprint
from bp_round import BPRound

def usb(serial):return {'USB Product Name':'iPhone','USB Serial Number':serial}

class DeviceProfileTests(unittest.TestCase):
 def test_identity_is_physical_not_phone_name(self):
  first=usb_fingerprint([usb('test-physical-device-A')]);second=usb_fingerprint([usb('test-physical-device-B')])
  self.assertNotEqual(first,second);self.assertEqual(first,usb_fingerprint([usb('test-physical-device-A')]))
  self.assertNotIn('test-physical-device',first)
 def test_ambiguous_usb_and_multiple_screens_rejected(self):
  self.assertIsNone(usb_fingerprint([usb('one'),usb('two')]))
  self.assertIsNone(usb_fingerprint([]))
  self.assertIsNone(inventory_fingerprint([{'id':'one'},{'id':'two'}],usb_fingerprint([usb('one')])) )
 def test_binding_survives_restart_and_does_not_follow_other_phone(self):
  with tempfile.TemporaryDirectory() as directory:
   identity=usb_fingerprint([usb('one')]);store=DeviceProfiles(directory);store.bind(identity)
   restored=DeviceProfiles(directory)
   self.assertEqual(restored.get(identity)['profile'],'ranked-wide-v1')
   self.assertTrue(restored.has_auto_connect());self.assertTrue(restored.get(identity)['autoSync'])
   self.assertIsNone(restored.get(usb_fingerprint([usb('two')])))
   self.assertNotIn('"one"',restored.path.read_text())
 def test_missing_physical_id_never_binds(self):
  with tempfile.TemporaryDirectory() as directory:
   with self.assertRaises(ValueError):DeviceProfiles(directory).bind(None)
 def test_bp_round_ignores_transient_miss_and_resets_after_game(self):
  tracker=BPRound();first=tracker.observe(True,0)
  self.assertEqual(first,tracker.observe(False,1));self.assertEqual(first,tracker.observe(True,3))
  tracker.observe(False,5);self.assertNotEqual(first,tracker.observe(True,25))

if __name__=='__main__':unittest.main()
