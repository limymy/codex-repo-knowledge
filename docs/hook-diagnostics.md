# 本地 Hook 核验

本页帮助区分三个问题：插件是否已启用、Hook 脚本是否运行、Agent 是否实际采用维护职责。它们需要不同证据，不能仅凭开关或一条日志互相替代。

## 准备可核验的本地线程

先按 [安装指南](installation.md) 检查运行环境与信任。命令 Hook 需要本地编排；云编排的 dots/Work Cloud 不支持本地插件命令 Hook，即使工具在电脑上执行。依据见 [官方支持说明](https://learn.chatgpt.com/docs/hooks#managed-hooks-from-requirements-toml)。

在专用测试 Git 仓库中使用已安装的插件，保留正常沙箱与审批。Codex CLI 提供 `/hooks` 审查定义；不假定所有 App 版本有相同的命令或日志界面。CLI 核验的结果也不能证明 App 线程执行了 Hook。更新后检查宿主显示的实际定义及待审状态，不手工填信任哈希。

## 启用并读取事件

把 diagnostics 合并到测试仓库已有的 `.repo-knowledge.json` 中，不覆盖其他配置。没有文件时可创建：

```json
{ "version": 1, "diagnostics": true }
```

重新开始本地线程，让 SessionStart 在启用诊断后运行。成功写入诊断时，它的 systemMessage 会向宿主 UI 或事件流提供读取器 argv，包含宿主实际使用的数据位置。该消息不保证自动送达模型；操作者可把真实显示的参数复制给 Agent。参数是 JSON 数据，应逐项正确引用，不能直接当作 shell 文本 eval。

可以向该线程提出：

```text
请只检查 Repo Knowledge 的诊断。若能取得本线程实际提供的 diagnostics
reader argv，按参数读取一次并说明事件及证据边界；若没有，请明确说明。
不要猜数据目录、扫描其他会话或手工运行 hook.mjs。
```

任务结束后再读取一次，才能观察上一回合的 Stop。当前回合尚未结束时，没有它的 Stop 属于正常情况。

若已从该线程或宿主可信信息中取得真实路径，也可在终端读取：

```bash
node /path/to/installed/plugin/scripts/rk.mjs diagnostics --cwd /path/to/test-repo --data-dir /actual/host/PLUGIN_DATA
```

三个路径都必须来自已确认的信息。源码目录、doctor 输出或自行创建的临时目录不能代替宿主数据目录；本文不提供猜测的 App 日志位置。

## 先看提示里的事件和故障码

新版本的提示形如 `Repo Knowledge [Stop / state-read]: …`。事件表示哪一步未完成，故障码区分该步骤里的问题。提示后的 “no continuation requested” 表示插件没有要求 Codex 继续一轮，不会回滚已经完成的工作。

| 提示中的故障码 | 优先检查 |
| --- | --- |
| `input-read`、`input-limit`、`input-encoding`、`input-json`、`input-event` | Codex 与 Hook 之间的输入。记录 Host 版本、报错时机和故障码，不要上传原始 JSON 或答复正文。解析失败时事件可能未知。 |
| `runtime-init` | 当前安装版本和插件附带文件是否完整；不要手改安装缓存。 |
| `config-invalid` | 检查项目根目录的 `.repo-knowledge.json` 与配置的目录。 |
| `git-snapshot` | 在同一工作区用 `doctor` 检查 Git 和快照。终端结果不一定代表桌面 Hook 的环境。 |
| `data-missing`、`data-unsafe`、`data-access` | 检查宿主提供的插件数据目录。不要把该目录指向业务仓库，也不要关闭路径检查。 |
| `state-busy`、`state-lock`、`state-read`、`state-write` | 区分同回合锁、读状态和保存失败。先试新回合；不要删除仍可能使用的锁。 |
| `runtime-error` | 未分类异常。保留故障码和触发时机，避免靠猜测重装。 |

宿主未启动 Node、命令未获信任等发生在插件进程启动之前的问题，不会生成上述提示。没有回合 ID 或起始快照时，Stop 仍可正常跳过，不是故障。输入解析或配置错误可能发生在诊断记录可写之前；即使没有记录，界面上的故障码仍有用。

## 用 Doctor 和 Diagnostics 接着查

`doctor --cwd <项目>` 分别报告 Git 工作区、项目配置、快照和插件数据目录。只在明确知道实例所用目录时传 `--data-dir <实际 PLUGIN_DATA>`；如果当前进程没有该环境变量又没传参数，结果就是 `not-checked`。它不会创建目录或写入探针，也不声称验证了宿主进程的写权限。快照的 `incomplete` 表示触及预算或安全边界，不等于 Git 本身坏了。

`diagnostics` 分开报告记录开关（`enabled`）和读取结果：`present` 是有记录，`empty` 是当前项目无记录，`no-state-directory` 是状态目录尚不存在；`unavailable` 才表示检查无法完成，其 `error.code` 沿用 Hook 故障码。关闭诊断不会清除已有记录。两条命令均以 JSON 输出；实际检查失败使用退出码 1，正常空结果或快照按设计不完整使用退出码 0。

## 在 Windows 桌面端核验原生 Stop

1. 在正常桌面配置下使用已审查的插件版本，记录 App 版本；不要修改安装缓存、手填信任哈希或降低沙箱权限。
2. 在专用 Git 测试项目启用 `diagnostics`，新开本地会话。若启动提示给出了读取器参数，保留实际参数。在同一会话完成一个短只读任务，待答复彻底结束后再读取 Stop 记录。必要时分别试一条 ASCII 答复和一条中文答复，不保存答复正文。
3. 检查同一时间窗口内的 `Stop started` 和随后结果。只有宿主正常调用的事件才算原生证据；离线测试、手工调用和没有记录都不能替代它。遇到提示时记录 App 版本、故障码、阶段和大致时间即可，不要导出原始输入。

## 判断事件与维护效果

事件记录包含 UTC 时间、事件名、白名单来源、阶段和固定结果类别：

| 字段或结果 | 能说明什么 |
| --- | --- |
| started | 有效事件到达了诊断代码 |
| completed | 事件处理已返回结果 |
| context-produced | 生成了维护职责上下文 |
| reminder-produced | 生成了收尾提醒 |
| warning-produced / no-op | 返回提示或正常放行 |
| failed / 固定故障码 | 处理失败；读取器增加对应 `stage`，不记录原始错误文本 |

completed 在标准输出写入之前记录，所以单靠它不能证明宿主收到上下文，更不能证明模型采用了规则。手工运行脚本也会产生记录，不能拿这种记录冒充宿主原生事件。恢复和压缩须使用宿主真实的 resume/compact 操作；普通续聊不能替代。

正常功能核验可以使用一个普通小任务：先确认原生启动与 Prompt 事件，再检查 Agent 是否读取适用规则、维护真正拥有内容的文档，并在需要时报告状态。结束后检查原生 Stop 与宿主保存的当前快照回执；Stop 的 no-op 本身不等于回执成功。只读任务应保持项目不变，也不要求维护状态。人工遗漏状态等辅助分支的测试方法与已有结果见 [测试说明](testing.md) 和 [验证记录](../VERIFICATION.md)，无需在日常任务中故意省略状态。

没有日志不能直接推出未信任或未执行：诊断未启用、配置或输入无效、缺少 Git 根、安全数据目录不可写、锁冲突或写入失败都可能没有记录。没有提醒也不等于故障；无变化、已有回执、缺少稳定回合标识、关闭跟踪或检查不完整时都可能正常放行。

## 数据范围与关闭

诊断按项目散列隔离，保留最新 128 条，读取上限 32 KiB。记录不含提示、文件内容、会话 ID、任意错误文本、路径或密钥，不是完整审计日志。写入失败不会阻止任务，也不修改业务仓库。

结束核验后，将 diagnostics 设为 false 或移除此项，后续事件便不再写入。关闭不会清除已有数据；确需清理时，先结束相关线程，再只删除已确认属于本插件的目标诊断记录。运行数据的其他边界见 [配置说明](configuration.md)。
