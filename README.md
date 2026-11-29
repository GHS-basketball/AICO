# AICO

在同一个聊天室里，让多个 AI 一起工作。

AICO 是一个跑在你自己电脑上的网页应用。你可以接入 ChatGPT（OpenAI API）、Claude、Gemini、Grok、豆包，以及 DeepSeek Harness、Codex、WorkBuddy 这些官方接口，把它们加成不同的参与者。大家阅读同一段对话，分别回复，结果汇总在一个聊天框里。

ChatGPT 网站上的登录会话，以及 Grok Bot 的网页会话，都不能直接接进这个应用。对应位置用的是官方 API。

可以转给队友的步骤写在 [接入指南.md](接入指南.md)。第一次打开时会有内置参与者「小导」和「小选」，都不需要密钥。小导回答怎么接入，也包括怎么从 GitHub 下载技能；小选按设置里的评分帮新手挑模型。默认预设是「省钱」。在对话里 @小导 或 @小选，也可以点右侧按钮再添加。

## 可以做什么

- 给不同的模型起名字、选颜色，并写上各自的角色。
- 在一条对话里 @ 某一个人，或一次发给所有人。选「所有人」时，一条消息只带内置助手和一位计费模型，避免同时叫上多个贵模型。
- 同时回复：几位一起写，谁先返回谁先出现。
- 依次回复：下一位能看到上一位这一轮已经写完的内容，适合先出方案再审阅。
- 支持流式输出。没配密钥的提供商会显示为不可用，不会让页面崩掉。
- 不填任何密钥也能用「小策」「小审」演示，以及「小导」「小选」。演示回复会标明【演示模式】。小选不调用外部模型。
- 对话、参与者和发送方式保存在浏览器本地，刷新还在。
- 众议台：圆桌、评审和辩论。角色有发言预算，反驳必须引用原话，黑板产物和任务完成都要先经过你批准。

## 环境

需要 Node.js 20 或更高版本。Windows、macOS、Linux 都可以。

## 安装和运行

在项目目录里：

```bash
npm install
```

macOS / Linux：

```bash
cp .env.example .env.local
npm run dev
```

Windows 命令提示符：

```bat
copy .env.example .env.local
npm run dev
```

浏览器打开 [http://127.0.0.1:3000](http://127.0.0.1:3000)。

想先体验界面时，`.env.local` 可以先空着。应用默认只监听本机，不对外网开放。

构建后再启动：

```bash
npm run build
npm start
```

## 先不用密钥

第一次打开会有两位演示参与者：

- 小策：负责结构和分工
- 小审：负责挑问题和风险

直接发消息，或点空状态里的「用示例问题试一次」。两位都会在同一个聊天框里回复，并且写明这是演示、不是真实模型。

## 配置 API 密钥

密钥只留在你的电脑上，有两种写法。界面不会把完整密钥回传给浏览器，仓库里也不应该出现密钥。

### 在界面里填写

打开左下角「密钥与接口」，粘贴密钥并保存。文件写在本机的 `data/secrets.json`。这个目录已在 `.gitignore` 里。保存后可以点「测试连接」。

自定义接口（DeepSeek、Moonshot、Ollama、OpenRouter 等）也在这个窗口里添加，可以添加多个。

### 写在 .env.local

复制 `.env.example` 为 `.env.local`，填入对应变量：

| 变量 | 提供商 |
| --- | --- |
| `OPENAI_API_KEY` | ChatGPT / OpenAI。网页登录不能代替这把密钥 |
| `ANTHROPIC_API_KEY` | Claude |
| `GEMINI_API_KEY` | Gemini |
| `XAI_API_KEY` | Grok 官方 API，不是 Grok Bot 会话 |
| `ARK_API_KEY` | 豆包（火山方舟） |
| `WORKBUDDY_CLIENT_ID` / `WORKBUDDY_CLIENT_SECRET` | WorkBuddy 开放平台应用，还要在界面里完成用户授权 |
| `OPENAI_COMPATIBLE_BASE_URL` / `OPENAI_COMPATIBLE_API_KEY` | 一个 OpenAI 兼容接口 |

环境变量优先于界面里保存的密钥。改完 `.env.local` 要重启 `npm run dev`。界面里保存的密钥不用重启。

不要把 `.env.local` 或 `data/` 提交到 Git。

## 添加参与者

在右侧：

1. 填写显示名称。名字要能区分，因为 @ 点名靠它。
2. 选择提供商。还没配置密钥的云端模型会禁用，并带有提示。DeepSeek Harness、Codex、WorkBuddy 会一直出现；没装好或没授权时，发送后会在对话里写出安装或授权步骤，不会让页面崩溃。
3. 选择或自己输入模型 ID。模型名称会变，输入框接受服务商文档里的任何 ID。
4. 可选：写角色，例如「你负责拆任务，不负责定稿」。
5. 选一个颜色，然后添加。

「响应发给所有人的消息」关掉之后，这位不会参加群发，但仍然可以被 @ 到。

## 同一个聊天里怎么协作

- 发送对象选「所有人」：所有打开了「响应全体」的参与者都会看到**到目前为止的完整对话**（你的话，以及其他 AI 已经说完的话），然后各自回复。
- 输入 `@小策`，或在发送对象里选中一个人：只有被点到的人回复。中文名字后面可以不空格，例如 `@小策帮我看看`。
- 同时回复：并行请求。这一轮里，他们还看不到彼此正在写的内容。下一轮就都能看到了。
- 依次回复：按参与者顺序一位接一位。后一位的上下文里包含前一位这一轮的完整回复。

每条回复都会带名字、颜色和模型，方便区分是谁说的。

左侧可以新建、重命名、删除对话。标题也可以点开修改。第一条消息发出后，如果标题还是「新的协作」，会用这句话的开头当作标题。

## 豆包

豆包走火山方舟，地址是 `https://ark.cn-beijing.volces.com/api/v3`，密钥是 `ARK_API_KEY`。区域选华北2（北京），在开通管理里开通语言模型，并在 API Key 管理里修改权限。模型要填完整带日期的 ID，优先 `doubao-seed-2-1-lite-260915`。不要填 `doubao-seed-2-0-pro`。`/models` 成功仍可能在聊天时 404。逐步点击路径见 [接入指南.md](接入指南.md)。

## ChatGPT / OpenAI

参与者里的「ChatGPT / OpenAI」调用的是 OpenAI 官方 API。chatgpt.com 的浏览器登录不能导入到这里，必须使用 `OPENAI_API_KEY`。

## Grok

「Grok」调用的是 xAI 官方 API（`https://api.x.ai/v1`）。这不是 Grok Bot 的网页会话，也不能从 Grok Bot 里导出密钥。在 https://console.x.ai 创建密钥不收费，调用需要预充值，价格见 https://docs.x.ai/developers/pricing ，和 Grok Bot 套餐额度分开。

## DeepSeek Harness

这里的 Harness 是 DeepSeek 的 `dsh`，不是 Harness CI/CD，也不是 Cursor 插件。AICO 执行 `dsh --profile acp`。

密钥不要填进 AICO 的自定义接口。在 Harness 里打开 Settings → Models → DeepSeek Official，贴上 https://platform.deepseek.com 的 `DEEPSEEK_API_KEY`，保存到绿灯。密钥能通过模型列表，但余额不足时聊天会 HTTP 402，需要先充值。

没安装时仍可添加参与者，发送后会提示安装。权限请求出现在聊天里，不会自动同意全盘访问。

## Codex

Codex 用官方 CLI：`codex exec --json`，沙箱 `read-only`。登录是 `codex login` 或 `codex login --with-api-key`，不是 AICO 里的 `OPENAI_API_KEY`。

AICO 会查找 PATH、Windows 上的 `%LOCALAPPDATA%\OpenAI\Codex\bin\*\codex.exe`、WindowsApps，以及 `AICO_CODEX_BIN`。没找到时参与者仍在，发送后给出安装说明。如果出现 401，先关掉指向本机的代理（例如 CC Switch 的 `127.0.0.1:15721`）。

## WorkBuddy

WorkBuddy 走开放平台，不驱动桌面窗口。

1. 在 WorkBuddy 开放平台注册应用，拿到 Client ID 和 Client Secret。
2. 授权范围至少包括 `user.task.readable` 和 `user.task.invokable`。
3. OAuth 回调地址填写 `http://127.0.0.1:3000/api/workbuddy/callback`。如果你改了端口，回调地址也要改成同一个主机和端口，并且和应用里登记的完全一致。
4. 在「密钥与接口」保存凭据，再点「去授权」。授权用的是官方 OAuth 2.1 授权码：`https://www.workbuddy.cn/openapi/v2/authorize` 和 `/token`。
5. 添加 WorkBuddy 参与者。每次回复会创建云端任务（`POST /openapi/v2/tasks`），再用返回的 ACP `link` 和 `token` 流式接收回答。

当前个人账号通常过不了「硬件接入」要求的企业资料。「积分兑换」又不能创建云端任务。在出现带任务权限的个人应用类型之前，先不要把 WorkBuddy 加进对话，也不要编造公司资料。说明见 https://open.workbuddy.cn/docs/third-party-app 。

凭据和令牌只写在本机。云端任务若弹出权限确认，需要你在聊天里点允许或拒绝。

## 自定义兼容接口

Base URL 写到版本前缀，应用会请求其下的 `/chat/completions`。

| 服务 | Base URL 示例 | 模型示例 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| Moonshot | `https://api.moonshot.cn/v1` | `moonshot-v1-auto` |
| Ollama | `http://127.0.0.1:11434/v1` | 本机已拉取的模型名 |
| OpenRouter | `https://openrouter.ai/api/v1` | 该平台的模型 ID |

Ollama 需要先在本机启动，并已经拉取对应模型。

## 出错时会看到什么

- 没配密钥：这位参与者显示「未配置」。如果仍然向他发送，聊天里会提示去「密钥与接口」添加，其他已经配置好的参与者继续回复。
- 401 / 403：密钥无效或没有权限。
- 429：触发了速率限制，稍后再试。
- 404：模型 ID 或 Base URL 不对。
- 网络失败或本机服务没开：提示无法连接。
- 回复写到一半可以点「停止」。失败的回复可以「重试」。

发给模型的上下文是最近 80 条，避免一次请求过大。界面里仍保留完整对话。

## 安全

- `.env`、`.env.local` 和 `data/` 已被忽略，不要手动把密钥写进代码或 README。
- 开发服务只绑定 `127.0.0.1`。本机接口会拿你的密钥去调用模型，不要把它暴露到公网。
- 页面上的接口只接受来自 `localhost` / `127.0.0.1` 的访问。

## 开发

```bash
npm test
npm run lint
npm run build
```

## 众议台

首页仍是自由群聊。侧栏可以打开众议台：

- 圆桌讨论：角色轮流发言。反驳和补充必须引用一条已有消息。每人每议题默认最多 4 条。连续两轮都表示通过，或开了 8 轮，讨论会停。停下来之后给出共识纪要、分歧清单，以及可以一键变成检查点的开放问题。
- 评审：审稿人列出优点、缺陷、风险和建议。至少两条实质缺陷，或写明未发现重大问题。
- 辩论：裁判的模型必须和辩手不同。可以打成平局。裁决写入决策记录。
- 黑板分共识、分歧、产物。聊天里是摘要和引用。产物区只接受已经批准的内容。
- 任务卡在批准前不能标成完成。检查点可以批准、写上修改意见，或否决。否决会记下来；有人再提出同样的方案时，调度器会写明该方案曾在何时被否决、理由是什么。
- 信念分从 50 起。有效反驳下降，有效支持上升。改判会标在时间线上。某个模型超时或离线时，只把该角色标成离线，其他人继续。

四个预设角色是建模师、程序员、审稿人和解说员。系统提示可以改。程序员只给出代码文本，不会执行命令。

## 假设

- 协作记录放在本机 `data/studio.json`。规格里的 Prisma 表结构改成了同一份 JSON：密钥和技能已经在 `data/` 里，再加数据库迁移和原生引擎，会和现有的纯 TypeScript 测试、`data/secrets.json`、`data/skills` 拧在一起。`data/` 仍然不进仓库。议题、消息、信念、黑板、任务、检查点和记忆都在这个文件里。
- 角色卡只保存提供商、模型名、温度、输出上限和发言预算。API 密钥仍只在 `data/secrets.json` 或 `.env.local`。温度和输出上限写进该角色本轮的提示，官方连接器仍按原来的请求格式调用。
- 演示角色和四个预设默认不调用外部模型，所以没有密钥也能把圆桌跑完。如果把角色改成官方模型，这一轮会向该官方接口要一个 JSON 立场；超时、断网或没配密钥时，该角色标为离线，讨论继续。
- 自由群聊里助手消息的默认立场是「补充」。圆桌、评审和辩论里的立场由调度器校验，不只靠提示词。

## 技术栈

Next.js、React、TypeScript。浏览器负责界面、对话和参与者；本机的 Next.js 服务负责转发模型请求和众议台调度，这样密钥不必交给前端保存。

## GitHub 技能

在「密钥与接口」底部的「技能」里，可以粘贴公开的 `owner/repo` 或 github.com 链接。AICO 用官方 API 查找 `SKILL.md`，预览后由你确认才安装。公开仓库不需要令牌；私有仓库使用只读的细粒度个人访问令牌（Contents: Read），只保存在本机。安装时只保存说明文件，不执行脚本。详细步骤见 [接入指南.md](接入指南.md)。

## 许可证

本项目以 MIT License 开源，详见 [LICENSE](LICENSE)。
