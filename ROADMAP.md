# Turing Complete 仿版 — 开发路线图

> 基于原版《Turing Complete》(LevelHead, Steam 94%好评) 的仿版开发计划。
> 本项目已具备：Canvas画布编辑器、基础逻辑门(AND/OR/NOT/XOR等)、AI智能体系统、模块封装系统、信号模拟、Arduino导出。
> 核心缺口：关卡系统、完整模拟引擎(tick驱动)、组件解锁树、汇编器、CPU架构、评分系统。

---

## 总体架构

```
┌─────────────────────────────────────────────────┐
│                     UI层                          │
│  ┌──────────┐  ┌──────────┐  ┌──────────────┐   │
│  │ 关卡选择   │  │ 电路画布  │  │ 编程IDE      │   │
│  │ (树形进度) │  │ (编辑器)  │  │ (汇编编辑器)  │   │
│  └──────────┘  └──────────┘  └──────────────┘   │
├─────────────────────────────────────────────────┤
│                   游戏逻辑层                       │
│  ┌──────────┐  ┌──────────┐  ┌──────────────┐   │
│  │ 电路模拟器 │  │ 组件注册表 │  │ 关卡验证系统  │   │
│  │ (tick驱动) │  │ (元件库)  │  │ (测试用例)   │   │
│  └──────────┘  └──────────┘  └──────────────┘   │
├─────────────────────────────────────────────────┤
│                   系统服务层                       │
│  ┌──────────┐  ┌──────────┐  ┌──────────────┐   │
│  │ 存档系统   │  │ 汇编器    │  │ AI智能体     │   │
│  │ (进度/电路)│  │ (asm→bin) │  │ (已有)       │   │
│  └──────────┘  └──────────┘  └──────────────┘   │
└─────────────────────────────────────────────────┘
```

---

## Phase 1：电路模拟器强化 (核心引擎)

**目标**：将现有视觉编辑器升级为 tick 驱动的精准数字电路模拟器。

- [ ] Tick驱动模拟引擎
  - [ ] 后端 `Simulator` 类：事件队列、tick 循环、信号传播
  - [ ] 前端 `circuit.js` 同步为 tick 驱动（而非即时传播）
  - [ ] Delay Line 组件（1-tick 延迟原语，时序电路基础）
  - [ ] 时钟源 (Clock) 组件：周期性 0/1 切换
  - [ ] 组合逻辑 vs 时序逻辑分离计算

- [ ] 组件注册表重构
  - [ ] NAND 门作为唯一原始基元（游戏原版设计）
  - [ ] 组件定义规范化：`{type, inputs, outputs, delay, compute()}`
  - [ ] 1位组件：NAND, NOT, AND, OR, NOR, XOR, XNOR
  - [ ] 三路门：3-Pin AND, 3-Pin OR
  - [ ] 常量：ON (高电平), OFF (低电平)
  - [ ] Delay Line, Switch, 半加器/全加器

- [ ] 总线与位宽系统
  - [ ] Byte Splitter (8位分线器)
  - [ ] 8-Bit Maker (单线→总线合并)
  - [ ] 位宽兼容性检查（连接时校验位宽）

- [ ] 信号可视化升级
  - [ ] 多状态颜色：高电平(绿)、低电平(红)、未连接(灰)、高阻(Z)
  - [ ] 总线信号数值显示（十六进制/十进制）
  - [ ] Tick 计数器显示
  - [ ] 信号传播动画（脉冲流动效果）

- [ ] 模拟器性能
  - [ ] 拓扑排序优化（组合逻辑部分）
  - [ ] 稳态检测（无变化时暂停模拟）
  - [ ] 大规模电路模拟优化（≥1000组件）

---

## Phase 2：关卡系统 (游戏框架)

**目标**：构建完整的关卡系统，包括选择界面、验证、进度管理。

- [ ] 关卡数据结构
  - [ ] 关卡定义 JSON/服务端：`{id, chapter, name, desc, hint, availableComponents, inputs, outputs, testCases, unlockComponents, prerequisites, bestGateCount, bestDelay}`
  - [ ] 树形依赖关系（前置关卡解锁后续关卡）
  - [ ] 7大章节元数据：Basic Logic → Arithmetic & Memory → CPU Architecture → Programming → CPU Architecture 2 → Functions → Assembly Challenges

- [ ] 关卡选择界面
  - [ ] 树形/流程图关卡选单
  - [ ] 进度指示：已完成(✓)、当前可玩(亮)、未解锁(灰)
  - [ ] 最佳成绩展示（门数/延迟）
  - [ ] 章节标题分隔 + 解锁动画

- [ ] 关卡验证系统
  - [ ] 真值表验证：给定输入组合检查输出
  - [ ] 时序验证：多 tick 输出序列检查
  - [ ] 功能验证：运算结果正确性
  - [ ] 验证结果反馈：通过/失败详情

- [ ] 评分系统
  - [ ] 门数统计：等效 NAND 门数量
  - [ ] 关键路径延迟：最长传播路径 tick 数
  - [ ] 评分看板：当前 vs 历史最佳 vs 理论最优

- [ ] 存档系统
  - [ ] 玩家进度（已完成关卡、已解锁组件）
  - [ ] 每个关卡的电路解法保存
  - [ ] 自定义组件库持久化
  - [ ] 沙盒项目管理

- [ ] 关卡编辑器辅助
  - [ ] 可用组件过滤（只显示已解锁组件）
  - [ ] 输入引脚自动生成（基于关卡定义）
  - [ ] 输出引脚自动生成 + 指示灯
  - [ ] 教学提示/目标文字显示

---

## Phase 3：关卡内容 — 第一章 & 第二章 (38关)

**目标**：实现前两章所有关卡，确保关卡验证系统完整可用。

### 第一章：基础逻辑电路 (12关)

- [ ] 01 Crude Awakening — 连接输入到输出
- [ ] 02 NAND Gate — 认识与非门，填写真值表
- [ ] 03 NOT Gate — 用 NAND 构建非门
- [ ] 04 AND Gate — NAND + NOT
- [ ] 05 NOR Gate — NAND + NOT 组合
- [ ] 06 OR Gate — 德·摩根定律
- [ ] 07 Always On — 常量1发生器
- [ ] 08 Second Tick — 仅在第二刻输出1
- [ ] 09 XOR Gate — 4个NAND最优解
- [ ] 10 Bigger OR Gate — 3路OR级联
- [ ] 11 Bigger AND Gate — 3路AND级联
- [ ] 12 XNOR Gate — 同或门

### 第一章产出元件：
NAND, NOT, AND, OR, NOR, XOR, XNOR, ON, OFF, 3-Pin AND, 3-Pin OR

### 第二章：算术与存储器 (26关)

- [ ] 13 Binary Racer — 二进制速算小游戏
- [ ] 14 Double Trouble — 4输入多数检测
- [ ] 15 ODD Number of Signals — 奇偶校验器
- [ ] 16 Circular Dependency — 反馈回路概念
- [ ] 17 Counting Signals — 信号计数→二进制
- [ ] 18 Half Adder — 半加器
- [ ] 19 Delayed Lines — 延迟线级联
- [ ] 20 Double the Number — 左移一位×2
- [ ] 21 Full Adder — 全加器
- [ ] 22 Odd Ticks — 奇/偶刻检测
- [ ] 23 Bit Switch — 开关元件
- [ ] 24 Bit Inverter — 可控取反器
- [ ] 25 Byte OR — 8位按位或
- [ ] 26 Byte NOT — 8位取反
- [ ] 27 Adding Bytes — 8位加法器
- [ ] 28 Negative Numbers — 补码小游戏
- [ ] 29 Input Selector — 8位数据选择器
- [ ] 30 Signed Negator — 相反数
- [ ] 31 The Bus — 总线系统
- [ ] 32 Saving Gracefully — 1位存储器
- [ ] 33 Saving Bytes — 8位寄存器
- [ ] 34 1 Bit Decoder — 1位译码器
- [ ] 35 3 Bit Decoder — 3-8译码器
- [ ] 36 Logic Engine — 逻辑运算单元
- [ ] 37 Little Box — 256字节 RAM
- [ ] 38 Counter — 8位计数器

### 第二章产出关键元件：
Delay Line, Byte Splitter, 8-Bit Maker, Half Adder, Full Adder, 8-Bit Adder, Switch, 8-Bit Switch, 8-Bit Mux, 8-Bit OR/NOT/NAND/NOR/AND, 1-Bit Memory, 8-Bit Register, 1-Bit/3-Bit Decoder, Logic Engine, RAM(256B), 8-Bit Counter

---

## Phase 4：CPU架构 — 第三章 + OVERTURE

**目标**：玩家能搭建第一台图灵完备的 OVERTURE CPU。

- [ ] 自定义元件工坊 (Component Factory)
  - [ ] 框选电路→一键封装为自定义元件
  - [ ] 引脚定义：名称 + 位宽 + 方向
  - [ ] 元件库管理：命名/编辑/删除/搜索
  - [ ] 层级嵌套：元件内可包含其他自定义元件
  - [ ] 递归展开模拟（封装元件展开为内部电路）

- [ ] Arithmetic Engine — 算术引擎 (ALU)
  - [ ] 在 Logic Engine 基础上增加 ADD/SUB
  - [ ] 支持 6 种运算：OR/NAND/NOR/AND/ADD/SUB
  - [ ] 零标志位 Z、进位标志位 C

- [ ] Registers — 寄存器组架构
  - [ ] 8 个通用寄存器 (R0~R7) + 总线
  - [ ] Decoder + Mux 实现寄存器寻址

- [ ] Instruction Decoder — 指令译码器
  - [ ] 3-Bit Decoder + Switch 解码控制信号
  - [ ] 指令格式：`00|imm6` (立即数) / `01|op` (运算) / `10|src|dst` (复制) / `11|op` (跳转)

- [ ] Conditions — 条件判断器
  - [ ] 标志位检测：EQ0, LT0, LTEQ0, GT0, GTEQ0, NEQ0
  - [ ] 7种跳转条件 + 无条件跳转

- [ ] Program — 程序计数器 + 程序存储器
  - [ ] 8-Bit Counter 作为 PC
  - [ ] 程序存储器自动加载指令序列
  - [ ] 循环执行模式

- [ ] Immediate Values — 立即数支持
  - [ ] 修改 REG0 写入条件，从指令中提取立即数

- [ ] **Turing Complete** — 最终关卡：完整 OVERTURE CPU
  - [ ] 整合 ALU + 寄存器组 + 总线 + 译码器 + 条件判断 + PC
  - [ ] 条件跳转实现 → 达成图灵完备

### OVERTURE 指令集架构

| 格式 | 编码 | 说明 |
|------|------|------|
| 立即数 | `00|imm6` | 6位立即数→R0 |
| 运算 | `01|opcode` | R1 op R2 → R3 |
| 复制 | `10|src|dst` | R[src] → R[dst] |
| 跳转 | `11|opcode` | 条件跳转 |

### 运算 Opcode (5位)
| 编码 | 指令 | 运算 | 编码 | 指令 | 运算 |
|------|------|------|------|------|------|
| 000 | OR | R1\|R2→R3 | 100 | ADD | R1+R2→R3 |
| 001 | NAND | ~(R1&R2)→R3 | 101 | SUB | R1-R2→R3 |
| 010 | NOR | ~(R1\|R2)→R3 | 110 | SW | R3→RAM[R0] |
| 011 | AND | R1&R2→R3 | 111 | LW | RAM[R0]→R3 |

### 跳转条件 (Opcode)
| 编码 | 条件 | 编码 | 条件 |
|------|------|------|------|
| 000 | Never | 100 | Always (JMP) |
| 001 | R3==0 | 101 | R3!=0 |
| 010 | R3<0 | 110 | R3>=0 |
| 011 | R3<=0 | 111 | R3>0 |

---

## Phase 5：编程系统 (第四章)

**目标**：汇编器 + 编程IDE + 6个编程关卡。

- [ ] 汇编器 (Assembler)
  - [ ] 两遍扫描：宏展开→标签收集→指令编码
  - [ ] 指令助记符：`loadi`, `move`, `add`, `sub`, `and`, `or`, `nand`, `nor`, `j`, `jz`, `jnz`, `jg`, `jge`, `jl`, `jle`
  - [ ] 标签解析：`label:` → 地址映射
  - [ ] 伪指令：`#DEFINE name value` 宏替换
  - [ ] 注释支持：`#` / `;`
  - [ ] 错误报告：行号 + 错误信息

- [ ] 编程IDE界面
  - [ ] 左侧：汇编代码编辑器（语法高亮）
  - [ ] 右侧：CPU 可视化（寄存器值、内存、信号状态）
  - [ ] 底部：输出/输入区域
  - [ ] 顶部：运行/暂停/单步/重置 控制按钮
  - [ ] 断点设置 + 单步调试

- [ ] 编程关卡 (6关)
  - [ ] Add 5 — 基础算术
  - [ ] Calibrating Laser Cannons — 多步运算+条件
  - [ ] Spacial Invasion — 循环+分支
  - [ ] Storage Cracker — 内存操作
  - [ ] Masking Time — 位掩码运算
  - [ ] The Maze — 迷宫求解（综合挑战）

---

## Phase 6：LEG 架构 — 第五章 + 第六章 (21关)

**目标**：第二台更强大的 CPU + 函数调用。

### 第五章：CPU Architecture 2 (11关)

- [ ] XOR — 汇编级异或实现
- [ ] Byte Constant — 字节常量
- [ ] Byte XOR — 8位按位异或
- [ ] Equality — 相等比较
- [ ] Unsigned Less — 无符号小于
- [ ] Signed Less — 有符号小于（补码额外判断）
- [ ] Wide Instructions — 4字节宽指令架构
- [ ] Wire Spaghetti — LEG CPU 主体搭建
- [ ] Opcodes — 8位操作码设计
- [ ] Immediate Values (Leg) — 灵活立即数
- [ ] Conditionals — 多种条件跳转

### LEG 指令格式 (4字节)
```
Byte 0: OP (操作码)
Byte 1: s1 (源操作数1 / 立即数1)
Byte 2: s2 (源操作数2 / 立即数2)
Byte 3: addr (目标地址 / 跳转目标)
```

### 操作码 (8位)
```
Bit 7: s1_is_imm    (1=s1立即数, 0=寄存器)
Bit 6: s2_is_imm    (1=s2立即数, 0=寄存器)
Bit 5: is_compare   (1=跳转, 0=运算)
Bit 4~0: operation  (运算/比较类型)
```

### 第六章：函数 (10关)

- [ ] Hex Racer — 十六进制小游戏
- [ ] Shift — 移位器硬件
- [ ] RAM — RAM 读写支持
- [ ] Delay — 可配置延迟
- [ ] The Product of Nibbles — 乘法器
- [ ] Stack — 栈指针 + PUSH/POP 硬件
- [ ] The Lab — 综合实验
- [ ] Divide — 除法器
- [ ] PUSH and POP — 栈操作指令硬件支持
- [ ] Functions — 完整的 call/return 机制

### LEG 架构 vs OVERTURE 架构

| 特性 | OVERTURE | LEG |
|------|----------|-----|
| 指令长度 | 1字节 | 4字节 |
| 寻址空间 | 256B | 65KB |
| 立即数 | 0~63 | 灵活 |
| 运算目标 | 固定 R3 | 任意 addr |
| 条件跳转 | R0 读地址 | addr 字段 |
| RAM | 扩展指令 | 原生 |
| 栈 | ❌ | ✅ |
| 移位/乘/除 | ❌ | ✅ |

---

## Phase 7：汇编挑战 + 沙盒 (15+关)

**目标**：复杂算法挑战 + 自由创造模式。

- [ ] 汇编挑战关卡 (8关)
  - [ ] AI Showdown — AI 对战
  - [ ] Robot Racing — 机器人竞速
  - [ ] Unseen Fruit — 分类判断
  - [ ] Delicious Order — 排序算法
  - [ ] Dancing Machine — 时序控制
  - [ ] Tower of Alloy — 汉诺塔（递归）
  - [ ] Planet Names — 字符串处理
  - [ ] Waterworld — 复杂状态机

- [ ] 沙盒模式
  - [ ] 完整组件库，无关卡限制
  - [ ] 沙盒专属组件：
    - [ ] Keyboard（键盘输入）
    - [ ] 6x8 Dot Matrix Display（点阵屏）
    - [ ] 7-Segment Display（七段数码管）
    - [ ] Sprite Display（精灵显示）
    - [ ] Console（控制台）
    - [ ] Network（网络组件）
    - [ ] Time（计时器）
    - [ ] File Loader（文件加载器）
    - [ ] HDD（硬盘存储）
  - [ ] 保存/加载/分享电路设计
  - [ ] 电路导入/导出（JSON/自定义格式）

- [ ] 扩展组件
  - [ ] 移位器：Shift Left/Right, Rotate Left/Right
  - [ ] 比较器：Equal, Less(signed), Less(unsigned)
  - [ ] 乘法器 / 除法器
  - [ ] ROM / Fast RAM / Latency RAM
  - [ ] Wire Probe / Memory Probe（调试探针）

---

## Phase 8：打磨与发布

**目标**：品质提升、多平台、社区功能。

- [ ] 用户体验优化
  - [ ] 撤销/重做系统（增强已有功能）
  - [ ] 复制/粘贴（跨关卡）
  - [ ] 自动布线辅助
  - [ ] 快捷操作：框选/Shift多选/键盘快捷键
  - [ ] 缩放性能优化（大规模电路流畅平移缩放）

- [ ] UI/UX
  - [ ] 深色/浅色主题
  - [ ] 关卡内部教程引导系统
  - [ ] 原版逻辑门图标风格（AND-D形/OR-月牙形等）
  - [ ] 操作提示（新手引导）

- [ ] AI 结合
  - [ ] AI 辅助解题提示（现有AI系统扩展）
  - [ ] AI 自动验证电路正确性
  - [ ] AI 评分优化建议

- [ ] 发布准备
  - [ ] 性能基准测试 + 优化
  - [ ] Bug 修复与平衡性调整
  - [ ] 导出为独立应用（已有 PyInstaller spec）

---

## 进度摘要

| 阶段 | 内容 | 关数 | 状态 |
|------|------|------|------|
| Phase 1 | 模拟器引擎强化 | — | ❌ 未开始 |
| Phase 2 | 关卡系统框架 | — | ❌ 未开始 |
| Phase 3 | 第一章 + 第二章 | 38 | ❌ 未开始 |
| Phase 4 | OVERTURE CPU | 9 | ❌ 未开始 |
| Phase 5 | 编程系统 | 6 | ❌ 未开始 |
| Phase 6 | LEG + 函数 | 21 | ❌ 未开始 |
| Phase 7 | 挑战 + 沙盒 | 8+ | ❌ 未开始 |
| Phase 8 | 打磨发布 | — | ❌ 未开始 |
| **总计** | **7章 + 沙盒** | **80+** | **0%** |

---

## 关键依赖关系

```
Phase 1 (模拟器) ← Phase 2 (关卡系统) ← Phase 3 (前38关)
                                                    ↓
Phase 5 (编程/汇编器) ← Phase 4 (OVERTURE CPU)
                            ↓
                    Phase 6 (LEG + 函数)
                            ↓
                    Phase 7 (挑战 + 沙盒)
```

**Phase 1 和 Phase 2 是前置基础**，两者完成后才能进入关卡内容开发。

各 Phase 内部可由 AI agent + 人工协作并行推进（例如关卡内容定义和关卡验证系统可以同步开发）。
