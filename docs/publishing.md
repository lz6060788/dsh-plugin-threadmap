# 发布对话脉络

[dsh-plugin-threadmap](https://www.npmjs.com/package/dsh-plugin-threadmap) 使用 [GitHub Actions](https://github.com/lz6060788/dsh-plugin-threadmap/actions/workflows/publish.yml) 和 [npm 可信发布](https://docs.npmjs.com/trusted-publishers/)。日常提交和拉取请求只运行检查。只有维护者明确指定版本并推送对应标签，才会触发发布流程。

## 首次发布与授权

下面两步只需执行一次。请在仓库根目录操作，使用 npm 官方源和支持 [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust/) 的 CLI。

1. 在干净的 `main` 提交上运行测试。用维护者的 npm 账号登录，按 CLI 给出的官方链接分别确认登录和首次发布。上传 `check:package` 生成并验证过的压缩包。

```sh
npm ci --ignore-scripts
npm test
npm run test:ui
npm run check:package
npm login --auth-type=web --registry=https://registry.npmjs.org/
npm whoami --registry=https://registry.npmjs.org/
npm publish ./build/dsh-plugin-threadmap-0.1.0.tgz --access public --tag latest --ignore-scripts --registry=https://registry.npmjs.org/
```

2. 确认首版已经能从官方源安装，再授权本仓库的 [publish.yml](../.github/workflows/publish.yml) 使用 OIDC。通过 npm 本人验证后，核对仓库、工作流文件和发布权限。Environment 留空。Actions 无需保存 npm 令牌。

```sh
npm trust github dsh-plugin-threadmap --repo lz6060788/dsh-plugin-threadmap --file publish.yml --allow-publish --yes --registry=https://registry.npmjs.org/
npm trust list dsh-plugin-threadmap --registry=https://registry.npmjs.org/
```

最后给同一提交推送 `v0.1.0` 标签。工作流会比对已发布包的完整性，跳过重复上传，继续执行安装验证。

## 后续发版

1. 在 `main` 上执行 `npm version X.Y.Z --no-git-tag-version`，把 `X.Y.Z` 替换为指定的正式版本号。确认 `package.json` 和 `package-lock.json` 版本一致。
2. 运行 `npm test`、`npm run test:ui` 和 `npm run check:package`。提交版本文件，推送 `main`，确认 CI 通过。
3. 在对应提交上运行下列 PowerShell 命令。推送新标签会公开发布。

```powershell
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
git tag -a "v$version" -m "Threadmap $version"
git push origin "refs/tags/v$version"
```

4. 在 Actions 核对 `test`、`publish` 和 `verify`。工作流要求新标签 `vX.Y.Z` 指向已合入 `main` 的提交，版本与清单一致。只有发布作业拥有 `id-token: write` 权限。它校验 SHA-512 后上传同一份包。验证作业从 npm 官方源使用空缓存安装 `@latest`，检查版本、完整性、服务端和客户端入口、补丁及中英文文案。

## 超时或重跑

先用 `npm view dsh-plugin-threadmap version dist.integrity --registry=https://registry.npmjs.org/` 查询结果，对照 `check:package` 输出。相同版本、相同内容且仍为 `latest` 时，可重跑完整工作流验证安装。同版本内容不同或版本倒退会终止流程。请勿移动已推送的版本标签。
