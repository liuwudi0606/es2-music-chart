# 偶像梦幻祭2 Music · 网页谱面工具

纯静态网页：别人打开链接即可选歌、调设置、Live 游玩、编辑原创谱，**不用装客户端**。

基于 [S-Asakoto/esmchartplayer](https://github.com/S-Asakoto/esmchartplayer)（判定/计分与官方不同）。

## 在线玩（GitHub Pages）

开启 Pages（Deploy from branch → `main` → `/ (root)`）后地址为：

`https://<你的用户名>.github.io/<仓库名>/`

访客可直接：

- 玩曲库里已带音频 / YouTube 的歌
- 在「播放设置」里用本机音频、视频或 YouTube 打开只有谱面的歌
- 使用原创谱编辑器编译与试玩

## 本地预览

```bat
py -3 -m http.server 8788
```

打开 `http://127.0.0.1:8788/`。

## 功能

| 模块 | 说明 |
|------|------|
| 选歌大厅 | `songs/library.json` |
| Live | 音符 / 判定 / 连击 / 分数栏 |
| 原创谱编辑器 | 文本谱编译、导出、试玩 |
| 播放设置 | 速度 / 延迟 / 音符大小 / 音源 |

## 维护者加歌

1. 音频放进 `songs/`（或填 `youtube`）
2. 谱面放进 `charts/`
3. 改 `songs/library.json` 后重新推送

> 注意：请勿上传你无权分发的商业音频/素材；公开仓库需自行确认版权合规。
