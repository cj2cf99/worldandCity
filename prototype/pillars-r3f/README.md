# 创生之柱 · React Three Fiber 原型

独立原型（有自己的 package.json，不影响主项目）。技术：React 19 + @react-three/fiber + @react-three/drei + @react-three/postprocessing。

- 运行：`npm --prefix prototype/pillars-r3f install`，再 `npm --prefix prototype/pillars-r3f run dev`（端口 5188）；也可用 `.claude/launch.json` 的 `pillars-r3f`。
源码快照需要本地运行资源。模型和 SDF 数据放在 public/models/，Draco 解码器从 three 的 examples/jsm/libs/draco/gltf/ 复制到 public/draco/。

- 模型：`public/models/pillars.glb`、`ridge.glb` 由 Blender 导出（只含几何，`G:\blender\work\export_glb.py`）。外观全部在 `src/shaders.js` 里用着色器重建。
- drei：OrbitControls（限角）、useGLTF、Stars、Sparkles、AdaptiveDpr、Stats。postprocessing：Bloom、Vignette、Noise、ToneMapping（P 键开关）。
- 噪声为烘焙的 3D 纹理（`src/noiseTex.js`），不是着色器里的程序化噪声（后者使首帧编译长达 30 秒以上）。
- 模型已用 Draco 压缩（Blender 导出，`pillars.glb` 0.58 MB，原未压缩版在 `raw/`）；解码器在 `public/draco/`（来自 three 自带文件，本地加载，不走 CDN）。
- 测试：控制台 `window.__view(方位角, 极角)` 可直接设置视角（0 为正面，±1.45 约为侧面）；第一帧只在窗口可见时才会绘制。
