# 偶像梦幻祭2 Music · 网页谱面工具

浏览器里选歌 → 设置 → Live 游玩，并自带原创谱面编译器。

基于开源同人项目 [S-Asakoto/esmchartplayer](https://github.com/S-Asakoto/esmchartplayer)（判定/计分与官方不同，仅供创作与练习）。

## 在线打开

若已开启 GitHub Pages，访问仓库的 Pages 地址即可（形如 `https://你的用户名.github.io/仓库名/`）。

## 本地预览

```bat
cd chart_tool
py -3 -m http.server 8788
```

浏览器打开 `http://127.0.0.1:8788/`。

## 功能

| 模块 | 说明 |
|------|------|
| 选歌大厅 | `songs/library.json` |
| Live | 官方风音符/判定/连击素材，本地音频或 YouTube |
| 原创谱编辑器 | 文本谱编译、导出、试玩 |
| 播放设置 | 速度 / 延迟 / 音符大小等 |

## 自己加歌

1. 音频放进 `songs/`
2. 谱面放进 `charts/user/` 或 `charts/official_format/`
3. 编辑 `songs/library.json`

谱面写法见页内「谱面格式」，或 `谱面格式说明.md`。
