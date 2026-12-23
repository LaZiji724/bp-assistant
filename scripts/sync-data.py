"""Fetch public roster, factual relation IDs, and portraits from Tencent's official site."""
import json,re,urllib.request,concurrent.futures,pathlib,datetime
ROOT=pathlib.Path(__file__).resolve().parents[1]; OUT=ROOT/'dist'; (OUT/'assets').mkdir(exist_ok=True)
def get(url):
    req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})
    return urllib.request.urlopen(req,timeout=18).read()
roster=json.loads(get('https://pvp.qq.com/web201605/js/herolist.json'))
groups={
'front':'廉颇 庄周 刘禅 白起 夏侯惇 项羽 程咬金 刘邦 牛魔 张飞 东皇太一 苏烈 盾山 猪八戒 蒙恬 梦奇 亚瑟 铠',
'cc':'廉颇 墨子 妲己 刘禅 钟无艳 白起 夏侯惇 甄姬 达摩 项羽 武则天 关羽 王昭君 张良 不知火舞 牛魔 后羿 张飞 钟馗 东皇太一 鬼谷子 苏烈 弈星 孙策 盾山 西施 鲁班大师 金蝉 海月',
'engage':'廉颇 白起 达摩 关羽 牛魔 张飞 鬼谷子 苏烈 孙策 鲁班大师 赵云 吕布',
'peel':'张飞 牛魔 蔡文姬 太乙真人 大乔 盾山 瑶 桑启 孙膑 庄周 王昭君 张良 鲁班大师',
'heal':'蔡文姬 桑启 扁鹊 杨玉环 曹操 程咬金 芈月 猪八戒 狂铁 貂蝉 高渐离 典韦 大司命',
'dive':'赵云 阿轲 孙悟空 宫本武藏 李白 露娜 韩信 兰陵王 花木兰 不知火舞 娜可露露 关羽 哪吒 诸葛亮 百里玄策 公孙离 裴擒虎 元歌 孙策 司马懿 上官婉儿 云中君 曜 马超 镜 澜 暃 云缨 姬小满 亚连 影',
'poke':'墨子 小乔 嬴政 周瑜 武则天 姜子牙 王昭君 干将莫邪 百里守约 女娲 沈梦溪 伽罗 米莱狄 海诺',
'carry':'孙尚香 鲁班七号 马可波罗 狄仁杰 后羿 李元芳 虞姬 黄忠 百里守约 公孙离 伽罗 蒙犽 艾琳 戈娅 莱西奥 敖隐 苍 狄仁杰',
'antiTank':'吕布 貂蝉 马可波罗 鲁班七号 狄仁杰 伽罗 典韦 老夫子',
'mobile':'赵云 孙尚香 阿轲 孙悟空 宫本武藏 李白 马可波罗 露娜 韩信 兰陵王 花木兰 不知火舞 娜可露露 关羽 诸葛亮 百里玄策 公孙离 裴擒虎 元歌 司马懿 上官婉儿 云中君 曜 马超 镜 澜 暃 姬小满 亚连 戈娅 莱西奥 敖隐',
'magic':'小乔 墨子 妲己 嬴政 高渐离 孙膑 扁鹊 芈月 周瑜 甄姬 武则天 貂蝉 露娜 姜子牙 王昭君 张良 不知火舞 钟馗 诸葛亮 干将莫邪 女娲 杨玉环 弈星 米莱狄 司马懿 沈梦溪 上官婉儿 嫦娥 西施 司空震 艾琳 金蝉 海月 海诺',
'easy':'亚瑟 妲己 小乔 安琪拉 后羿 鲁班七号 狄仁杰 王昭君 张飞 庄周 蔡文姬 刘禅 项羽 白起 夏侯惇 铠 典韦 甄姬',
'hard':'镜 露娜 元歌 马超 公孙离 韩信 李白 不知火舞 上官婉儿 百里玄策 裴擒虎 花木兰 关羽',
}
groups['magic']+=' 安琪拉'
sets={k:set(v.split()) for k,v in groups.items()}
known=set('廉颇 小乔 赵云 墨子 妲己 嬴政 孙尚香 鲁班七号 庄周 刘禅 高渐离 阿轲 钟无艳 孙膑 扁鹊 孙悟空 白起 芈月 吕布 周瑜 夏侯惇 甄姬 曹操 典韦 宫本武藏 李白 马可波罗 狄仁杰 达摩 项羽 武则天 老夫子 关羽 貂蝉 安琪拉 程咬金 露娜 姜子牙 刘邦 韩信 王昭君 兰陵王 花木兰 张良 不知火舞 娜可露露 橘右京 亚瑟 牛魔 后羿 刘备 张飞 李元芳 虞姬 钟馗 杨戬 雅典娜 蔡文姬 太乙真人 哪吒 诸葛亮 黄忠 大乔 东皇太一 干将莫邪 鬼谷子 铠 百里守约 百里玄策 苏烈 梦奇 女娲 明世隐 公孙离 杨玉环 裴擒虎 弈星 狂铁 米莱狄 元歌 孙策 司马懿 盾山 伽罗 沈梦溪 李信 上官婉儿 嫦娥 猪八戒 盘古 瑶 云中君 曜 马超 西施 鲁班大师 蒙犽 镜 蒙恬 阿古朵 夏洛特 澜 司空震 艾琳 云缨 金蝉 暃 桑启 戈娅 海月 赵怀真 莱西奥 姬小满 亚连 朵莉亚 海诺 敖隐 大司命 少司缘 影 苍'.split())
def one(h):
    id=h['ename']; name=h['cname']; relations={}; difficulty=2
    try:
        raw=get(f'https://pvp.qq.com/web201605/herodetail/{id}.shtml'); s=raw.decode('gb18030',errors='replace')
        for key,num in [('synergy',1),('counters',2),('counteredBy',3)]:
            m=re.search(r'class="hr'+str(num)+r' icon.*?<ul>(.*?)</ul>',s,re.S)
            relations[key]=list(dict.fromkeys(map(int,re.findall(r'href="(\d+)\.shtml"',m.group(1))))) if m else []
    except Exception: pass
    try:
        image=get(f'https://game.gtimg.cn/images/yxzj/img201606/heroimg/{id}/{id}.jpg'); (OUT/'assets'/f'{id}.jpg').write_bytes(image)
    except Exception: pass
    return dict(id=id,name=name,pinyin=h.get('id_name',''),roles=[int(x) for x in h.get('roles','').split('|') if x.isdigit()],tags=[k for k,v in sets.items() if name in v and k not in ['easy','hard']],difficulty=1 if name in sets['easy'] else 3 if name in sets['hard'] else 2,reviewed=name in known,source=f'https://pvp.qq.com/web201605/herodetail/{id}.shtml',**relations)
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool: data=list(pool.map(one,roster))
from zoneinfo import ZoneInfo
result={'updated':datetime.datetime.now(ZoneInfo('Asia/Shanghai')).date().isoformat(),'source':'https://pvp.qq.com/web201605/js/herolist.json','heroes':data}
(OUT/'data.js').write_text('window.BP_DATA = '+json.dumps(result,ensure_ascii=False,separators=(',',':'))+';\n')
print(json.dumps({'heroes':len(data),'reviewed':sum(h['reviewed'] for h in data),'portraits':len(list((OUT/'assets').glob('*.jpg'))),'relationRecords':sum(bool(h.get('counters')) for h in data)}))
