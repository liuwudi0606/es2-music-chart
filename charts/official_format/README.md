# 官方格式谱面示例

这里的 JSON 对齐官方 `Chart` / `Note` 字段（见上级目录 `官方谱面逻辑参考.md`）。

**本地工具已支持直接加载**：在 `songs/library.json` 里把 `chart` 指到本目录 `.json`，选歌进 Live 即可（经 `js/official_chart.js` 转 esm）。

## Live 全键（可玩）

| 文件 | 说明 |
|------|------|
| `live_焕然新星_song17_Easy_lv8.json` | SongId=17 Easy Lv8，118 键（Frida 运行时 List\<Note\>） |
| `live_焕然新星_song17_Easy_lv8.esm.txt` | 同上转换出的 esm 文本（调试用） |

## 包内抠出的官方谱壳（SongId=14）

| 文件 | 难度 | Level | 声明键数 |
|------|------|------:|--------:|
| `song14_Easy_lv8_*.json` | Easy | 8 | 142 |
| `song14_Normal_lv15_*.json` | Normal | 15 | 230 |
| `song14_Hard_lv23_*.json` | Hard | 23 | 408 |
| `song14_Expert_lv28_*.json` | Expert | 28 | 695 |
| `song14_Special_lv30_*.json` | Special | 30 | 999 |

对应原始 `.bin` 在 `extracted/official_charts/from_zip/`。`Notes` 紧凑段未完整解码，**不要**当可玩全键。

## 同人全键参考（官方字段布局）

| 文件 | 说明 |
|------|------|
| `tutorial_official.json` | 手写教学谱 |
| `tutorial_from_esm.json` | 由 tutorial_template 粗转 |
| `symphonia_expert_from_esm.json` | 同人 Expert 粗转 |
| `miwakugeki_expert_from_esm.json` | 同人 Expert 粗转 |

```bat
py -3 tools\esm_to_official_chart.py chart_tool\charts\user\tutorial_template.txt -o chart_tool\charts\official_format\tutorial_from_esm.json
```
