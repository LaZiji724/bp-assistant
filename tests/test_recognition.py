import unittest,sys,pathlib,tempfile,subprocess,json
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'local'))
from recognizer import validate_regions,recognize_texts,portrait_matches
class RecognitionTests(unittest.TestCase):
 def test_invalid_regions(self):
  for box in [[.9,0,.2,.1],[0,0,0,.2],[0,0,float('nan'),.1]]:
   with self.assertRaises(ValueError):validate_regions([{'kind':'ally','slot':0,'box':box}])
 def test_locked_vs_preselected(self):
  regions=[{'kind':'ally','slot':2,'box':[0,0,.5,1]},{'kind':'enemy','slot':3,'box':[.5,0,.5,1]}]
  texts=[{'text':'小乔','confidence':.99,'box':[.1,.2,.1,.1]},{'text':'预选','confidence':.99,'box':[.1,.5,.1,.1]},{'text':'后羿','confidence':.99,'box':[.6,.2,.1,.1]}]
  matches=recognize_texts(texts,regions)
  self.assertEqual(matches[0]['kind'],'preselect');self.assertFalse(matches[0]['lockedEvidence']);self.assertEqual(matches[1]['status'],'待确认')
  texts.append({'text':'已锁定','confidence':.99,'box':[.6,.5,.1,.1]})
  self.assertTrue(recognize_texts(texts,regions)[1]['lockedEvidence'])
 def test_ambiguous_and_low_confidence(self):
  r=[{'kind':'ally','slot':0,'box':[0,0,1,1]}]
  for text,conf in [('小乔',.3),('我想玩小乔或后羿',.99),('影响比赛',.99),('镜像',.99)]:
   self.assertEqual(recognize_texts([{'text':text,'confidence':conf,'box':[.1,.1,.3,.1]}],r),[])
 def test_portrait_fixture(self):
  regions=[{'kind':'ban','slot':0,'box':[0,0,1,1]}]
  result,warning=portrait_matches(ROOT/'dist/assets/106.jpg',regions,set())
  self.assertIsNone(warning);self.assertEqual(result[0]['name'],'小乔');self.assertEqual(result[0]['status'],'待确认');self.assertFalse(result[0]['lockedEvidence'])
 def test_native_ocr_fixture(self):
  from PIL import Image,ImageDraw,ImageFont
  with tempfile.TemporaryDirectory() as directory:
   path=pathlib.Path(directory)/'fixture.png';im=Image.new('RGB',(800,260),'white');d=ImageDraw.Draw(im);font=ImageFont.truetype('/System/Library/Fonts/STHeiti Medium.ttc',60);d.text((80,60),'小乔 已锁定',font=font,fill='black');im.save(path)
   p=subprocess.run([str(ROOT/'bin/phone-capture'),'--ocr',str(path)],capture_output=True,text=True,timeout=20)
   self.assertEqual(p.returncode,0,p.stderr);data=json.loads(p.stdout);matches=recognize_texts(data['texts'],[{'kind':'ally','slot':2,'box':[0,0,1,1]}]);self.assertEqual(matches[0]['name'],'小乔');self.assertEqual(matches[0]['lockedEvidence'],matches[0]['confidence']>=.75)
if __name__=='__main__':unittest.main()
