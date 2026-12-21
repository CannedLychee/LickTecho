# LickTecho

guitar licks notebook


## 

```text
LickTecho/
├── docs/
│   └── DEVELOPMENT.md          # 开发文档
├── examples/
│   └── jazz-standards/         # 标准曲示例 (*.licktecho.json)
├── scripts/
│   └── fetch-soundfonts.mjs    # 采样拉取与打包脚本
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
pnpm install

pnpm dev

pnpm test

pnpm typecheck

pnpm build
```


```bash
node scripts/fetch-soundfonts.mjs
```

