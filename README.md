# 对话脉络 · Threadmap

一张放在 DeepSeek Harness 对话角落的交互地图。沿着提问、分支和结论回看讨论，点击任意节点就能回到原文。

[安装插件](#安装插件) · [操作指南](#操作指南) · [本地开发](#本地开发) · [发布说明](docs/publishing.md)

![在第 250 轮对话中，右上角地图显示两个活动方案汇入试运营建议](docs/images/conversation.png)

## 安装插件

已在 **DeepSeek Harness 0.4.0-rc.1** 的 Chat 视图中验证。安装到桌面版时，在终端执行以下命令。

```sh
dsh plugin --profile desktop add dsh-plugin-threadmap@latest --registry=https://registry.npmjs.org/ --ignore-scripts
```

使用 Web 版时把 `desktop` 改为 `web`。Windows 桌面版找不到 `dsh` 命令时，可在安装目录打开 PowerShell，调用自带的 CLI。

```powershell
& '.\resources\runtime\cli\bin\dsh.cmd' plugin --profile desktop add dsh-plugin-threadmap@latest --registry=https://registry.npmjs.org/ --ignore-scripts
```

打开一段有文字消息的对话即可看到地图。如果当前窗口尚未加载插件，完全退出 DSH 再重新打开。没有文字消息的空白会话不会显示地图。

要卸载桌面版插件，运行 `dsh plugin --profile desktop remove dsh-plugin-threadmap`。

## 操作指南

假设你们讨论了 250 轮社区图书馆方案。你记得开头说过活动区要和阅读区分开，想回去看看当时的理由。

1. 点击放大镜，输入「活动方案」。用 `Enter` 和 `Shift+Enter` 在结果之间移动。
2. 把指针移到节点上，确认摘要是否是你要找的那段。悬停连线可以查看两端标题和关系。
3. 点击节点，DSH 会滚动并高亮对应的消息或小节。点击连线会跳到箭头指向的内容。

| 悬停连线，查看分支关系 | 搜索并预览第 1 轮的小节 |
| --- | --- |
| ![两种活动从同一个提问分出](docs/images/edge.png) | ![搜索活动方案后查看该分支的摘要](docs/images/search.png) |

![点击地图中的活动方案，原对话滚到第 1 轮并高亮对应小节](docs/images/jump.png)

截图来自 DSH 的隔离测试会话，所有对话内容均为模拟数据。

| 想做什么 | 操作 |
| --- | --- |
| 看清一段分支 | 滚轮以鼠标位置为中心缩放，按住空白处拖动画布。点击百分比恢复原始比例。 |
| 快速浏览长对话 | 拖动右边的滑块，或用底部的上下箭头逐轮移动。最右侧按钮回到最新消息。 |
| 回看前面提过的话题 | 问题旁的「↖2」表示这次提问再次提到了第 2 轮的分支标题，点击可回到该分支。 |
| 给原文腾出空间 | 标题栏可左右换边、放大或收起。有足够空间时，地图会停在 DSH 原生侧栏下方。 |
| 使用键盘 | 画布获得焦点后，使用 `↑`、`↓`、`Home`、`End`、`+`、`-`、`0` 导航和缩放。 |

## 内容和隐私

- **本地生成。** 插件只读取当前会话中可见的文字提问、已完成的回答以及 DSH 的历史预览。不会调用模型、向外部服务发送聊天内容或另外保存聊天记录。
- **按正文结构连线。** 两个同级小节或两个明确的并列方案会形成分支，后面的建议或结论可将它们汇合。三个及以上并列主题暂时保留在一个回答节点里。跨轮链接按分支标题原文匹配，最多显示两个。
- **按需加载。** 长对话先显示 DSH 提供的轮次预览。未加载消息只能搜索到预览里的文字，点击时会请求 DSH 加载原文。画布只渲染视口附近的节点。
- **边界。** 地图反映可见对话的结构，无法推断因果关系。系统提示、隐藏推理、工具输出和图片内容不进入地图。

## 本地开发

使用 Node.js 22.14 或更高版本。界面测试需要本机安装 Chrome。

```sh
npm ci
npm test
npm run test:ui
npm run check:package
```

也可以从源码安装。运行 `npm pack` 后，在项目目录用 `dsh plugin --profile desktop add ./dsh-plugin-threadmap-0.1.0.tgz` 安装生成的本地包，文件名以命令输出为准。

`npm run build` 生成 DSH 客户端和可离线打开的 `preview.html`。如果想在自己的 Windows 桌面版安装目录验证 250 轮历史回跳，先执行 `npm pack`，再将下方路径换成实际安装目录。

```powershell
npm run test:host -- 'C:\Path\To\DeepSeek Harness' --long
```

此命令在 `.local/` 中创建独立的临时 DSH 环境，生成模拟会话，不会向模型发消息。追加 `--screenshots` 可以重新生成本文的四张截图。

## 版本与发布

日常开发不改版本号。维护者明确指定新版本后，推送与清单一致的正式版本标签，由 GitHub Actions 通过 npm 可信发布（OIDC）上传测试过的包，再从空缓存安装并验证。普通提交只运行检查。详见[发布说明](docs/publishing.md)。
