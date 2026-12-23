# ECO·EMERGE — 多智能体生态涌现模拟器

ECO·EMERGE 是一个本地优先、可实时交互的多智能体生态系统。它不是预先编排好的动画，而是由**局部感知、能量代谢、捕食逃逸、腐食分解、基因遗传变异与外部干预**共同驱动：种群曲线、性状均值和活跃谱系都是在仿真过程中自然涌现的。

![ECO·EMERGE 总览](docs/screenshots/dashboard-overview.png)

## 核心机制

- **物质与能量闭环**：64×40 连续植被生物量场与土壤养分场（逻辑斯蒂增长、邻域扩散、季节光照/湿度调制）→ 植食者啃食 → 捕食者捕猎（兼性食腐求生）→ 尸体与有机碎屑 → 腐食者回收并加速矿化归还土壤。
- **三营养级真实共存**：局部空间哈希感知（非全知），捕食成功率受速度、体型、攻击性影响；采用生态位配额（植食 70% / 捕食 16% / 腐食 14%）与高拥挤软代谢压力，避免单一营养级吃光上限或贴线失控。
- **10 个可演化基因**：速度、视野、体型、代谢效率、繁殖阈值、攻击性、群居性、探索性、寿命潜力、自身突变率。突变率本身也会遗传演化；子代基因按高斯扰动变异并做区间截断。
- **涌现式物种分化**：子代与亲本谱系质心的平均归一化基因距离超过 `speciation_threshold`（默认 0.11）时诞生新谱系；实时统计活跃谱系、Shannon 多样性、遗传多样性、世代与性状漂移。
- **空间拓扑与四季**：支持无缝环面（`torus`）与边界反弹（`bounce`）；季节改变光照、湿度与草场再生。
- **确定性内核**：所有随机抽样均来自引擎持有的 `random.Random(seed)`。在相同初始配置、种子与相同步进/干预序列下结果完全可复现。
- **性能与渲染**：扁平桶空间哈希、每 5 tick 统计完整基因指标（约 50–70 tick/s 仿真吞吐，默认实时 24 tick/s）；前端高分屏 Canvas、帧间位置插值（处理环面跨界）、离屏热力纹理、拖拽缩放与边界受约束的镜头跟随。

## 内置场景预设

| 预设 ID | 名称 | 特征 |
| --- | --- | --- |
| `balanced` | 万物共生 | 稳定三营养级基线，适合首次观察 |
| `oscillation` | 猎食振荡 | 更高捕食密度与种群周期波动 |
| `cambrian` | 寒武纪爆发 | 高突变尺度与较低分化阈值，短时间内谱系激增 |
| `drought` | 干旱冰期 | 强季节性、资源稀缺与极端气候韧性测试 |
| `scavenger` | 腐食循环 | 高频扰动与高密度尸体回收，观察分解者网络 |

## 技术栈与端口

- 后端：Python 3.11+、FastAPI、Pydantic v2、纯 Python 仿真内核（无 NumPy 依赖）
- 前端：React 18、TypeScript、Vite、Zustand、lucide-react、自绘 Canvas / SVG 图表
- 默认端口：后端 `8010`（API 文档 `http://127.0.0.1:8010/docs`），前端 `5175`

## 快速启动（Windows 本地原生，无需 Docker）

前置条件：Python 3.11+（可通过 `py -3 --version` 检查）、Node.js 18+、pnpm。

一键启动（首次会自动创建 `.venv`、安装依赖并打开浏览器）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/dev.ps1
```

常用参数：

```powershell
# 不自动打开浏览器
powershell -ExecutionPolicy Bypass -File scripts/dev.ps1 -NoBrowser

# 自定义端口（Vite 代理会通过 VITE_BACKEND_URL 自动指向新后端端口）
powershell -ExecutionPolicy Bypass -File scripts/dev.ps1 -BackendPort 8011 -FrontendPort 5176
```

若 pnpm 首次安装因 registry 超时失败，可指定镜像安装后重跑脚本：

```powershell
pnpm --dir frontend install --registry=https://registry.npmmirror.com
```

### 手动启动

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8010
```

另开一个终端：

```powershell
pnpm --dir frontend install
pnpm --dir frontend dev
```

## 操作与快捷键

- **顶栏**：切换场景预设、点击 `SEED` 修改种子、播放/暂停、`+1` / `+10` 单步、按当前种子重置、0.5× / 1× / 2× / 5× 倍速。
- **画布**：滚轮缩放、拖拽平移、点击个体查看 10 基因档案、点击底栏营养级图标显隐类别；支持镜头跟随选中个体（自动约束世界边界，不会把世界拉出屏幕）与营养级/谱系配色切换。
- **左侧实验台**：气候与投放干预（可选 0.5×/1×/2× 强度）、三组参数滑块实时热更新（220ms 防抖，初始种群与世界尺寸等结构参数需通过重置生效）、环面/反弹切换。
- **右侧观测台**：态势（种群/演化曲线、能量与生境、多样性指标）、个体（亲本/子代/父母跳转、复制基因组 JSON）、谱系（点击谱系高亮画布并定位成员）、事件（灭绝、恢复、爆发、干预时间线）。

| 快捷键 | 功能 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `S` | 暂停并单步 +1 tick |
| `R` | 按当前场景与种子重置 |
| `F` | 跟随 / 停止跟随选中个体 |
| `?` | 打开使用指南 |
| `Esc` | 关闭弹窗 |

## HTTP / WebSocket 接口

REST 前缀为 `/api`：

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康状态、当前 tick 与存活个体数 |
| GET | `/api/presets` | 五个场景预设及其完整配置 |
| GET | `/api/simulation/snapshot?include_history=true` | 完整快照与历史采样 |
| POST | `/api/simulation/reset` | 重置场景（`preset_id`, `seed`, `overrides`, `autoplay`） |
| POST | `/api/simulation/start` | 开始实时推进 |
| POST | `/api/simulation/pause` | 暂停 |
| POST | `/api/simulation/step` | 单步推进 `{"steps": 1..2000}`（自动暂停） |
| POST | `/api/simulation/config` | 运行时参数热更新 `{"changes": {...}}`（白名单字段） |
| POST | `/api/simulation/interventions` | 外部干预 `{"action", "intensity": 0.25..3.0}` |
| GET | `/api/simulation/agents/{id}` | 个体完整基因组与谱系档案（死亡/不存在返回 404） |
| WS | `/ws/simulation` | 首帧全量快照，随后约 20Hz 轻量快照；慢客户端自动丢弃旧帧 |

运行时干预 `action`：`rain`、`drought`、`heatwave`、`food_bloom`、`add_herbivores`、`add_predators`、`add_scavengers`、`gene_shock`、`cull_predators`。

## 测试与生产构建

```powershell
powershell -ExecutionPolicy Bypass -File scripts/test.ps1
```

该脚本顺序执行后端 pytest（8 项：确定性、营养级闭环、干预、参数校验、长时数值安全、REST/WebSocket 集成等）、前端 Vitest 与 TypeScript 严格生产构建。验收截图位于 `docs/screenshots/`。

## 目录结构

```text
eco-emerge/
├── backend/
│   ├── app/
│   │   ├── api/routes.py          # REST 与 WebSocket 适配层
│   │   ├── core/config.py         # SimulationConfig 与运行时参数白名单
│   │   ├── simulation/            # 纯领域内核：场、空间哈希、模型、引擎、预设
│   │   ├── services/runtime.py    # 锁保护调度循环、参数热更新与 WS 广播
│   │   └── main.py                # FastAPI 入口与生命周期
│   └── tests/                     # 引擎与 API 测试
├── frontend/
│   ├── src/components/            # SimulationCanvas、左右侧栏、图表、帮助弹窗
│   ├── src/store/                 # Zustand 状态、WS 自动重连、防抖与乐观更新
│   └── src/styles.css             # 深色科学观测台界面样式
├── scripts/dev.ps1                # 一键启动脚本（支持自定义端口）
├── scripts/test.ps1               # 全量本地验收脚本
└── docs/architecture.md           # 领域模型与架构设计
```

## 常见问题

1. **端口被占用**：通过 `-BackendPort` / `-FrontendPort` 换端口，或关闭旧进程；`dev.ps1` 退出时会用 `taskkill /T` 清理整个前后端进程树。
2. **热更新初始种群滑块提示 422**：`initial_*`、世界尺寸等结构性参数只能随 `reset` 的 `overrides` 生效；面板中热更新滑块均属于白名单字段。
3. **改了 `mutation_rate_scale` 或气候后结果与初始种子不完全一样**：确定性指相同种子与相同干预/步进序列可复现；实时运行时不同时间点注入干预，状态自然不同。
4. **观察中的个体突然消失**：在生态系统中个体可能随时被捕食或老死。前端在快照或详情请求发现其死亡时会自动退出跟随并清空档案，不会残留旧面板或轮询报错。
