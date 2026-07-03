# Cyberpunk Neon 增强 — 项目优化美化设计方案

## 概述

对 Turing Complete 数字逻辑电路模拟器进行全面视觉优化和美化，在现有赛博朋克主题基础上进行系统性增强。

## 设计方向

**Cyberpunk Neon — 增强版**：保留原有青色主色调，通过设计令牌系统化、字体升级、动效增强、Canvas 渲染发光等技术手段，打造更具沉浸感的赛博朋克体验。

## 优化内容

### 1. 设计令牌系统 (CSS Custom Properties)

- **统一颜色变量**：主色 `--cyber-cyan`、信号色 `--signal-on/off`、背景色 `--bg-deep`、边框色等
- **字体变量**：`--font-display` (Orbitron)、`--font-mono` (JetBrains Mono)、`--font-body`
- **间距/圆角/动画变量**：统一的设计语言，确保一致性
- **阴影变量**：霓虹发光阴影 `--shadow-cyan-sm/md/lg`

### 2. 字体系统升级

- **Google Fonts**：引入 Orbitron（标题/按钮标签）和 JetBrains Mono（代码/技术文本）
- 工具栏按钮标签使用 Orbitron 字体
- 状态栏、代码预览、配置输入框使用 JetBrains Mono
- 选中文本颜色优化

### 3. 工具栏重构

- 添加视觉分隔线（`.toolbar-divider`）将按钮按功能分组：
  - 选择/输入切换
  - 逻辑门 (AND/OR/NOT)
  - 输入输出 (IN/OUT/字节入/字节出)
  - 编辑 (删除/清空)
  - 视图 (网格/动画/撤销/重做)
  - Arduino 导出
- 按钮悬停顶部发光线条指示器
- 活跃状态底部光芒 + 文字发光阴影
- 添加 `title` 属性提供更清晰的提示

### 4. 动效系统

- **扫描线叠加层** (`.scanline-overlay`)：固定定位，`repeating-linear-gradient` 模拟 CRT 扫描线效果
- **弹窗入场动画**：`modalIn` keyframe — scale(0.9) + translateY → scale(1)，使用弹幕曲线 (`--ease-bounce`)
- **加载脉冲动画**：`pulse` keyframe，文字透明度循环
- **旋转动画**：加载 spinner 优化

### 5. Canvas 渲染增强

- **导线霓虹发光**：底层 shadowBlur 发光层 + 上层主导线
- **信号颜色优化**：`#00ff00` → `#00ff66`（更柔和的绿色），`#ff0000` → `#ff2244`（更鲜艳的红色）
- **端口发光**：端口添加 shadowBlur + 内圈高光点
- **元件内发光**：元件边框内侧 shadowBlur 发光

### 6. 侧边栏/弹窗抛光

- 侧边栏背景优化，边框和阴影更精致
- 消息气泡多层渐变 + 优化圆角
- 思考内容左侧加金色竖线区分
- 标签使用 `text-transform: uppercase` + Orbitron 字体
- 按钮 hover 状态光影效果优化

## 文件变更

| 文件 | 变更 |
|------|------|
| `static/style/css/styles.css` | 全面重构 — 添加设计令牌、字体系统、扫描线、重构各组件样式 |
| `templates/index.html` | 工具栏分组、扫描线层、Arduino 弹窗样式内联优化 |
| `static/scripts/renderer.js` | 导线发光、元件发光、端口发光高光增强 |
| `static/scripts/app.js` | 信号动画颜色更新 (#00ff00→#00ff66, #ff0000→#ff2244) |

## 设计原则

- **一致性**：所有组件使用统一的设计令牌
- **克制**：增强不过度 — 每处改动都有明确目的
- **沉浸感**：CRT 扫描线、霓虹发光强化赛博朋克氛围
- **可维护性**：CSS 变量使未来主题切换成为可能
