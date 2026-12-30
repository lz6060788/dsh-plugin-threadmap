# 发布对话脉络

发布对象为 [dsh-plugin-threadmap](https://www.npmjs.com/package/dsh-plugin-threadmap)，对应 [GitHub 仓库](https://github.com/lz6060788/dsh-plugin-threadmap) 中的 [publish.yml](../.github/workflows/publish.yml)。

## 首次设置

GitHub Actions 在收到正式版本标签时发布。新包首次发布需要 npm 的写入授权，后续推荐使用 [npm 可信发布](https://docs.npmjs.com/trusted-publishers/)。

- **包还不存在时**，可以在本地以有发布权限的 npm 账号执行 `npm run check:package`，再执行 `npm publish ./build/dsh-plugin-threadmap-0.1.0.tgz --registry=https://registry.npmjs.org/ --access public --ignore-scripts`。使用与清单匹配的文件名。也可以通过下一项的 GitHub Actions 方式直接发布首版。
- **使用令牌发布时**，由维护者在目标仓库的 Actions secrets 配置 `NPM_TOKEN`。使用仅有必要包写权限、支持非交互发布的细粒度令牌，注意到期时间。不要把值写进 Git、工作流文件或日志。
- **使用 OIDC 时**，在 npm 包设置中添加 GitHub Actions 可信发布者，填入所有者 `lz6060788`、仓库 `dsh-plugin-threadmap`、工作流文件名 `publish.yml`，Environment 留空，授予发布权限。可用支持 [npm trust](https://docs.npmjs.com/cli/v11/commands/npm-trust/) 的 CLI 完成同一配置。切换后移除仓库的 `NPM_TOKEN`。未配置令牌时工作流直接使用 OIDC。

## 发布新版本

1. 在 `main` 上更新 `package.json` 和 `package-lock.json`，例如 `npm version patch --no-git-tag-version`。运行 `npm test`、`npm run test:ui`、`npm run check:package`。
2. 提交版本文件并推送 `main`。普通推送和拉取请求只做验证。确认通过后，为该提交创建与版本完全匹配的标签并推送。下面的 PowerShell 命令会触发公开发布。

```powershell
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
git tag -a "v$version" -m "Threadmap $version"
git push origin "refs/tags/v$version"
```

3. 在 [Actions](https://github.com/lz6060788/dsh-plugin-threadmap/actions/workflows/publish.yml) 查看结果。工作流仅接受已合入 `main` 的 `vX.Y.Z` 新标签。发布作业会重新校验打包作业输出的 SHA-512，发布后轮询官方仓库并比对 `latest` 和包完整性。
4. 遇到发布超时，先运行 `npm view dsh-plugin-threadmap version dist.integrity --registry=https://registry.npmjs.org/` 核实结果。工作流可重跑，已发布且完整性相同的当前版本会跳过上传。遇到同版本内容不一致或版本倒退时，工作流终止。

工作流只在发布作业使用 npm 授权。请限制仓库写权限，尤其是工作流和版本标签的修改权限。
