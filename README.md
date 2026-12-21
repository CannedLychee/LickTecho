# LickTecho

面向 macOS 桌面端的吉他乐句手账（Licks Notebook）与乐理透视工作台。

## 核心特性

- **三级结构**：`Techo`（手账/谱册）→ `Licks`（乐句，管理调弦、BPM、拍号、Capo 与转调）→ `Cells`（片段细胞，独立管理调性与音阶）。
- **TAB-First 双谱编辑器**：以六线谱 `(string, fret)` 为唯一数据源，实时联动生成标准五线谱；支持仅六线谱、仅五线谱、双谱对照三种视图切换，以及类 Guitar Pro 的键盘品位直输、节奏时值、多选编辑与和弦轨道标记。
- **独立双区透视分析**：谱面画布与下方指板透镜可独立切换品位、音名、级数、和弦内音显示模式；预览模式下支持同音替代指法高亮与按 Cell 范围分析音阶及和弦骨架。
- **离线吉他采样试听与伴奏**：内置基于 MusyngKite 的本地离线吉他音色（爵士电吉他、清音电吉他、尼龙弦、钢弦），支持旋律回放、伴奏和弦试听及播放时指板透镜自动跟随 Cell 切换。
- **多套配色主题**：默认采用偏暖浅色主题，支持随时切换多套视觉配色。
- **可读 JSON 存储格式**：每个 Techo 保存为独立的 `*.licktecho.json` 文件（UTF-8，2 空格缩进，自动精简空字段），方便版本管理与云盘同步，同时向下兼容读取旧版 `*.fretlens.json`。

## 目录结构

```text
LickTecho/
├── docs/
│   └── DEVELOPMENT.md          # 完整产品需求与技术开发文档
├── examples/
│   └── jazz-standards/         # 内置爵士标准曲示例 (*.licktecho.json)
├── scripts/
│   └── fetch-soundfonts.mjs    # 离线吉他采样拉取与打包脚本
├── src/
│   ├── core/                   # 纯 TypeScript 领域层（schema / music / notation / audio / theme）
│   ├── main/                   # Electron 主进程
│   ├── preload/                # contextBridge IPC 桥接
│   └── renderer/               # React 前端界面、组件、状态与音频引擎
├── tests/
│   └── core/                   # Vitest 单元测试
├── package.json
├── electron.vite.config.ts
└── vitest.config.ts
```

## 快速开始

```bash
# 安装依赖
pnpm install

# 启动开发环境
pnpm dev

# 运行单元测试
pnpm test

# 类型检查
pnpm typecheck

# 生产构建
pnpm build
```

如需更新或重新生成内置离线吉他采样资源，可运行：

```bash
node scripts/fetch-soundfonts.mjs
```

更多架构设计与数据格式规范请参考 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。
