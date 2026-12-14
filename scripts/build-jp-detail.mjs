// 日本全 47 都道府县的市区町村及政令指定都市的区：从国土数値情報「行政区域データ N03」（国土交通省，政府标准利用规约）生成节点与几何。
// 用法：node scripts/build-jp-detail.mjs [N03 geojson 所在目录，默认 data/private/n03]
// 先运行 build-jp.mjs（它会清掉所有 geo.jp- 节点再重建），再运行本脚本；可重复执行。
// 出处：国土交通省 国土数値情報（行政区域データ）を加工して作成。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { geoArea } from 'd3-geo';

const dir = process.argv[2] || 'data/private/n03';
const SEED = new URL('../seed/nodes.public.json', import.meta.url);
const GEO = new URL('../web/public/geo/jp/', import.meta.url);
const ORIG = new URL('../data/private/geo-orig/jp/', import.meta.url);
const NOTE = '行政区划轮廓：国土交通省 国土数値情報（行政区域データ N03，2024-01-01）を加工して作成；名称为日文汉字（已转简体写法的除外）；边界为简化示意。';

// 确定无误的日文旧字/繁体 → 简体映射（保守映射，不改变专有和制汉字）
const CHAR_MAP = {
  桜: '樱', 沢: '泽', 浜: '滨', 島: '岛', 広: '广', 岡: '冈', 児: '儿', 竜: '龙',
  亀: '龟', 鳥: '鸟', 鳴: '鸣', 豊: '丰', 練: '练', 門: '门', 東: '东', 関: '关',
  戸: '户', 見: '见', 緑: '绿', 渋: '涩', 県: '县', 辺: '边', 塩: '盐', 塚: '冢',
  橋: '桥', 鶴: '鹤', 国: '国', 館: '馆', 葉: '叶', 長: '长', 馬: '马', 魚: '鱼',
  雲: '云', 風: '风', 飛: '飞', 飯: '饭', 養: '养', 鈴: '铃', 鉄: '铁', 銀: '银',
  銅: '铜', 鏡: '镜', 陽: '阳', 陰: '阴', 陸: '陆', 隠: '隐', 須: '须', 賀: '贺',
  倉: '仓', 崎: '崎', ヶ: 'ケ', 縄: '绳', 児: '儿', 潟: '潟', 堺: '堺',
};
const WORD_MAP = { さいたま市: '埼玉市', つくば市: '筑波市', つくばみらい市: '筑波未来市', いわき市: '磐城市', むつ市: '陆奥市', えびの市: '虾野市', あきる野市: '秋留野市', みどり市: '绿市', かつらぎ町: '葛城町', さつま町: '萨摩町' };
const zhName = (ja) => WORD_MAP[ja] || [...ja].map((c) => CHAR_MAP[c] || c).join('');
const zhSort = new Intl.Collator('zh-Hans-CN-u-co-pinyin');

// ---- 几何整理 ----
const dedupe = (r) => r.filter((p, i) => i === 0 || p[0] !== r[i - 1][0] || p[1] !== r[i - 1][1]);
const big = (r) => geoArea({ type: 'Polygon', coordinates: [r] }) > 2 * Math.PI;
function clean(polys, dec = 4) {
  const k = 10 ** dec, rd = (n) => Math.round(n * k) / k;
  const ring = (r) => { const q = dedupe(r.map((p) => [rd(p[0]), rd(p[1])])); if (q.length >= 3 && (q[0][0] !== q.at(-1)[0] || q[0][1] !== q.at(-1)[1])) q.push(q[0]); return q.length >= 4 ? q : null; };
  const poly = (rs) => { const q = rs.map(ring); if (!q[0]) return null; const fix = (r, i) => { if (!r) return null; const a = geoArea({ type: 'Polygon', coordinates: [r] }); if (a < 1e-12 || Math.abs(a - 4 * Math.PI) < 1e-12) return null; return (i === 0) === big(r) ? r.slice().reverse() : r; }; const out = q.map((r, i) => fix(r, i)); return out[0] ? out.filter(Boolean) : null; };
  const ps = polys.map(poly).filter(Boolean); if (!ps.length) return null;
  return ps.length === 1 ? { type: 'Polygon', coordinates: ps[0] } : { type: 'MultiPolygon', coordinates: ps };
}
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

// ---- 读全 47 县 N03，按行政区划代码归并 ----
const munis = new Map();
for (let i = 1; i <= 47; i++) {
  const p = String(i).padStart(2, '0');
  const d = JSON.parse(readFileSync(`${dir}/N03-20240101_${p}.geojson`, 'utf8'));
  for (const f of d.features) {
    const q = f.properties, code = q.N03_007;
    if (!code || code.endsWith('000') || !q.N03_004 || !f.geometry) continue;
    const m = munis.get(code) ?? munis.set(code, { code, pref: p, city: q.N03_004, ward: q.N03_005 || null, polys: [] }).get(code);
    m.polys.push(...polysOf(f.geometry));
  }
}

// ---- 种子 ----
const doc = JSON.parse(readFileSync(SEED, 'utf8'));
const mine = (n) => /^geo\.jp-\d{5}$/.test(n.id) || /^geo\.jp-\d{2}-[a-z]+-\d{5}$/.test(n.id) || n.id === 'geo.jp-35-shimonoseki';
doc.nodes = doc.nodes.filter((n) => !mine(n));
const byId = new Map(doc.nodes.map((n) => [n.id, n]));

// 东京 23 区已有节点映射
const WARD13 = Object.fromEntries(['chiyoda', 'chuo', 'minato', 'shinjuku', 'bunkyo', 'taito', 'sumida', 'koto', 'shinagawa', 'meguro', 'ota', 'setagaya', 'shibuya', 'nakano', 'suginami', 'toshima', 'kita', 'arakawa', 'itabashi', 'nerima', 'adachi', 'katsushika', 'edogawa'].map((s, i) => [String(13101 + i), `geo.jp-13-${s}`]));

// 20 个政令指定都市：按 (pref, 日文市名) 匹配已有节点
const DESIGNATED_IDS = new Set([
  'geo.jp-01-sapporo', 'geo.jp-04-sendai', 'geo.jp-11-saitama', 'geo.jp-12-chiba',
  'geo.jp-14-yokohama', 'geo.jp-14-kawasaki', 'geo.jp-14-sagamihara', 'geo.jp-15-niigata',
  'geo.jp-22-shizuoka', 'geo.jp-22-hamamatsu', 'geo.jp-23-nagoya', 'geo.jp-26-kyoto',
  'geo.jp-27-osaka', 'geo.jp-27-sakai', 'geo.jp-28-kobe', 'geo.jp-33-okayama',
  'geo.jp-34-hiroshima', 'geo.jp-40-kitakyushu', 'geo.jp-40-fukuoka', 'geo.jp-43-kumamoto',
]);
const designatedByKey = new Map(); // `${pref}:${jaCity}` → cityNodeId
const existingCityByKey = new Map(); // `${pref}:${jaCity}` → existing node (县厅所在地等)
for (const n of doc.nodes) {
  if (!/^geo\.jp-\d{2}-[a-z]+$/.test(n.id) || n.kind !== 'city') continue;
  const pref = n.id.slice(7, 9);
  const ja = (n.name_local || '').split(' / ')[1];
  if (!ja) continue;
  if (DESIGNATED_IDS.has(n.id)) designatedByKey.set(`${pref}:${ja}`, n.id);
  else existingCityByKey.set(`${pref}:${ja}`, n);
}

const add = [], feats = new Map();
const put = (file, f) => { if (!feats.has(file)) feats.set(file, []); feats.get(file).push(f); };
const mk = (id, parent, kind, name, jaName, code, i) => {
  const n = { id, parent_id: parent, realm: 'geo', kind, name, ...(jaName && jaName !== name ? { name_local: jaName } : {}), sort_order: i, detail: { 类型: kind === 'district' && /区$/.test(jaName) ? '区' : /市$/.test(jaName) ? '市' : /町$/.test(jaName) ? '町' : /村$/.test(jaName) ? '村' : '区', 行政区划代码: code, 画面说明: NOTE } };
  add.push(n); byId.set(id, n); return n;
};
const geomOf = (m) => clean(m.polys);
const union = (list) => clean(list.flatMap((m) => m.polys));

// 1) 东京 23 区 + 20 个政令指定都市的区
const designatedWards = new Map(); // cityNodeId → [m...]
for (const [code, m] of [...munis].sort(([a], [b]) => (a < b ? -1 : 1))) {
  if (m.pref === '13' && WARD13[code]) {
    const n = byId.get(WARD13[code]);
    const g = geomOf(m);
    if (n && g) put('JP-13.json', { type: 'Feature', properties: { adcode: n.id, name: n.name }, geometry: g });
    continue;
  }
  const cityNodeId = designatedByKey.get(`${m.pref}:${m.city}`);
  if (cityNodeId && m.ward) {
    const list = designatedWards.get(cityNodeId) ?? designatedWards.set(cityNodeId, []).get(cityNodeId);
    const n = mk(`${cityNodeId}-${code}`, cityNodeId, 'district', zhName(m.ward), m.ward, code, list.length);
    list.push(m);
    const g = geomOf(m);
    if (g) put(`${cityNodeId}.json`, { type: 'Feature', properties: { adcode: n.id, name: n.name }, geometry: g });
  }
}

// 2) 20 个政令指定都市本身的合并轮廓放进所属都道府县文件
for (const [key, cityNodeId] of designatedByKey) {
  const pref = key.split(':')[0];
  const list = designatedWards.get(cityNodeId);
  const n = byId.get(cityNodeId);
  if (n && list?.length) {
    const g = union(list);
    if (g) put(`JP-${pref}.json`, { type: 'Feature', properties: { adcode: n.id, name: n.name }, geometry: g });
  }
}

// 3) 其余全部市区町村（包括复用 31 个县厅所在地节点）
const others = [...munis.values()].filter((m) => {
  if (m.pref === '13' && WARD13[m.code]) return false;
  if (designatedByKey.has(`${m.pref}:${m.city}`) && m.ward) return false;
  return true;
});
others.sort((a, b) => (a.code < b.code ? -1 : 1));
const cnt = {};
for (const m of others) {
  const pn = `geo.jp-${m.pref}`;
  cnt[pn] = (cnt[pn] ?? 0) + 1;
  let n = existingCityByKey.get(`${m.pref}:${m.city}`);
  if (n) {
    n.detail = { ...(n.detail || {}), 类型: '市', 行政区划代码: m.code, 画面说明: NOTE };
  } else {
    n = mk(`geo.jp-${m.code}`, pn, /市$/.test(m.city) ? 'city' : 'district', zhName(m.city), m.city, m.code, cnt[pn]);
  }
  const g = geomOf(m);
  if (n && g) put(`JP-${m.pref}.json`, { type: 'Feature', properties: { adcode: n.id, name: n.name }, geometry: g });
}

doc.nodes.push(...add);
doc._version += 1;
writeFileSync(SEED, JSON.stringify(doc, null, 2) + '\n');

mkdirSync(GEO, { recursive: true });
mkdirSync(ORIG, { recursive: true });
let bytes = 0;
for (const [file, fs] of feats) {
  const txt = JSON.stringify({ type: 'FeatureCollection', features: fs });
  writeFileSync(new URL(file, GEO), txt);
  writeFileSync(new URL(file, ORIG), txt);
  bytes += txt.length;
}
console.log(`日本新增节点 ${add.length}，几何文件 ${feats.size} 个共 ${(bytes / 1e6).toFixed(2)} MB，种子版本 ${doc._version}，总节点 ${doc.nodes.length}`);
