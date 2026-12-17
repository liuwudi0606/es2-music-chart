# 偶像梦幻祭2 Music · 网页谱面工具

纯静态网页：选歌、调设置、Live 游玩、可视化写谱。**只使用官方 Chart JSON + Type A 按键皮**，不再依赖同人 esm 文本。

播放器内核仍参考 [S-Asakoto/esmchartplayer](https://github.com/S-Asakoto/esmchartplayer)（判定窗口/计分与官服不完全相同）。

## 在线玩（GitHub Pages）

开启 Pages（Deploy from branch → `main` → `/ (root)`）后：

`https://<你的用户名>.github.io/<仓库名>/`

## 本地预览

```bat
py -3 -m http.server 8788
```

打开 `http://127.0.0.1:8788/`。

## 功能

| 模块 | 说明 |
|------|------|
| 选歌大厅 | `songs/library.json`（`chart` 指向官方 JSON） |
| Live | 官方 Notes 直载；Type A 贴图 |
| 官方谱编辑器 | 网格摆键 / 导出 JSON / 试玩 |
| 播放设置 | 速度 / **延迟 ±3s** / 重置延迟 / 音源 |

## 延迟校准

- 设置里「谱面延迟」：正值 = 谱面相对音频更早
- 曲目默认偏移：`library.json` 的 `chartOffset`（秒），与滑条叠加
- 仍对不齐：点「重置延迟为 0」后微调

## 维护者加歌

1. 音频放进 `songs/`
2. 官方 JSON 放进 `charts/official_format/`
3. 改 `songs/library.json` 后推送

> 请勿上传无权分发的商业音频/素材。
