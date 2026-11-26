# FramePlan · 摄影棚布光规划器

FramePlan 是一个在浏览器中运行的摄影布光工具。你可以在平面图上布置相机、灯光、人物和道具，查看取景范围和人物的 3D 受光效果。

- **平面规划** · 调整房间尺寸、导入 SVG 平面图、拖动人物和道具，或用标尺测量两点间的距离。
- **相机取景** · 拖动圆形手柄改变朝向，调整焦段和传感器规格后查看水平视角及平面取景范围。
- **灯光设置** · 设置功率、色温、光束角、灯头高度与俯仰角。俯仰角 0° 表示水平，正值向下。
- **人物预览** · 选中人物查看该位置的受光。3D 浮窗支持拖动、收起和放大，滑动参数面板时仍可看到预览。渲染需要 WebGL 2，光照为近似示意。
- **场景文件** · 用「导出场景」保存 JSON，再通过「载入 JSON 场景」继续编辑。

## 本地使用

在浏览器中直接打开 [`docs/index.html`](docs/index.html) 即可使用。需要通过本地 HTTP 预览时，在仓库根目录执行以下命令，再打开 [本地预览](http://localhost:8000/)。

```sh
python3 -m http.server 8000 --directory docs
```

## 发布到 GitHub Pages

1. 将项目文件提交并推送到 `main` 分支。
2. 打开仓库的 [Settings → Pages](https://github.com/cirnolau-art/shot-planner/settings/pages)。
3. 在 **Build and deployment** 下选择 **Deploy from a branch**，将分支和目录设为 **main** 和 **/docs**，点击 **Save**。
4. 部署完成后，从 Pages 设置页打开站点。

网页及其资源已经放在 `docs/`，可直接从该目录发布。默认项目站点地址为 [cirnolau-art.github.io/shot-planner/](https://cirnolau-art.github.io/shot-planner/)。[GitHub Pages 发布源说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 开发

```sh
npm ci
npm run build
npm test
```

| 路径 | 用途 |
| --- | --- |
| [`docs/`](docs/) | 网页入口、样式、交互脚本和可直接使用的 3D 脚本 |
| [`src/shot-planner-3d.js`](src/shot-planner-3d.js) | 3D 预览源码 |
| [`scripts/build.cjs`](scripts/build.cjs) | 生成 `docs/shot-planner-3d.bundle.js` |
| [`tests/`](tests/) | 布光工具和 3D 预览回归测试 |

修改 3D 源码后，运行 `npm run build`，随源码一起提交重新生成的 3D 脚本。

## 许可

FramePlan 使用 [MIT 许可证](LICENSE)。[Three.js 许可证](docs/shot-planner-3d.LICENSE.txt) 随网页一同发布。
