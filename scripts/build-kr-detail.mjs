// 韩国 17 个一级行政区下的 250 个市／郡／区节点与几何：
// 来源：github.com/southkorea/southkorea-maps（KOSTAT 2018 统计厅行政区划，WGS84）。
// 节点写入 seed/nodes.public.json（挂在 geo.kr-XX 下），几何写入 web/public/geo/adm1/geo.kr-XX.json（不入库）。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { geoArea } from 'd3-geo';

const SEED = new URL('../seed/nodes.public.json', import.meta.url);
const GEO = new URL('../web/public/geo/adm1/', import.meta.url);
const ORIG = new URL('../data/private/geo-orig/adm1/', import.meta.url);
const CACHE = new URL('../data/private/kr-2018-geo.json', import.meta.url);
const URL_SRC = 'https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2018/json/skorea-municipalities-2018-geo.json';

const PREF_NODE = {
  '11': 'geo.kr-11', '21': 'geo.kr-26', '22': 'geo.kr-27', '23': 'geo.kr-28',
  '24': 'geo.kr-29', '25': 'geo.kr-30', '26': 'geo.kr-31', '29': 'geo.kr-50',
  '31': 'geo.kr-41', '32': 'geo.kr-42', '33': 'geo.kr-43', '34': 'geo.kr-44',
  '35': 'geo.kr-45', '36': 'geo.kr-46', '37': 'geo.kr-47', '38': 'geo.kr-48',
  '39': 'geo.kr-49',
};

const ZH = {
  11010: '钟路区', 11020: '中区', 11030: '龙山区', 11040: '城东区', 11050: '广津区',
  11060: '东大门区', 11070: '中浪区', 11080: '城北区', 11090: '江北区', 11100: '道峰区',
  11110: '芦原区', 11120: '恩平区', 11130: '西大门区', 11140: '麻浦区', 11150: '阳川区',
  11160: '江西区', 11170: '九老区', 11180: '衿川区', 11190: '永登浦区', 11200: '铜雀区',
  11210: '冠岳区', 11220: '瑞草区', 11230: '江南区', 11240: '松坡区', 11250: '江东区',
  21010: '中区', 21020: '西区', 21030: '东区', 21040: '影岛区', 21050: '釜山镇区',
  21060: '东莱区', 21070: '南区', 21080: '北区', 21090: '海云台区', 21100: '沙下区',
  21110: '金井区', 21120: '江西区', 21130: '莲堤区', 21140: '水营区', 21150: '沙上区', 21310: '机张郡',
  22010: '中区', 22020: '东区', 22030: '西区', 22040: '南区', 22050: '北区',
  22060: '寿城区', 22070: '达西区', 22310: '达城郡',
  23010: '中区', 23020: '东区', 23030: '南区', 23040: '延寿区', 23050: '南洞区',
  23060: '富平区', 23070: '桂阳区', 23080: '西区', 23310: '江华郡', 23320: '瓮津郡',
  24010: '东区', 24020: '西区', 24030: '南区', 24040: '北区', 24050: '光山区',
  25010: '东区', 25020: '中区', 25030: '西区', 25040: '儒城区', 25050: '大德区',
  26010: '中区', 26020: '南区', 26030: '东区', 26040: '北区', 26310: '蔚州郡',
  29010: '世宗市',
  31011: '水原市长安区', 31012: '水原市劝善区', 31013: '水原市八达区', 31014: '水原市灵通区',
  31021: '城南市寿井区', 31022: '城南市中院区', 31023: '城南市盆唐区',
  31030: '议政府市', 31041: '安养市万安区', 31042: '安养市东安区',
  31050: '富川市', 31060: '光明市', 31070: '平泽市', 31080: '东豆川市',
  31091: '安山市常绿区', 31092: '安山市檀园区',
  31101: '高阳市德阳区', 31103: '高阳市一山东区', 31104: '高阳市一山西区',
  31110: '果川市', 31120: '九里市', 31130: '南杨州市', 31140: '乌山市', 31150: '始兴市',
  31160: '军浦市', 31170: '义王市', 31180: '河南市',
  31191: '龙仁市处仁区', 31192: '龙仁市器兴区', 31193: '龙仁市水枝区',
  31200: '坡州市', 31210: '利川市', 31220: '安城市', 31230: '金浦市', 31240: '华城市',
  31250: '广州市', 31260: '杨州市', 31270: '抱川市', 31280: '骊州市',
  31350: '涟川郡', 31370: '加平郡', 31380: '杨平郡',
  32010: '春川市', 32020: '原州市', 32030: '江陵市', 32040: '东海市', 32050: '太白市',
  32060: '束草市', 32070: '三陟市', 32310: '洪川郡', 32320: '横城郡', 32330: '宁越郡',
  32340: '平昌郡', 32350: '旌善郡', 32360: '铁原郡', 32370: '华川郡', 32380: '杨口郡',
  32390: '麟蹄郡', 32400: '高城郡', 32410: '襄阳郡',
  33020: '忠州市', 33030: '堤川市',
  33041: '清州市上党区', 33042: '清州市西原区', 33043: '清州市兴德区', 33044: '清州市清原区',
  33320: '报恩郡', 33330: '沃川郡', 33340: '永同郡', 33350: '镇川郡', 33360: '槐山郡',
  33370: '阴城郡', 33380: '丹阳郡', 33390: '曾坪郡',
  34011: '天安市东南区', 34012: '天安市西北区',
  34020: '公州市', 34030: '保宁市', 34040: '牙山市', 34050: '瑞山市', 34060: '论山市',
  34070: '鸡龙市', 34080: '唐津市', 34310: '锦山郡', 34330: '扶余郡', 34340: '舒川郡',
  34350: '青阳郡', 34360: '洪城郡', 34370: '礼山郡', 34380: '泰安郡',
  35011: '全州市完山区', 35012: '全州市德津区',
  35020: '群山市', 35030: '益山市', 35040: '井邑市', 35050: '南原市', 35060: '金堤市',
  35310: '完州郡', 35320: '镇安郡', 35330: '茂朱郡', 35340: '长水郡', 35350: '任实郡',
  35360: '淳昌郡', 35370: '高敞郡', 35380: '扶安郡',
  36010: '木浦市', 36020: '丽水市', 36030: '顺天市', 36040: '罗州市', 36060: '光阳市',
  36310: '潭阳郡', 36320: '谷城郡', 36330: '求礼郡', 36350: '高兴郡', 36360: '宝城郡',
  36370: '和顺郡', 36380: '长兴郡', 36390: '康津郡', 36400: '海南郡', 36410: '灵岩郡',
  36420: '务安郡', 36430: '咸平郡', 36440: '灵光郡', 36450: '长城郡', 36460: '莞岛郡',
  36470: '珍岛郡', 36480: '新安郡',
  37011: '浦项市南区', 37012: '浦项市北区',
  37020: '庆州市', 37030: '金泉市', 37040: '安东市', 37050: '龟尾市', 37060: '荣州市',
  37070: '永川市', 37080: '尚州市', 37090: '闻庆市', 37100: '庆山市',
  37310: '军威郡', 37320: '义城郡', 37330: '青松郡', 37340: '英阳郡', 37350: '盈德郡',
  37360: '清道郡', 37370: '高灵郡', 37380: '星州郡', 37390: '漆谷郡', 37400: '醴泉郡',
  37410: '奉化郡', 37420: '蔚珍郡', 37430: '郁陵郡',
  38030: '晋州市', 38050: '统营市', 38060: '泗川市', 38070: '金海市', 38080: '密阳市',
  38090: '巨济市', 38100: '梁山市',
  38111: '昌原市义昌区', 38112: '昌原市城山区', 38113: '昌原市马山合浦区', 38114: '昌原市马山会原区', 38115: '昌原市镇海区',
  38310: '宜宁郡', 38320: '咸安郡', 38330: '昌宁郡', 38340: '固城郡', 38350: '南海郡',
  38360: '河东郡', 38370: '山清郡', 38380: '咸阳郡', 38390: '居昌郡', 38400: '陕川郡',
  39010: '济州市', 39020: '西归浦市',
};


const dedupe = (r) => r.filter((p, i) => i === 0 || p[0] !== r[i - 1][0] || p[1] !== r[i - 1][1]);
const big = (r) => geoArea({ type: 'Polygon', coordinates: [r] }) > 2 * Math.PI;
function cleanGeom(g, dec = 4) {
  const k = 10 ** dec, rd = (n) => Math.round(n * k) / k;
  const ring = (r) => { const q = dedupe(r.map((p) => [rd(p[0]), rd(p[1])])); if (q.length >= 3 && (q[0][0] !== q.at(-1)[0] || q[0][1] !== q.at(-1)[1])) q.push(q[0]); return q.length >= 4 ? q : null; };
  const poly = (rs) => {
    const q = rs.map(ring); if (!q[0]) return null;
    const fix = (r, i) => { if (!r) return null; const a = geoArea({ type: 'Polygon', coordinates: [r] }); if (a < 1e-10 || Math.abs(a - 4 * Math.PI) < 1e-10) return null; return (i === 0) === big(r) ? r.slice().reverse() : r; };
    const out = q.map((r, i) => fix(r, i)); return out[0] ? out.filter(Boolean) : null;
  };
  if (g.type === 'Polygon') { const p = poly(g.coordinates); return p && { type: 'Polygon', coordinates: p }; }
  const ps = g.coordinates.map(poly).filter(Boolean); return ps.length ? { type: 'MultiPolygon', coordinates: ps } : null;
}

const force = process.argv.includes('--force');
let raw;
if (!force && existsSync(CACHE)) {
  raw = JSON.parse(readFileSync(CACHE, 'utf8'));
} else {
  const res = await fetch(URL_SRC);
  if (!res.ok) throw new Error(`下载韩国行政区划失败: HTTP ${res.status}`);
  raw = await res.json();
  mkdirSync(new URL('../data/private/', import.meta.url), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(raw));
}

const zhSort = new Intl.Collator('zh-Hans-CN-u-co-pinyin');
const groups = new Map();
for (const f of raw.features) {
  const code = String(f.properties.code);
  const parentId = PREF_NODE[code.slice(0, 2)];
  if (!parentId) throw new Error(`未知韩国省级前缀: ${code}`);
  const name = ZH[code];
  if (!name) throw new Error(`缺少中文映射: ${code} ${f.properties.name} ${f.properties.name_eng}`);
  const eng = code === '32360' ? 'Cheorwon-gun' : f.properties.name_eng;
  const ko = f.properties.name;
  const geom = cleanGeom(f.geometry, 4);
  if (!geom) continue;
  if (!groups.has(parentId)) groups.set(parentId, []);
  groups.get(parentId).push({ id: `geo.kr-${code}`, parentId, code, name, name_local: `${eng} / ${ko}`, ko, geom });
}

const doc = JSON.parse(readFileSync(SEED, 'utf8'));
doc.nodes = doc.nodes.filter((n) => !/^geo\.kr-\d{5}$/.test(n.id));

mkdirSync(GEO, { recursive: true });
mkdirSync(ORIG, { recursive: true });

let total = 0, bytes = 0;
for (const [parentId, items] of [...groups].sort()) {
  items.sort((a, b) => zhSort.compare(a.name, b.name));
  items.forEach((x, i) => {
    doc.nodes.push({
      id: x.id,
      parent_id: parentId,
      realm: 'geo',
      kind: x.ko.endsWith('시') ? 'city' : 'district',
      name: x.name,
      name_local: x.name_local,
      sort_order: i,
      detail: { 类型: x.ko.endsWith('시') ? '市' : x.ko.endsWith('군') ? '郡' : '区', 行政区划代码: x.code },
    });
    total++;
  });
  const fc = {
    type: 'FeatureCollection',
    rewound: true,
    features: items.map((x) => ({
      type: 'Feature',
      properties: { adcode: x.id, name: x.name },
      geometry: x.geom,
    })),
  };
  const txt = JSON.stringify(fc);
  writeFileSync(new URL(`${parentId}.json`, GEO), txt);
  writeFileSync(new URL(`${parentId}.json`, ORIG), txt);
  bytes += txt.length;
}
doc._version += 1;
writeFileSync(SEED, JSON.stringify(doc, null, 2) + '\n');
console.log(`韩国二级节点 ${total} 个，几何文件 ${groups.size} 个共 ${(bytes / 1e6).toFixed(2)} MB，种子版本 ${doc._version}`);
