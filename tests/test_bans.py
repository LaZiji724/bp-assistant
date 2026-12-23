import pathlib,sys,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'local'))
from ranked import read_ranked_frame,draft_phase
from PIL import Image,ImageDraw
FIXTURES=ROOT/'tests/fixtures'

@unittest.skipUnless((FIXTURES/'bp-ranked-final.png').exists(),'private local fixture unavailable')
class BanTests(unittest.TestCase):
 def test_stage_order_distinguishes_ban_from_pick(self):
  self.assertEqual(draft_phase('请选择需要禁用的英雄'),'ban')
  self.assertEqual(draft_phase('等待其他玩家选择'),'pick')
  self.assertEqual(draft_phase('预选英雄'),'preselect')
 def test_all_original_bans_including_user_corrected_ninth(self):
  result=read_ranked_frame(FIXTURES/'bp-ranked-final.png')
  bans=[m for m in result['matches'] if m['kind']=='ban']
  self.assertEqual([m['name'] for m in bans],['张良','盾山','米莱狄','东皇太一','瑶','金蝉','兰陵王','李信','少司缘','大乔'])
  self.assertTrue(all(m['bannedEvidence'] for m in bans));self.assertTrue(result['bansComplete']);self.assertEqual(result['phase'],'pick')
 def test_bans_follow_images_when_slots_are_exchanged(self):
  with tempfile.TemporaryDirectory() as directory:
   im=Image.open(FIXTURES/'bp-ranked-final.png').resize((2048,943)).convert('RGB')
   first=im.crop((136,14,192,70));ninth=im.crop((1795,14,1851,70))
   im.paste(ninth,(136,14));im.paste(first,(1795,14))
   p=pathlib.Path(directory)/'swapped.png';im.save(p)
   result=read_ranked_frame(p);bans={m['slot']:m for m in result['matches'] if m['kind']=='ban'}
   self.assertEqual(bans[0]['name'],'少司缘');self.assertEqual(bans[8]['name'],'张良')
 def test_unknown_or_empty_ban_is_not_guessed(self):
  with tempfile.TemporaryDirectory() as directory:
   im=Image.open(FIXTURES/'bp-ranked-final.png').resize((2048,943)).convert('RGB')
   ImageDraw.Draw(im).rectangle((1795,14,1851,82),fill='#234568')
   p=pathlib.Path(directory)/'empty.png';im.save(p)
   self.assertFalse(any(m['kind']=='ban' and m['slot']==8 for m in read_ranked_frame(p)['matches']))
 def test_ban_preview_requires_confirmation_before_pick_stage(self):
  with tempfile.TemporaryDirectory() as directory:
   im=Image.open(FIXTURES/'bp-ranked-final.png').resize((2048,943)).convert('RGB')
   ImageDraw.Draw(im).rectangle((148,55,180,84),fill='#234568')
   p=pathlib.Path(directory)/'pending.png';im.save(p)
   texts=[{'text':'请选择需要禁用的英雄','box':[.44,.01,.12,.03]}]
   result=read_ranked_frame(p,texts=texts,trusted_layout=True)
   first=next(m for m in result['matches'] if m['kind']=='ban' and m['slot']==0)
   self.assertFalse(result['bansComplete']);self.assertFalse(first['bannedEvidence'])
   self.assertTrue(any(m['bannedEvidence'] for m in result['matches'] if m['kind']=='ban' and m['slot']!=0))
 @unittest.skipUnless((FIXTURES/'bp-ranked-gold.jpg').exists(),'private local fixture unavailable')
 def test_other_match_repeated_ban_keeps_both_slots(self):
  result=read_ranked_frame(FIXTURES/'bp-ranked-gold.jpg',trusted_layout=True)
  bans=[m for m in result['matches'] if m['kind']=='ban']
  self.assertEqual([m['slot'] for m in bans if m['name']=='张良'],[4,9])
  self.assertTrue(all(m['name']!='空空儿' for m in bans))

if __name__=='__main__':unittest.main()
