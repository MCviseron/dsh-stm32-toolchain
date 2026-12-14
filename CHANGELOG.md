# 更新日志

本文件记录项目的所有重要变更。格式参考
[Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循
[语义化版本](https://semver.org/lang/zh-CN/)。

> 本文件曾在开发中被误覆盖，0.1.0 的内容是依据当时的开发记录重建的：条目真实，
> 但原始措辞已不可考。

## [0.2.11] - 2026-12-14

### 兼容 DSH 0.3.0-rc.1
- **破坏性变更修复**：`@deepseek-ai/dsh-client-ui-primitives@0.3.0-rc.1` 把 React 组件从主入口搬到了 `./client` 子路径（主入口只剩 node 侧的 `apply`）。此前我们的 `require("@deepseek-ai/dsh-client-ui-primitives")` 只能拿到 `{apply}`，`Menu`/`Switch` 双双为 `null`，下拉框静默退回原生 `<select>`。现在按 `./client` → 裸包名的顺序尝试，取第一个真正带 `Menu`/`Switch` 的入口；
- 契约核对：`dsh-mcp-client@0.3.0-rc.1` 仍导出 `Config / apply / inject / name / createMcpToolDefinition`（新增 `McpClientHost / McpLocalError / McpToolError`，未使用），`serverName/command/args/env/cwd/toolCallTimeoutMs/failOnStartupError/reconnect` 八个字段全在；`dsh-client-ui-primitives@0.3.0-rc.1` 的 `./client` 子路径提供 `Menu`/`Switch`；
- 声明范围追加 `|| ^0.3.0-rc.1`（保留全部旧范围）：`dependencies` 的 `dsh-mcp-client` 与 `peerDependencies` 的 `dsh-client-ui-primitives`。

### 例行检查脚本修掉两个假阴性
- **陈旧来源优先**：`runtime.json` 记录的是运行时包版本，桌面升级后长期停留在旧值（实测桌面已 0.3.0-rc.1，`runtime.json` 仍是 0.2.2-rc.5）。原来「先命中先用」，会拿旧版本去比更新源，得出「无需更新」。改为汇总四路来源、**取最高版本**，并在 `sources`/`stale` 里保留每条来源与落后说明；
- **跳过范围检查**：原判定先比 `latest <= installed` 就直接 `compatible`，根本没看声明范围。于已装新版本、范围还停在旧值时漏报（实测 0.3.0-rc.1 一度被判 compatible，范围其实是 `^0.2.2-rc.1`）。改为先判范围（`acceptsLatest` + 新增 `acceptsInstalled`），再看版本大小。

### 已知的环境侧问题（非插件缺陷）
- 升级后 DSH 进程启动于 15:31、而 `~/.dsh/profiles/desktop/cordis.patch.yml` 在 15:37 被迁移改写，运行中的宿主仍用旧内容，导致 `stm32-toolchain`、`matlab-mcp` 等条目未上树（`plugin_manager` 报 `unknown-plugin`）。**重启 DSH 即可恢复**。
## [0.2.10] - 2026-12-12

- 工作流固化：新增 `AGENTS.md`（九步工作流程 + 发布分级纪律 + CI Release 约定）；`publish.yml` 补 GitHub Release 自动创建作业（npm 校验通过后从 CHANGELOG 抽正文，已存在则跳过），权限改 `contents: write`，并把发布后的 registry 轮询窗口从 8×12s 放宽到 30×20s、超时只告警不判失败（此前 0.2.5/0.2.8/0.2.9 都被这个假红命中）。

### 例行检查脚本不再因 DSH 改布局而失效
- DSH 0.2.2-rc.5 的安装布局删掉了 `~/.dsh/dsh-runtimes/*/runtime.json`，`scripts/check-dsh-version.mjs` 只认那一个来源，于是整次检查 `exit 1 / runtime.json without desktopVersion`；
- 改为四路兜底，按可信度与代价排序：`runtime.json` → 卸载注册表的 `DisplayVersion` → `app.asar` 里的 `package.json` → 可执行文件 `FileVersion`；任一路拿到版本即继续，全失败才报错，错误信息写明试过哪几路；
- 顺手处理 asar 的 4 字节对齐（数据区起点可能比 `16+headerSize` 多 0~3 字节，逐个试读并用 JSON 校验），否则读出来的是错位字节；
- 新增 `--debug-detect` 开关，逐路打印检测结果，布局再变时可直接定位是哪一路坏了。

## [0.2.9] - 2026-11-21

- 兼容 DSH 0.2.2-rc.5：`@deepseek-ai/dsh-mcp-client` 现有范围 `^0.2.2-rc.1` 已覆盖（同元组预发布），无需追加；已核对 rc.5 导出（`Config/ReconnectSchema/SERVER_NAME_PATTERN/apply/assertTemplateSyntax/connectionStatusOf/createMcpToolDefinition/inject/name/probeServer/resolveReconnectPolicy`）与 `serverName/command/args/env/cwd/toolCallTimeoutMs/failOnStartupError/reconnect` 字段均在。

- 修「清空 python 路径后不再自动探测」：`doctor()` 之前还会回看 `process.env.DSH_STM32_PYTHON`，而运行中进程的环境变量是启动时的陈旧值，会在用户清空后把旧值接回来。现在 doctor 只认传入值，空则用内置默认（自动探测）；`pip-install-pyserial` 同步同一套规则；
- python 项的 `detail` 区分两种情况：`找不到这个 python：<路径>`（路径不存在）与 `没导入 serial`（python 在但没有 pyserial），避免把路径错误读成库没装。

### 填错的路径不再被静默回落掩盖
- `findUV4` / `findCubeMx` / `findArduinoCli`：**显式配置了就只认它**，路径不存在直接返回空，不再悄悄改用自动探测到的另一份安装（「填错也显示 ✓」的真因就在这）；
- 环境项据此如实报错并点名是哪条路径：`设置的路径不存在：D:\nope\UV4.exe`，`need` 里提示「改到真实存在的 …，或清空让它自动探测」；
- 编译/烧录仍会在缺 UV4 时给出明确错误（`UV4.exe not found: set the Keil path in the plugin settings`），不会静默失败。

### 下载中心（T11/T12，链接待填）
- 新增 `lib/downloads.json`（内置清单兜底）：keil / keygen / cubemx / python / arduino 各含 `plugin`(直链)、`quark`、`baidu`、`lanzou` 与 `note`；
- 桥接新增 `get-downloads`：优先拉服务器清单（设置里的「下载清单地址」，4 s 超时，逐项合并，缺项保留内置值，结果缓存 5 分钟），失败则用内置那份并在日志说明；
- 桥接新增 `open-url`：只接受 http/https，走 `cmd /c start`（mac/linux 用 open/xdg-open），支持 `dryRun` 便于自测；
- 修复弹窗里每个工具都有对应的下载按钮：有任意一条链接才可点，否则显示「（未配置）」；点击弹出下载选择弹窗（插件内/夸克/百度/蓝奏，只列已配置的来源）；
- 设置页新增「下载清单地址 (URL)」，宿主设置映射为 `DSH_STM32_DOWNLOAD_MANIFEST`。

### 许可证修复（T7）
- 许可证项的修复弹窗补 5 条判断依据（这是提示，不改许可证）：TOOLS.INI 的 `LIC0=` 只是弱判据；先看 Keil → License Management 的 Product 与到期日；MDK-Lite 的 32 KB 限制对本工程（约 10 KB）不构成问题；绑定 MAC/CID 的许可证换机/换网卡会失效；多版本 Keil 或非默认路径会造成误判；
- 顺手修掉一个**假绿**：Keil 完全没装时 `licensed` 为 `null`，原来用 `!== false` 判断会显示 ✓；改为只有确认 `licensed === true` 才算通过，detail 区分「已授权 / 没有 LIC0 / 没找到 Keil」。

### 设置页与「修复」不再各写各的
- 真因：工具路径有两套存储——设置页写宿主配置（启动时变 `DSH_STM32_*` 环境变量），「修复 → 填入路径」只写桥接的 `.state.json`，所以设置页永远看不到修复结果；而当两边不一致时，`.state.json` 还会**覆盖**环境变量，等于设置页改了也会被吞掉；
- 现在**宿主设置为唯一真源**：桥接启动不再从 `.state.json` 回读 `uv4Path/cubeMxPath/pythonPath/arduinoCliPath`（改为只认环境变量）；
- 「修复 → 填入路径」成功后，额外把同一个值写进宿主设置（`/settings/mutate`），设置页随即显示；设置页保存本身早已会 `set-tools` 推给运行中的桥接，两个方向都通了；
- 宿主设置新增 `arduinoCliPath` 字段并映射为 `DSH_STM32_ARDUINO_CLI`；桥接设置补上该键的默认值（此前 `settings.arduinoCli` 恒为 undefined）。

- 修复弹窗打磨：pip 找不到 python 时不再显示 `spawn C:\PY ENOENT`，而是「找不到这个 python：… （点「填入 Python 路径」…）」；弹窗里的结果行按成败红/绿着色。

- 修 `pip-install-pyserial` 里的变量遮蔽：局部 `const log = …` 把日志函数盖住了，失败分支一调 `log('sys', …)` 就抛 `log is not a function`（面板「修复」弹窗里显示的就是它）；改名 `tail` 并回归验证失败分支。

### 修掉「设置了却不生效」的同类 bug（审计结果）
- **doctor 读设置**：python 路径以前写死，填错也显示就绪（已修）；
- **重启丢工具路径**：启动回读写的是 `settings.uv4Path/cubeMxPath/pythonPath`，运行时读的却是 `uv4/cubeMx/python`，重启后自定义路径全丢（已修，并补 `arduinoCliPath`）；
- **「重试次数」无效**：`settings.retry` 之前无人使用；现在接到全量缓存的 `attempts` 与串口烧录首轮 `connect` 尝试次数；
- **「ESP 端口」无效**：输入框写的是 `espPort`（默认 23，从未用于连接），实际连接用 `espCtrlPort/espPipePort`；现在该输入框改控制端口（默认 3333），标签改为「ESP 控制端口」；
- **arduino-cli 路径不可配**：`settings.arduinoCli` 只读不写；设置页新增「arduino-cli 路径」，`set-tools` 接受 `arduinoCliPath`，启动会回读。

### 环境修复（第一步）
- 环境检测里**未通过**的项右侧出现「修复」按钮，点开是修复弹窗：原文保留「现状 / 需要」两行提示（不删任何原有理由），再给可执行动作；
- 新增桥接动作 `set-tool-path`：接受目录或 exe，目录会在其中（及一层子目录）自动找 `UV4.exe` / `STM32CubeMX.exe` / `python.exe`，找不到就如实返回 `found:false`，不写脏值；
- 新增桥接动作 `pip-install-pyserial`：用当前配置的 python 跑 `pip install pyserial`，已装则直接返回版本，失败把 pip 尾部日志带回面板；
- 修复动作目前可用：Keil/CubeMX/Python「填入路径」、Python「安装 pyserial 库」、Keil 许可证「我已知晓」；下载类按钮与 arduino 一键安装等后续补齐。

### 最近工程
- 最近工程改成自绘弹层：每行右侧有 **✕**，点它只从列表里移除这条记录（不删除磁盘文件），新增桥接动作 `forget-recent`；
- 最近工程排序：文件已不存在的排到最后，其余按最近使用时间倒序（此前只按写入顺序）。

### 环境与预览
- 环境检测移除「串口设备」「ESP 桥接」两项（它们是随时变化的状态，不是固有能力；在线信息仍在状态卡与串口卡显示），环境项由 8 项减为 6 项；
- 设置里的日志预览补上 **固件** 频道样本行（此前只有 编译/烧录/串口/系统 四种颜色能预览）。

### 不再阻塞 DSH 更新
- 桥接进程改用**用户目录**的 Node（`~/.dsh/dsh-runtimes/.../node.exe`），不再占用安装目录里的 `resources\runtime\...\node.exe`（安装器要重写它，被占用就会「更新尚未安装」）；仍支持 `DSH_STM32_NODE` / `DSH_NODE_EXECUTABLE` 覆盖；
- 桥接收到 stdin EOF（已与 Host 完成 MCP 握手后）、SIGTERM、SIGINT 时**毫秒级退出**：先结束所有 SSE 长连接、清定时器、关 HTTP 服务再退出；实测 8–11 ms（原先要等 MCP 的 2 s + SIGTERM + 2 s，会吃掉 Host 的 5 s 退场预算）；
- Host 侧 `/api/dsh-stm32-toolchain/stream` 的 SSE 响应在插件退场时主动销毁，避免在途 socket 拖住停止/加锁。

## [0.2.8] - 2026-11-13

- 兼容 DSH 0.2.2-rc.3：`@deepseek-ai/dsh-mcp-client` 现有范围 `^0.2.2-rc.1` 已覆盖（同元组预发布），无需追加；已核对 rc.3 的导出（`Config/ReconnectSchema/SERVER_NAME_PATTERN/apply/assertTemplateSyntax/connectionStatusOf/createMcpToolDefinition/inject/name/probeServer/resolveReconnectPolicy`）与 `serverName/command/args/env/cwd/toolCallTimeoutMs/failOnStartupError/reconnect` 字段均在。

- 新增板型 **ESP32-S3 (N16R8)**：`esp_sr_16` 分区（3 MB 应用 / 6 MB 文件系统），全量缓存上限 5.5 MB；二级引导程序按板型写到 0x0，`--chip` 跟随板型（esp32s3）；传输下拉新增占位项「SW 远程烧录/调试（未实现）」，选中后烧录会明确报错。

## [0.2.7] - 2026-11-07

- 兼容 DSH 0.2.2-rc.1：`@deepseek-ai/dsh-mcp-client` 范围追加 `|| ^0.2.2-rc.1`（新预发布属于 0.2.2 元组，原 `^0.2.1-rc.2` 按 semver 严格规则不覆盖）；已核对 rc.1 的导出 `Config/apply/createMcpToolDefinition/inject/name` 与 `serverName/command/args/env/cwd/toolCallTimeoutMs/failOnStartupError/reconnect` 字段均在。

## [0.2.6] - 2026-10-31

### 手机网页（新）
- 电脑当服务器、手机只开网页：`http://<电脑IP>:39021/m`，可「添加到主屏幕」全屏运行；
- 与面板共用同一套状态与设置：串口开关（同步）、终端输出（SSE 跟随）、发送 / 发后清空、连续发送（间隔/次数 -1/停止）、多步命令（多行/间隔/行尾/保存并执行/停止）、PING / RUN 快捷；
- 局域网默认直接可访问（URL 不带令牌）；需要收紧时把 `mobileToken` 设成任意值即可。

### 面板
- 串口发送行：新增「发送」「发后清空」「连续」「多步」；输入框缩到 220px；
- 连续发送：间隔 / 次数（-1 无限）/ 开始 / 停止，运行中显示已发次数；
- 多步命令：一行一条、间隔、行尾可选、保存并执行、停止，显示执行进度；
- 宏与连续**互斥**：后启动的打断先来的（先来的先走）；
- 二级弹窗只能用「关闭」关掉（避免拖选文字时误关）；
- 「固件」日志类别：ESP 固件生成与烧录的**完整** esptool/编译输出逐行可见；
- 日志跟随改用最新一条的 `seq` 触发（原先到 800 条上限后不再跟随）；
- 所有按钮加防重入，桥接对 build/flash/deploy/cube-gen/gen-firmware/flash-esp/stress 单飞互斥。

### 固件
- 上电默认 **8N1**（应用帧格式），串口监视开箱即用；烧录时才切 8E1（`BOOTLOADER` / `#F`），烧完 `RUN` 切回；
- 各板能力矩阵与全量缓存上限（ESP32 1.4 MB / ESP-12E 896 KB / ESP-01S 不支持）；
- ESP8266 接收缓冲 2048（258 字节 AN3155 数据帧不再溢出），写块按芯片 128/256。

- 兼容 DSH 0.2.1-rc.5（`@deepseek-ai/dsh-mcp-client` 的 `Config` 字段与 `apply/inject/Config/name` 导出均已核对，现有范围 `^0.2.1-rc.2` 已覆盖）。


## [0.2.5] - 2026-10-26

此版本用于 npm 发布。

## [0.2.4] - 2026-10-26

> 完整说明见 `docs/发布说明-v0.2.4.md`。

### 本次发布
- **无线烧录可用**：STM32 的 ROM 引导程序要求 **8E1 偶校验**，此前一律 8N1 导致「1 的个数为偶数」的命令字节（`0x44`/`0xBB`/`0xCE`）被静默丢弃，擦除与写内存必然失败；现已按阶段切换（引导程序 8E1 / 用户程序 8N1）。
- 三种链路（流式 / 块级 ACK / 全量缓存）在 ESP32 DevKit 上各连续 3 次成功，端到端 13 s / 3.5 s / 5–6 s。
- 各板能力矩阵与全量缓存大小上限（ESP32 1.4 MB / ESP-12E 896 KB / ESP-01S 不支持）。
- 修掉两个「假成功」：ESP8266 烧录假成功、日志被截断；压测按钮崩溃。
- 面板：新增「固件」日志类别，所有按钮防重入，桥接重操作单飞互斥，三块卡片固定高度。


### Added
- **8E1 偶校验**：STM32 的 ROM 引导程序要求偶校验，8N1 会让「1 的个数为偶数」的命令字节被静默丢弃（`0x44`/`0xBB`/`0xCE`），这正是此前擦除/写内存必然失败的根因。固件按阶段切换：引导程序 8E1、用户程序 8N1；主机串口同样改为 8E1。
- 三种链路全部实测可用：流式 13–14 s、块级 ACK 6 s、全量缓存 6–7 s（11 KB 镜像）。
- 各板能力矩阵：ESP-01S 只支持流式（1 MB Flash 放不下全量缓存的文件系统），ESP-12E 与 ESP32 三种全支持；面板按板型标注不支持的链路。
- 全量缓存双层大小校验：主机上传前按 1.4 MB（ESP32 DevKit 缓存分区）拒绝，ESP 侧 `#I` 再按 `min(策略上限, 文件系统剩余)` 复核并回 `+I err big <cap>`。

### 新增

- **链路模式可选（三种都已实现）**：烧录设置里新增「链路模式」——流式（默认）/ 块级 ACK / 全量缓存。选择写进生成的 ESP 固件（`LINK_MODE`），固件在 `+READY`/`+STATUS` 里回报 `link=`。
  - 块级 ACK：ESP 自己完成写内存三段握手并本地重试，每块只占一次 TCP 往返；
  - 全量缓存：镜像先落到 ESP 文件系统（`#I/#S/#F`），再由 ESP 复位、同步、擦除（AN3155 `N=扇区数−1`）、按 256 字节写、GO，进度用 `+F` 回报；断网等于什么都没烧。
  - 三种板型（ESP-12E / ESP-01S / ESP32）× 三种链路共 **9 种组合全部编译通过**，详见 `docs/链路模式说明.md`。
- 工程卡片新增 **「以 Keil 打开」**：用 UV4 图形界面打开当前工程（编译/烧录仍走 headless）。
- **打开 .ioc 变成下拉**：可选「打开当前工程的 .ioc」或「只打开 CubeMX（不打开工程）」。

### 变更

- **全量缓存上传加了三层校验**：每片 `#S <偏移> <长> <CRC16>` 由 ESP 先回 `+S begin` 再收数据、校验通过才落盘（失败自动重发，最多 3 次）；全部传完再用 `#Z` 做整镜像校验，通过才允许 `#F` 烧录。面板日志直接采用 ESP 回报的阶段与进度（`reset / sync ok / erase ok / write x/y`）。
- F407 测试固件（`F407-Wifi-Test`）改为 **PA6/PA7 交替闪烁**（500 ms 换相）。

- 生成的固件文件名改为 **`<板型>-<链路>-<时间戳>.bin`**（如 `esp32-spool-…`、`nodemcu-stream-…`），ESP32 还会附一份同名的 `.parts.json` 记录 bootloader/分区表/应用的偏移，烧录时按它逐区写入。

- 一键按钮改名 **「一键下载」**（编译 + 烧录），是否顺带抓 5 秒串口日志写在悬浮说明里，省出工具栏宽度。
- 压测包放大：板端回环缓冲 4 KB → **16 KB**，工具上限提到 16384 字节，面板「压测」按钮改为发 **4 KB**。


## [0.2.3] - 2026-10-24

### 新增

- **串口压测**：`stm32_serial_stress {bytes}`（面板「环境 → 压测」）发伪随机数据让板子原样回环，报告丢失字节、错字节与首个差异位置；板端协议为 `LT <n>`（回 `+LT <n>` 后进入二进制回显，2 秒无新字节自动退出），压测结论由面板回传一行 `R ...` 显示在 ST7735 上。
- **面板 → 会话投递修好**：宿主没有 `sessions.prompt`，改为 App 自己的做法 `agents.get(id).followup({id, role:'user', content, source:{kind:'user'}})`；发送成功后自动跳到该会话。
- **来源标记**：面板转发的消息带 `[来自stm32总管]` 前缀（幂等），接收会话可据此区分来源。
- **新会话提示词**补齐压测工具、面板「压测」入口与来源前缀的含义。

### 修复

- ESP 管道改用优雅 FIN 关闭，避免 `pipe=on` 僵尸客户端吞掉下一次写入。
- 管道已断开时写入立刻报「ESP 管道已断开（ESP 重启或网络中断）」，不再抛底层 `ERR_STREAM_DESTROYED`。

## [0.2.2] - 2026-10-24

### 新增

- **CI 发布**：`.github/workflows/publish.yml`（推 `v*` tag → 测试 → 校验 tag 与版本一致 → `npm publish --provenance`，OIDC 免令牌）与 `check.yml`（推 main / PR 跑语法与测试）。
- **兼容性巡检**：`scripts/check-dsh-version.mjs` + `docs/dsh-compat.md`，一条命令读出已安装的 DSH 版本、更新源最新版本，以及 `dsh-mcp-client` 的声明范围是否覆盖（退出码 0/2/3 供定时任务分流）。
- **串口监视波特率可选**：下拉含「自动检测」（逐个试常见速率、按可读字符比例挑最优）与 9600~921600 手选，与烧录用独立设置。
- **ESP↔STM32 串口速率可选**（默认 115200）：生成固件时写入 `wifi_creds.h` 的 `PIPE_BAUD`。
- **进程锁卡片**：显示是否有**别的 DSH 实例 / 桥接进程**正占用板子（pid、操作、持续时长），补满第二行。
- 无线串口断开时会明确报「无线串口已断开（ESP 重启或网络中断）」，不再假装仍连着。

### 修复

- **占用卡片从不点亮**：面板按 `lease.expiresAt` 算倒计时，而桥接只发 `expiresInSeconds` → 永远算出 0 → 一直显示「空闲」。
- **串口回显谎报成功**：原来先写日志再发送，管道已死（`ERR_STREAM_DESTROYED`）时也会显示 `→ 文字`；现在只在发送成功后回显，失败显示 `→ 发送失败：原因` 并关闭监视器。
- **中文乱码**：无线串口按 latin1 逐块解码，CJK 变成 `ï¼？`；改为保留字节、按 LF 切行后按 UTF-8 解码。
- **无线串口打开时静默失败**：勾「无线串口」后点「打开串口」会用旧 IP 直接报错；现在先连、失败即自动探测、找到后写回设置，并在状态灯旁/日志里逐步说明；完全找不到时给出可读原因。
- 写内存每块 256 → **128 字节**，每块失败**重试至多 4 次**（每次先重新同步），解决「写到 8 KB 就整次失败」。
- 握手失败时会**重新拉高 BOOT0 并复位**（最多 3 次）并记录 ESP 的 `boot0/nrst/rx/tx`，区分「字节没到芯片」和「芯片回了垃圾」。
- ESP 固件：`BOOTLOADER` 改为 **BOOT0 先稳 30 ms → 复位低 200 ms → 释放后 50 ms**，并**回读 BOOT0** 一起回报（线没接好会显示 `boot0=0`）。
- 自动探测提速：单地址超时 350 → 150 ms、并发 64 → 128、首次连接 8 → 2.5 秒，一个网段约 3 秒扫完。

### 变更

- 操作栏按用途分组（编译烧录 / 串口 / CubeMX / 工具），组间竖线分隔；「清空日志」移入日志导航栏。
- 两个波特率改名以消除歧义：操作栏为「本地串口 N/自动」，烧录设置为「ESP↔STM32 串口速率」。
- 安装说明补充 `pnpm add dsh-stm32-toolchain`（npm 渠道），源码联接安装保留。

## [0.2.1] - 2026-10-24

### 变更

- 更新日志改为中文单份维护（`CHANGELOG.md`），英文版不再单独存在；`README.en.md` 指向它。
- 合并了 0.1.0 段落里重复的三个「新增」块。
- 补齐 `package.json` 的 `repository` / `homepage` / `bugs`（指向 `MCviseron/dsh-stm32-toolchain`）与 `publishConfig`。

## [0.2.0] - 2026-10-24

### 新增

- **Wi-Fi 烧录**：通过 ESP 桥接跑 AN3155（`transport: wifi`），全自动 —— 桥接自己拉高 BOOT0、
  给 NRST 一个脉冲，两根线接牢后**不需要按任何键**。
- ESP 固件默认改为 **ESP-12E / NodeMCU** 载板（D2 = BOOT0、D1 = NRST，两者都不是启动脚）；
  ESP-01S 仍可用 `BOARD_NODEMCU=0` 编译，面板新增板型选择。
- **无线串口**：面板的串口监视器可以接 ESP 的管道而不是 COM 口（勾「无线串口」）。
- **ESP 自动探测**（自动探测 ESP）：扫描本网段中在 3333 端口返回 `+STATUS` 的主机并自动填入地址。
- **环境清单**（右侧栏）：Keil、许可证、CubeMX、Python+pyserial、串口设备、ESP 桥接、arduino-cli
  与当前工程，共 8 项，每项给出修复建议；全绿时收起，有失败项自动展开。
- **CubeMX 卡片与操作栏**：「打开 .ioc」用图形界面打开工程对应的 `.ioc`，「生成代码」无界面重生成，
  按钮会变成「生成中…」，进度与结果由状态灯旁的文字和「系统」日志汇报。
- **最近工程**下拉：最近打开过的十个工程，最新在前，已删除的标 ✗。
- **快速上手弹窗**（标题栏「?」）：五步流程、ESP-12E 接线表、常见故障；插件提示词也补上了
  Wi-Fi 流程，新会话开局就知道怎么用。
- 串口 **HEX** 视图与「**显示发送**」开关；发出的行会以 `→` 回显到「串口」频道。
- 契约测试：`test/ui-contract.test.mjs`、`test/env-check.test.mjs`、`test/sector-erase.test.mjs`、
  `test/write-memory.test.mjs`、`test/discover.test.mjs`。

### 修复

- AN3155 按扇区擦除的计数应为 **N = 扇区数 − 1**（直接发扇区数会让 bootloader 继续等下一个扇区号，
  表现为静默 30 秒超时）；并且只擦镜像覆盖到的扇区。
- 写内存改为三次握手（命令 / 地址 / 数据各自等 ACK），数据补齐到 4 字节，符合 F4 bootloader 要求。
- 收到 NAK 后 bootloader 会退回"等待 0x7F"状态：命令现在会先重新同步再重试一次，而不是静默失败。
- `Get (0x00)` 在会拒答的芯片上改为可选（用 `GetID` 识别芯片）。
- 面板布局：卡片改为每行 5 张；日志区按实测可用高度铺满（不再用 `100vh` 估算）；
  环境清单可折叠，不再挤压「诊断」。
- `Card` 现在会渲染 children，卡片内的按钮不再被丢弃。
- 串口回显与「显示发送」开关真正生效（此前一次多行替换因换行符不匹配而静默失效）。

## [0.1.0] - 2026-10-23

### 新增

- DSH 宿主插件（`dsh-stm32-toolchain`）：以 MCP stdio 启动 `lib/bridge.mjs`，并把它的
  回环 HTTP/SSE 接口代理给浏览器端。
- 14 个 Agent 工具：doctor、status、project、build、flash、deploy、checkout、claim、serial、
  logs、chips、ports、open_vscode、cube_gen。
- 无界面 Keil 编译（`UV4 -b`）并返回结构化诊断；ST-Link 下载（`UV4 -f`）；
  任意串口管道上的 AN3155 系统 bootloader 烧录。
- 主页面板：两行状态卡、操作栏、SSE 实时日志（通道标签）、诊断列表、工程选择、串口发送框。
- 设置卡片：四类分组（常规 / 工具链 / 日志文字 / 日志颜色）、细线分隔行、官方 `Switch` 与
  `Menu` 组件、单列 1–8 拖拽的状态卡排序。
- 日志文字选项（字号、行高、行数、换行、时间戳）、各通道颜色、可选渐变背景与实时预览。
- 板级租约：持有者标签、TTL 180 秒、任务运行中每 15 秒心跳、强制释放、跨进程 `.lock.json`；
  `/state` 汇报持有者与时长。
- 会话绑定：`conversation.session.header.actions` 里的控件（和「打开 MATLAB」同一位置），
  三种状态——未绑定 / 绑定本会话 / 绑定在别处，状态存于 `.state.json`；面板通过宿主
  `POST /ask` 发送提示。
- 测试：runtime、settings、client、client-primitives、jump、vscode、lease、presentation、
  paths、no-project、smoke、bridge。
- **ESP-01S Wi-Fi 桥接固件**（`firmware/esp01s/`）：两个 TCP 服务（3333 控制行、3334 裸串口管道）、
  BOOT0/NRST 驱动（`BOOTLOADER`/`RUN`）、EEPROM 凭据存储与配网 AP + 强制门户，
  凭据优先级为 EEPROM → 编译内置 → 配网。
- **生成固件流程**：面板的 Wi-Fi 输入交给 `gen-firmware`，它把 `wifi_creds.h` 写进临时 sketch 副本
  再用 Arduino ESP8266 核心编译（命令行上不出现凭据），随后 `flash-esp` 通过 USB-TTL 写入 ESP。
  对 Agent 暴露为 `stm32_esp_firmware`；Wi-Fi 密码始终留在桥接进程内（`/state` 只报 `hasPass`）。
- **`transport: wifi`**：`lib/wifi.mjs` 用 ESP 桥接实现了 AN3155 的字节管道契约（3333 控制、
  3334 裸串口），`flashImage` 原样复用：BOOTLOADER（BOOT0 高 + 复位）→ 握手 → 分块写入 →
  RUN（BOOT0 低 + 复位）。

### 变更

- 设置尽可能即时生效：表现类走客户端 store，工具链路径用 `set-tools` 推送，扫描根目录随每次扫描发送；
  只有「启用插件 / 注入工作规范 / 桥接端口 / 单次工具超时」需要重启宿主，界面里也写明了。
- 选目录使用应用原生选择器，失败回退到 Vista+ 的 `IFileOpenDialog`，最后才是 `FolderBrowserDialog`。
- 扫描工程会看当前工程的父目录加桌面/文档/下载，可用 `searchRoots` 扩展，并汇报扫描范围。
- 清空日志改为菜单：清空当前日志（当前标签，全部标签则清空所有）与清空所有日志。
- `transport: swd | uart`；ESP 相关字段为 0.2.0 的 Wi-Fi 传输预留。

### 修复

- 设置不生效：DSH 把 `volatile` 配置字段作为实时引用传入，导致所有值回落到默认；`apply()` 现在会解包。
- 陈旧的展示层覆盖了已保存的值；移除后宿主配置为唯一权威，客户端 store 在保存时应用。
- 保存会擦掉表单不再持有的值；`buildOps`/`mergeForm` 现在只写表单自己的字段。
- 被拒绝的操作（例如没选工程）会留下板级占用：工程校验现在提前到租约之前，任务失败时释放隐式租约。
- 「释放」看起来无效（没有状态推送、面板又合并了动作结果）。
- 第二个面板动作被误判为 BOARD_BUSY；无令牌调用者现在共享同一个隐式租约。
- 桥接重启后日志行键重复；现在按进程实例打标，新实例会重置日志流。
- PowerShell 对话框返回的中文路径乱码（`D:\ʵ���Ҿ���`）导致扫描一无所获；
  路径现在以 UTF-8 文件传递，`repairPath` 可还原 latin1 误解码。
- 打开一条诊断会把文件清空：构建日志里是相对路径，`code -g` 按 VS Code 的工作目录解析；
  现在按工程目录解析，文件不存在则拒绝打开；VSCode 按钮打开的是工程**根目录**（从 MDK-ARM/Objects 上溯）。
- 「交给 AI」因 `Cannot destructure property 'source' of 'options'` 崩溃；改为绑定，不再创建会话。

### 已知限制

- 无线 SWD 调试需要 ESP32-S3 跑 CMSIS-DAP over TCP。
- 未暴露页级擦除、选项字节与读保护操作。
