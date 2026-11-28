# AICO

在同一个聊天室里，让多个 AI 一起工作。

AICO 是一个跑在你自己电脑上的网页应用。你可以接入 ChatGPT（OpenAI API）、Claude、Gemini、Grok、豆包，以及 DeepSeek Harness、Codex、WorkBuddy 这些官方接口，把它们加成不同的参与者。大家阅读同一段对话，分别回复，结果汇总在一个聊天框里。

ChatGPT 网站上的登录会话，以及 Grok Bot 的网页会话，都不能直接接进这个应用。对应位置用的是官方 API。

## 可以做什么

- 给不同的模型起名字、选颜色，并写上各自的角色。
- 在一条对话里 @ 某一个人，或一次发给所有人。
- 同时回复：几位一起写，谁先返回谁先出现。
- 依次回复：下一位能看到上一位这一轮已经写完的内容，适合先出方案再审阅。
- 支持流式输出。没配密钥的提供商会显示为不可用，不会让页面崩掉。
- 不填任何密钥也能用「小策」「小审」两位演示参与者把整套协作走一遍。演示回复会标明【演示模式】。
- 对话、参与者和发送方式保存在浏览器本地，刷新还在。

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

豆包走火山方舟的官方接口，地址是 `https://ark.cn-beijing.volces.com/api/v3`，协议与 OpenAI Chat Completions 兼容。

1. 打开[火山方舟控制台](https://console.volcengine.com/ark)，创建 API Key。
2. 在「密钥与接口」里保存到豆包，或写入 `ARK_API_KEY`。
3. 模型填控制台里的 Model ID，或推理接入点 ID（通常以 `ep-` 开头）。界面里的预设只是例子，以你账号里开通的为准。

没有密钥时，豆包显示为未配置，不能被选成参与者。

## ChatGPT / OpenAI

参与者里的「ChatGPT / OpenAI」调用的是 OpenAI 官方 API。chatgpt.com 的浏览器登录不能导入到这里，必须使用 `OPENAI_API_KEY`。

## Grok

「Grok」调用的是 xAI 官方 API（`https://api.x.ai/v1`）。这不是 Grok Bot 的网页会话，网页里的那次对话不能嵌进 AICO。密钥在 [console.x.ai](https://console.x.ai/) 创建。

## DeepSeek Harness

这里的 Harness 是 DeepSeek 的开源智能体（`dsh`），不是 Harness CI/CD。

AICO 使用官方 ACP：本机执行 `dsh --profile acp`，通过 stdio 上的 JSON-RPC 收发。智能体看得到同一条聊天记录。

安装：

- 桌面版按 DeepSeek Harness 的安装说明安装，并保证终端里能运行 `dsh`。
- 或使用官方包：`npx @deepseek-ai/dsh`。装好后重新打开 AICO，「密钥与接口」里会显示是否在 PATH 中找到 `dsh`。

Windows 同样要求安装后能在命令提示符里运行 `dsh`。

如果没安装，参与者仍然可以添加。发送时对话里会提示上面的安装方式，其他模型继续可用。

权限：Harness 如果请求执行或写文件，聊天里会出现「允许 / 拒绝」。AICO 不会自动同意全盘或破坏性操作。三分钟内不选，会按拒绝处理。只选「仅本次」类选项；只有在对方没有单次选项时，按钮才会写明「始终允许」。

## Codex

给已经在用 OpenAI Codex CLI 的同事。AICO 调用官方的 `codex exec`：

- `--json` 读取过程事件
- `--sandbox read-only`，默认只读
- 不使用 `--yolo`，也不使用 `danger-full-access`

因此 Codex 不会自动获得全盘写入。需要登录时，按 Codex 自己的方式：`codex` 里用 ChatGPT 登录，或配置它支持的 API 密钥。模型可以在参与者里填写，会传给 `codex exec --model`。

安装后，Windows、macOS、Linux 都应能在终端运行 `codex`（Windows 上也可能是 `codex.cmd`）。AICO 会在 PATH 里查找。没找到时，参与者类型仍在列表里，发送后会看到安装和登录说明，应用其余部分照常运行。

Codex 和 Harness 可能比普通聊天更慢。气泡上会显示「正在处理」，可以点「停止」。

## WorkBuddy

WorkBuddy 走开放平台，不驱动桌面窗口。

1. 在 WorkBuddy 开放平台注册应用，拿到 Client ID 和 Client Secret。
2. 授权范围至少包括 `user.task.readable` 和 `user.task.invokable`。
3. OAuth 回调地址填写 `http://127.0.0.1:3000/api/workbuddy/callback`。如果你改了端口，回调地址也要改成同一个主机和端口，并且和应用里登记的完全一致。
4. 在「密钥与接口」保存凭据，再点「去授权」。授权用的是官方 OAuth 2.1 授权码：`https://www.workbuddy.cn/openapi/v2/authorize` 和 `/token`。
5. 添加 WorkBuddy 参与者。每次回复会创建云端任务（`POST /openapi/v2/tasks`），再用返回的 ACP `link` 和 `token` 流式接收回答。

凭据和令牌只写在本机 `data/secrets.json` 或 `.env.local`。没有凭据时显示未配置；有凭据但还没授权时显示待授权。

云端任务若弹出权限确认，同样出现在聊天里，需要你点允许或拒绝。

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

## 技术栈

Next.js、React、TypeScript。浏览器负责界面、对话和参与者；本机的 Next.js 服务负责转发模型请求，这样密钥不必交给前端保存。
