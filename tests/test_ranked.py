import json,pathlib,sys,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'local'))
from ranked import read_ranked_frame,assign_lanes,header_state
from PIL import Image

FIXTURES=ROOT/'tests/fixtures'
HEADER=[{'text':'请选择您的游走英雄','box':[.44,.01,.12,.03]}]

class RankedTests(unittest.TestCase):
 def test_non_bp_header(self):
  self.assertFalse(header_state([{'text':'排位赛','box':[.44,.01,.12,.03]}])[0])
  self.assertEqual(header_state(HEADER)[:2],(True,5))

 def test_ambiguous_lane_stays_unknown(self):
  matches=[{'id':135,'kind':'ally','slot':None}]
  self.assertIsNone(assign_lanes(matches)[0]['slot'])
  self.assertEqual(assign_lanes(matches,5)[0]['slot'],0)

 @unittest.skipUnless((FIXTURES/'bp-ranked-final.png').exists(),'private local fixture unavailable')
 def test_actual_final_screenshot(self):
  result=read_ranked_frame(FIXTURES/'bp-ranked-final.png')
  self.assertTrue(result['active']);self.assertEqual(result['ownLane'],5)
  team={(m['kind'],m['slot']):m for m in result['matches'] if m['kind']!='ban'}
  expected={('ally',0):'项羽',('ally',1):'裴擒虎',('ally',2):'妲己',('ally',3):'虞姬',('enemy',0):'司空震',('enemy',1):'赵云',('enemy',2):'小乔',('enemy',3):'后羿',('enemy',4):'明世隐'}
  self.assertEqual({key:m['name'] for key,m in team.items()},expected)
  self.assertTrue(all(m['lockedEvidence'] for m in team.values()))
  self.assertTrue(all(m['slotSource']=='corner-icon' for m in team.values() if m['kind']=='ally'))
  self.assertNotIn(('ally',4),team)
  self.assertIn('禁用阶段已结束',result['warning'])

 @unittest.skipUnless((FIXTURES/'bp-ranked-screen.jpg').exists(),'private local fixture unavailable')
 def test_previous_frame_does_not_invent_last_enemy(self):
  r=read_ranked_frame(FIXTURES/'bp-ranked-screen.jpg')
  self.assertEqual(len([m for m in r['matches'] if m['kind']!='ban']),8)
  self.assertNotIn(501,[m['id'] for m in r['matches']])

 @unittest.skipUnless((FIXTURES/'bp-ranked-final.png').exists(),'private local fixture unavailable')
 def test_other_stage_and_aspect_rejected(self):
  self.assertFalse(read_ranked_frame(FIXTURES/'bp-ranked-final.png',texts=[])['active'])
  self.assertFalse(read_ranked_frame(ROOT/'dist/assets/106.jpg',texts=HEADER)['active'])

 @unittest.skipUnless((FIXTURES/'bp-ranked-final.png').exists(),'private local fixture unavailable')
 def test_replaced_hero_and_unconfirmed_marker(self):
  # Change hero identity and remove its check independently. This must not replay
  # saved team labels or infer confirmation from the recognized portrait.
  with tempfile.TemporaryDirectory() as directory:
   image=Image.open(FIXTURES/'bp-ranked-final.png').resize((2048,943)).convert('RGB')
   image.paste(Image.open(ROOT/'dist/assets/171.jpg').resize((108,108)),(1803,714))
   from PIL import ImageDraw
   ImageDraw.Draw(image).rectangle((1835,824,1880,855),fill='#234568')
   path=pathlib.Path(directory)/'changed.jpg';image.save(path,quality=95)
   r=read_ranked_frame(path,texts=HEADER)
   changed=next(m for m in r['matches'] if m.get('seat')==4 and m['kind']=='enemy')
   self.assertEqual(changed['name'],'张飞');self.assertFalse(changed['lockedEvidence'])
   self.assertNotIn(501,[m['id'] for m in r['matches']])

 @unittest.skipUnless((FIXTURES/'bp-ranked-gold.jpg').exists(),'private local fixture unavailable')
 def test_own_gold_confirmation_and_explicit_preselect(self):
  r=read_ranked_frame(FIXTURES/'bp-ranked-gold.jpg',trusted_layout=True)
  self.assertEqual(r['ownLane'],5)
  own=next(m for m in r['matches'] if m['id']==114)
  self.assertTrue(own['lockedEvidence']);self.assertEqual(own['slot'],4)
  pre=next(m for m in r['matches'] if m['id']==131)
  self.assertEqual(pre['kind'],'preselect');self.assertFalse(pre['lockedEvidence']);self.assertTrue(pre['preselectEvidence'])

 @unittest.skipUnless((FIXTURES/'bp-ranked-final.png').exists(),'private local fixture unavailable')
 def test_bound_layout_reads_positions_before_two_locks(self):
  with tempfile.TemporaryDirectory() as directory:
   image=Image.open(FIXTURES/'bp-ranked-final.png').resize((2048,943)).convert('RGB')
   from PIL import ImageDraw
   draw=ImageDraw.Draw(image)
   for x in [170,1836]:
    for y in [106,258,410,562,714]:draw.rectangle((x,y+100,x+42,y+130),fill='#234568')
   path=pathlib.Path(directory)/'no-checks.jpg';image.save(path,quality=95)
   self.assertFalse(read_ranked_frame(path,texts=HEADER)['active'])
   result=read_ranked_frame(path,texts=HEADER,trusted_layout=True)
   self.assertTrue(result['active']);self.assertEqual(len([m for m in result['matches'] if m['kind']!='ban']),9)
   self.assertTrue(all(not m['lockedEvidence'] for m in result['matches']))

if __name__=='__main__':unittest.main()
