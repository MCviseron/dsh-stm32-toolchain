# AGENTS.md

本文件是本仓库的工作流约定。任何人（或 AI）在本仓库执行修改指令时，按此执行。

## 工作流程

收到修改指令后，按以下九步执行。逐条固定，保留原意与括注，不得删减。

1. 收到修改指令，开始修改。
2. 修改完成后，代码级别检测。
3. 若要求了实机测试则进行实机测试。
4. 根据发布纪律。执行发布分级。（仅分级）
5. 梳理所有文档
6. 根据分级的发布级别。进行发布（推送+tag）或本地暂存。（明确 npm 发布是随 tag 的 trustpublish）
7. GitHub Release 由 CI 自动补全（publish.yml 在 npm 校验通过后按 CHANGELOG 生成；已存在则跳过）。需要镜像同步时可 npm PUT；断网或补录历史版本时用 gh 兜底。
8. 等待检测 npm 发布成功。
9. 输出。

## 发布纪律（分级）

- 修复类补丁版（0.1.x）：可直接发布，无需询问。
- 新增功能的大版本（0.2.0 等）：必须先征得用户同意才能发布。

> 说明：上一条的 `0.1.x` / `0.2.0` 是举例说明"补丁"与"大版本"两档，判定按语义走——**修复/文档/CI 之类的补丁改动一律直接发**，凡是引入新功能或会改变对外行为的，先问。

## 配套约定

- npm 发布随 tag 触发（GitHub Actions 的 trusted publishing，OIDC，无 token）。
- GitHub Release 由 CI 自动创建（tag → publish.yml → 校验 npm 成功 → 从 CHANGELOG 提取正文 → gh release create，已存在则跳过）；本地 gh 仅作兜底。
- 每个已发布版本都应有对应的 GitHub Release（用 gh 补全）；release 正文从 `CHANGELOG.md` 对应版本段落提取，不再放桌面文件；历史上已放到桌面的 release 文件在发布完成后可删除。

## 附：本机推送需要代理

直连 GitHub 会 `Connection was reset`；本机 7897 端口有代理在听，推送前先设：

```bash
export HTTPS_PROXY=http://127.0.0.1:7897 HTTP_PROXY=http://127.0.0.1:7897
```

（同一环境下 `git push`、`npm view`、`gh` 都需要它。）
## 附：本仓库的检测与验收

```bash
node --check lib/index.js lib/bridge.mjs lib/client.js          # 代码级检测
pnpm test                                                        # 全量测试
node test/client.test.mjs test/bridge.test.mjs \
     test/erase.test.mjs test/sector-erase.test.mjs \
     test/write-memory.test.mjs                                  # 关键串（面板/桥接/烧录协议）
```

- 发布后确认：`npm view dsh-stm32-toolchain version` 的 `latest` 为新版本；`gh release view v<版本>` 已存在且正文来自 CHANGELOG。
- `lib/*` 改动需要重启 DSH 生效（`set_session_end_action`），`scripts/`、`docs/`、`test/` 不需要。
