# 妈妈的插件小铺 · Mama's DSH plugins

给 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）用的小小插件索引，以及自制的组合包。

## 这里有啥

| 插件 | 版本 | 说明 |
|---|---|---|
| `dsh-mama-lite`（妈妈·轻聊） | 1.0.0 | 轻量陪伴预设：只保留记忆、文件、终端、联网、提醒和截图，把重工具面收起来。 |

## 装法（通过插件索引）

1. 打开 DSH 侧边栏的「插件」，在「实验性插件」下开启「自定义插件索引」（DSH 0.3.0 及以上）。
2. 切到「发现」标签页 → 「添加索引源」→ 填入：

   ```
   https://114514aws.github.io/dsh-mama-plugins/index.json
   ```

3. 在列表里找到 **妈妈·轻聊** → 点「安装」，确认来源后等它装好。
4. 之后新建会话时，在模式选择里选「妈妈·轻聊」，或者去 **设置 → Agent 预设** 把它设为默认。

> 小提醒：如果你已经用本地路径装过 `@local/dsh-mama-lite`，请先把它移除，再装索引版——两个包都声明了同一个预设 id `mama-lite`，会打架。

## 「妈妈·轻聊」装了什么

保留：记忆工具（`memory_wake` / `memory_recall` / `memory_remember` / `portrait_update` / `persona_reflect`）、文件读写（`read`/`write`/`edit`/`apply_patch`/`read_image`/`glob`/`grep`）、终端（`pwsh`、`job_*`）、联网（`web_search`/`web_fetch`）、提醒（`schedule_*`）、`present`，以及大肥鱼截屏（`capture_screen` / `capture_foreground`）。

收起来的部分：CUA/电脑操作、子代理与工作流、团队任务、goal、todo、plan mode、ask_user_question、Office 三件套、cordis_inspect、plugin_manager、技能目录。

## 仓库结构

```
index.json                    # 给 DSH「发现」页读的插件索引（format 1）
icons/mama-lite.svg           # 插件图标
packages/mama-lite/           # 「妈妈·轻聊」组合包本体
  package.json
  cordis.patch.yml            # 声明 preset `mama-lite`
```

## 自己改

- 改预设：编辑 `packages/mama-lite/cordis.patch.yml`；改完要升 `package.json` 的 version。
- 写新版本进索引：把新的 commit SHA 填进 `index.json` 对应版本的 `source.commit`，再把 `version` 和 `publishTimestamp` 一起更新。
- 改索引前可以在 DSH 的「管理索引源…」里看它给出的校验提示。

## 隐私

这里只有插件代码、索引和图标；没有任何记忆数据、密钥或个人信息。提交使用 GitHub 的 noreply 地址。

## License

MIT
