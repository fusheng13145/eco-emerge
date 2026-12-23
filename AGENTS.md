# AGENTS.md — eco-emerge 工程准则

## 1. 项目定位
eco-emerge 是本地优先的多智能体生态涌现模拟器。核心不是预设脚本动画，而是让局部感知、能量代谢、捕食/逃逸、腐食分解、基因遗传变异与环境扰动共同产生种群振荡、性状演化与物种分化。

## 2. 架构与边界
- `backend/app/simulation/`：纯领域仿真内核，禁止依赖 FastAPI、WebSocket 或前端概念；相同 `SimulationConfig` 与随机种子必须得到完全一致的结果。
- `backend/app/services/`：运行时调度、锁保护、连接广播，不承载生态规则。
- `backend/app/api/`：REST 与 WebSocket 适配层，仅做参数校验与协议转换。
- `frontend/src/`：React + TypeScript + Canvas；状态通过 Zustand 集中管理，画布绘制与 React UI 解耦。

## 3. 不可破坏的领域不变量
1. 所有随机抽样只使用引擎持有的 `self.rng`（`random.Random(seed)`），禁止模块级全局随机。
2. 智能体更新顺序按内部列表稳定顺序执行；空间哈希桶内保持插入顺序，确保跨进程确定性。
3. 能量、营养与植被均不能为负；基因突变后必须截断到合法区间；人口上限 `max_agents` 必须生效。
4. 死亡智能体必须转化为尸体（被捕食者转化部分能量），尸体最终被分解回土壤养分或成为腐食者能量来源。
5. 新增可调参数必须同步更新：后端 Pydantic 模型、范围约束、前端类型与参数面板。

## 4. 本地开发命令（Windows）
- 后端虚拟环境：`.venv\Scripts\python.exe`
- 后端测试：`.venv\Scripts\python.exe -m pytest backend/tests -q`
- 后端服务：`.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8010`
- 前端开发：`pnpm --dir frontend dev --host 127.0.0.1 --port 5175`
- 前端构建：`pnpm --dir frontend build`
- 一键启动：`powershell -ExecutionPolicy Bypass -File scripts/dev.ps1`

## 5. 提交纪律
- 使用语义清晰的 Conventional Commits，功能开发使用 `feature/*` 分支，验证通过后本地合并回 `main`。
- 禁止推送远程、创建 PR；提交前必须通过后端 pytest 与前端生产构建。
