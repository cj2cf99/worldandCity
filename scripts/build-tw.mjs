// 台湾省各县市节点与几何：从 taiwan-atlas (counties-10t.json，WGS84) 生成，
// 节点写入 seed/nodes.public.json（挂在 geo.cn-tw 下），几何写入 web/public/geo/cn/710000.json。
// 几何文件不入库，可重复执行。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { feature } from 'topojson-client';
import { geoArea } from 'd3-geo';

const SEED = new URL('../seed/nodes.public.json', import.meta.url);
const GEO = new URL('../web/public/geo/cn/', import.meta.url);
const ORIG = new URL('../data/private/geo-orig/cn/', import.meta.url);
const CACHE = new URL('../data/private/tw-counties-10t.json', import.meta.url);
const URL_SRC = 'https://cdn.jsdelivr.net/npm/taiwan-atlas/counties-10t.json';

const ZH_NAME = {
  '09007': '连江县', '09020': '金门县',
  '10002': '宜兰县', '10004': '新竹县', '10005': '苗栗县',
  '10007': '彰化县', '10008': '南投县', '10009': '云林县',
  '10010': '嘉义县', '10013': '屏东县', '10014': '台东县',
  '10015': '花莲县', '10016': '澎湖县', '10017': '基隆市',
  '10018': '新竹市', '10020': '嘉义市',
  '63000': '台北市', '64000': '高雄市', '65000': '新北市',
  '66000': '台中市', '67000': '台南市', '68000': '桃园市',
};

const inv = (p) => geoArea({ type: 'Polygon', coordinates: p }) > 2 * Math.PI;
const flip = (p) => p.map((r) => r.slice().reverse());
const fixGeom = (g) => {
  if (g.type === 'Polygon') return { type: 'Polygon', coordinates: inv(g.coordinates) ? flip(g.coordinates) : g.coordinates };
  return { type: 'MultiPolygon', coordinates: g.coordinates.map((p) => (inv(p) ? flip(p) : p)) };
};
const r4 = (n) => Math.round(n * 10000) / 10000;
const round = (c) => (typeof c[0] === 'number' ? c.map(r4) : c.map(round));

const force = process.argv.includes('--force');
let topo;
if (!force && existsSync(CACHE)) {
  topo = JSON.parse(readFileSync(CACHE, 'utf8'));
} else {
  const res = await fetch(URL_SRC);
  if (!res.ok) throw new Error(`下载台湾地图失败: HTTP ${res.status}`);
  topo = await res.json();
  mkdirSync(new URL('../data/private/', import.meta.url), { recursive: true });
  writeFileSync(CACHE, JSON.stringify(topo));
}

const fc = feature(topo, topo.objects.counties);
const zhSort = new Intl.Collator('zh-Hans-CN-u-co-pinyin');

const items = fc.features.map((f) => {
  const code = String(f.properties.COUNTYCODE).padStart(5, '0');
  const name = ZH_NAME[code];
  if (!name) throw new Error(`未知台湾县市代码: ${code} (${f.properties.COUNTYNAME})`);
  const eng = f.properties.COUNTYENG || name;
  const trad = f.properties.COUNTYNAME || name;
  const geom = fixGeom({ type: f.geometry.type, coordinates: round(f.geometry.coordinates) });
  return { code, id: `geo.cn-tw-${code}`, name, name_local: `${eng} / ${trad}`, geom };
}).sort((a, b) => zhSort.compare(a.name, b.name));

const outFc = {
  type: 'FeatureCollection',
  rewound: true,
  features: items.map((x) => ({
    type: 'Feature',
    properties: { adcode: x.id, name: x.name },
    geometry: x.geom,
  })),
};

mkdirSync(GEO, { recursive: true });
mkdirSync(ORIG, { recursive: true });
writeFileSync(new URL('710000.json', GEO), JSON.stringify(outFc));
writeFileSync(new URL('710000.json', ORIG), JSON.stringify(outFc));

const doc = JSON.parse(readFileSync(SEED, 'utf8'));
doc.nodes = doc.nodes.filter((n) => !/^geo\.cn-tw-/.test(n.id));
items.forEach((x, i) => {
  doc.nodes.push({
    id: x.id,
    parent_id: 'geo.cn-tw',
    realm: 'geo',
    kind: 'city',
    name: x.name,
    name_local: x.name_local,
    sort_order: i,
    detail: { 类型: x.name.endsWith('市') ? '市' : '县', 行政区划代码: x.code },
  });
});
doc._version += 1;
writeFileSync(SEED, JSON.stringify(doc, null, 2) + '\n');
console.log(`台湾县市 ${items.length} 个，已生成 710000.json，种子版本 ${doc._version}`);
