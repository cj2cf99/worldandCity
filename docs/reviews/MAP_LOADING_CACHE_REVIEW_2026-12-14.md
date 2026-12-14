# 地图分块加载、按需加载与本地缓存专项审核报告

- **审核日期**：2026-12-14（JST）
- **审核对象与范围**：世界与城市地图模块的分块加载、按需加载与本地缓存机制，涵盖：
  - 前端加载与渲染：`web/main.js`、`web/geo.js`、`web/layers.js`、`web/tiles.js`
  - 托管服务端与缓存头：`worker/host-handler.mjs`、`worker/api.mjs`
  - 数据下载、生成与优化脚本：`scripts/fetch-geo.mjs`、`scripts/fetch-cn-counties.mjs`、`scripts/build-tw.mjs`、`scripts/build-kr-detail.mjs`、`scripts/build-jp-detail.mjs`、`scripts/optimize-geo.mjs`、`scripts/build-cloud.mjs`
  - 地图分块资产：`web/public/geo/{cn,jp,adm1}/*.json`
- **基线**：Git 分支 `ui-f3.3-cosmos`，HEAD `13a5b9b`（含工作区新增中/日/台/韩全量详细地图改动）
- **审核方式**：静态源码逐行审查 + 节点/几何分块体积与 gzip 实测（未启动浏览器做实时网络抓包）
- **对照依据**：
  - 用户本次明确要求：① 确认分块加载和按需加载能够有效作用，防止一次过多加载；② 地图数据本地存在且最新时不需要下载，直接加载本地缓存。
  - 全局开发原则：单人自用、最简设计；原型及实现阶段区分首屏必要内容与按需/懒加载。
- **审核中是否改动源码**：否（仅生成本审核报告，无临时文件残留）
- **状态**：待用户确认

---

## 一、实际执行的命令与原样摘要

1. 统计全量地图分块文件数量、原始体积与 gzip 压缩后体积，并确认 Git 基线：
```text
GIT_HEAD: 13a5b9b BRANCH: ui-f3.3-cosmos
cn files: 364 rawMB: 20.08 gzMB: 4.65
jp files: 68 rawMB: 79.70 gzMB: 14.78
adm1 files: 212 rawMB: 14.89 gzMB: 3.48
TOP 12 LARGEST:
  jp/JP-01.json                raw: 9.21MB gz: 1.83MB
  jp/JP-42.json                raw: 4.64MB gz: 0.73MB
  jp/JP-46.json                raw: 4.08MB gz: 0.68MB
  jp/JP-03.json                raw: 2.77MB gz: 0.48MB
  jp/JP-04.json                raw: 2.56MB gz: 0.43MB
  jp/JP-24.json                raw: 2.14MB gz: 0.36MB
  jp/JP-47.json                raw: 2.14MB gz: 0.34MB
  jp/JP-07.json                raw: 2.02MB gz: 0.41MB
  jp/JP-38.json                raw: 1.96MB gz: 0.34MB
  jp/JP-43.json                raw: 1.87MB gz: 0.35MB
  jp/JP-39.json                raw: 1.87MB gz: 0.33MB
  jp/JP-35.json                raw: 1.87MB gz: 0.33MB
COUNT > 1MB raw: 33 COUNT > 500KB gz: 3
```

---

## 二、正向核实（已有效生效的部分）

1. **首屏懒加载有效**：`web/main.js`（L60、L149）与 `web/geo.js`（L4、L20）确认首屏仅加载约 100 KB 的粗版 `countries-110m.json`；`layers.js` 模块与精版 `countries-50m.json` 均延迟到用户首次进入国家及以下层级时才动态加载。
2. **几何文件按层级分块、按路径按需加载有效**：全量 114.6 MB 地图数据被切分为 644 个独立分块文件（`cn` 364 个、`jp` 68 个、`adm1` 212 个）。`web/layers.js`（L248–L260）仅沿当前选中路径 `chain` 逐级 `fetch` 所需文件，且单击聚焦（`peek: true`）时不加载当前节点的下一级，不会发生整库或整国批量预加载。
3. **导航树按需分页加载有效**：`web/main.js`（L38–L55、L78–L93）仅在展开节点时按每页 100 条请求子节点接口，并具备同路径并发合并（`inflight`）与会话内内存缓存（`cache`）。

---

## 三、发现清单

### F-01【P0 / 阻断】托管服务端强制 `no-store` 并剥离 `ETag`，导致地图数据完全无法命中浏览器本地缓存

- **定位**：`worker/host-handler.mjs` L7、L29、L31–L33
- **证据**：
  - L7 定义全局响应头 `Cache-Control: private, no-store`；
  - L29 主动删除请求头 `If-None-Match` 与 `If-Modified-Since`；
  - L32–L33 对所有静态资源（含 `geo/{jp,cn,adm1}/*.json` 与 `assets/*`）覆盖写入 `Cache-Control: private, no-store`，并删除 `ETag`。
- **影响**：主站部署环境下，浏览器被强制禁止缓存任何地图 JSON 文件，也无法走 `304 Not Modified` 协商缓存。每次刷新页面或再次访问，即使地图数据未发生任何变化，仍需重新完整下载（例如北海道 `JP-01.json` 每次重下 1.83 MB gz / 9.21 MB raw），**直接违背“本地存在且最新时不下载、直接加载本地缓存”的要求**。
- **修改建议**（最简落地）：
  1. 在 `worker/host-handler.mjs` 中按路径区分缓存策略（仍保留 `authorize` 鉴权与 `private` 防止公共 CDN 缓存）：
     - `assets/*`（Vite 带内容哈希）：返回 `Cache-Control: private, max-age=31536000, immutable`；
     - `geo/*/*.json`（纯公开行政区划几何，不含个人数据）：**不再删除 `If-None-Match` / `If-Modified-Since` 与 `ETag`**，返回 `Cache-Control: private, no-cache`（每次轻量校验 `ETag`，未变更时直接返回 `304 Not Modified` 零正文读取本地缓存；若配合构建期给 `geo` 请求附带版本号 `?v=<seed_version>` 或内容哈希清单，则可直接设 `private, max-age=31536000, immutable`，实现本地命中时 **0 网络请求**）。
  2. 同步更新 `tests/host-handler.test.mjs` 对静态资源 `Cache-Control` 与 `ETag` 的断言。

---

### F-02【P1 / 重要】前端 `layers.js` 仅依赖易失内存缓存，切去宇宙系再切回会直接清空已加载地图

- **定位**：`web/layers.js` L39–L44、L330
- **证据**：
  - L39 使用页面内存 `const files = new Map()` 缓存已请求的几何 JSON；
  - L330 `dispose()` 在切换到宇宙系时执行 `files.clear()`，直接清空所有已加载的地图几何；
  - 前端未使用 `Cache API` 或版本化持久化策略，跨刷新必然丢失。
- **影响**：即使在本地开发模式或未刷新页面的单次会话内，用户在地球与宇宙系之间切换一次，已加载的地图几何就会全部被清空并重新请求；在主站 `no-store` 环境下会直接触发全量重新下载。
- **修改建议**：
  1. 修复 F-01 让浏览器磁盘缓存（`ETag`/`304` 或版本化 `immutable`）生效，这是零维护成本的基础层；
  2. 最简增强方案：在 `web/layers.js` 的 `load(dir, code)` 中，对 `/geo/...json` 使用浏览器原生 `caches.open('wc-geo-v1')`（或随种子/构建版本号命名，如 `wc-geo-${BUILD_VER}`，启动时自动清理旧版本 cache）：本地缓存命中直接 `resp.json()` 返回，**不发任何网络请求**；仅当缓存未命中或版本号更新时才 `fetch` 并写入缓存。同时保留 `dispose()` 清理内存对象，兼顾内存占用与零重下体验。

---

### F-03【P1 / 重要】日本个别大县单分块体积偏大，且 `optimize-geo.mjs` 容差低于源坐标舍入精度

- **定位**：`scripts/optimize-geo.mjs` L11；`scripts/build-jp-detail.mjs` L28
- **证据**：
  - `build-jp-detail.mjs` 生成坐标时已四舍五入到 `dec = 4`（精度 `0.0001°`，约 11 m）；
  - `optimize-geo.mjs` 对 `jp` 设置的折线简化容差为 `0.00005°`（约 5 m），小于坐标本身的步进精度，导致大量冗余微段未能合并；
  - 实测 `jp/JP-01.json`（北海道）原始 `9.21 MB`（gzip `1.83 MB`）、`jp/JP-42.json`（长崎）`4.64 MB`、`jp/JP-46.json`（鹿儿岛）`4.08 MB`，共 33 个文件超过 1 MB（raw）。
- **影响**：进入北海道等海岸线曲折的大县时，单次下载接近 2 MB（gzip），且主线程 `JSON.parse()` 与 `layers.js` 的 `startInk()` 遍历全部 `<path>` 计算 `getTotalLength()` 会产生可见卡顿。
- **修改建议**：
  - 在 `scripts/optimize-geo.mjs` 中将 `TOL.jp` 调整为 `0.00015`–`0.0002`（约 16–22 m，对 1000% 放大下的行政边界仍足够清晰），并对超大岛屿/海岸线文件可单独核查体积，预计可将 `JP-01.json` 再缩减 35%–50%，同时显著减少 SVG 节点数与 `startInk` 耗时。

---

### F-04【P2 / 中等】OSM 瓦片双层叠加请求上限偏宽，超高分屏或剧烈缩放时易触发过多并发请求

- **定位**：`web/tiles.js` L38–L45；`web/layers.js` L135–L146
- **证据**：
  - `tilesAt` 单层上限为 `80` 块瓦片；
  - `layers.js` L144–L145 每次 `refreshTiles()` 同时请求 `tgBase`（`z - 2`）与 `tgDetail`（`z`）两层，最坏情况单次触发超过 80–100 个跨域瓦片图片请求，且在 4K 宽屏或连续平移缩放时容易触发 OSM 公共瓦片服务器的速率限制（HTTP 429）。
- **修改建议**：
  - 在 `web/tiles.js` 中为 `tilesAt` 增加可选上限参数 `maxTiles`（默认 `48`，`tgBase` 传 `20`），既能铺满常规及 4K 视口，又能将单次最大瓦片请求数稳妥控制在合理范围内。

---

### F-05【P2 / 轻微】离线数据下载脚本的“本地存在且最新”行为不统一

- **定位**：`scripts/fetch-geo.mjs` L11–L19；`scripts/build-tw.mjs` L34–L42；`scripts/build-kr-detail.mjs` L94–L102
- **证据**：
  - `scripts/fetch-geo.mjs` 无本地缓存判断，每次执行都重新下载；
  - `scripts/build-tw.mjs` 与 `scripts/build-kr-detail.mjs` 仅判断 `existsSync(CACHE)`，无 `--force` 参数也不校验远端 `ETag`/`Last-Modified`（上游更新时不会自动感知）。
- **影响**：仅影响开发者手动重跑构建脚本，不影响线上用户，但与“本地存在且最新时不下载”的语义存在轻微不一致。
- **修改建议**：
  - 为 `fetch-geo.mjs` 补充类似 `fetch-cn-counties.mjs` 的 `existsSync` 跳过 + `--force`；
  - 如需自动感知远端更新，可为 `build-tw.mjs` / `build-kr-detail.mjs` 保存 `.etag` 伴随文件，请求时附带 `If-None-Match`（返回 `304` 直接复用本地缓存，返回 `200` 才覆盖写入）。

---

## 四、审核结论

- **结论**：**不通过**
- **原因**：分块加载与按需加载的整体链路（首屏懒加载、644 个按级分块 JSON、按 `chain` 逐级请求）已有效作用；但 **F-01（`host-handler.mjs` 强制 `no-store` 并剥离 `ETag`）** 导致线上托管模式下地图数据完全无法命中本地缓存，且 **F-02（切换宇宙系清空内存、无持久化缓存）** 与 **F-03（日本北海道等大县单块 9.21 MB 未充分简化）** 存在明显体验与流量损耗。
- **下一步建议**：优先修复 **F-01 + F-02 + F-03**（以及顺手收紧 **F-04**），改动量小且符合单人最简设计，修复后即可满足全部要求。
