# 資料助秘Python設計師CAI

學 Python、邁向軟體設計師之路的 CAI（電腦輔助教學）系統：59 課實作課程，由系統內的「AI CAI 助秘」講解、示範、出題測驗；學員自己寫程式，助秘在旁邊等候發問，**只給提示、不代寫答案**，不限時間，**沒通過不能往下一課**。

開發：吳玉柱 先生 與 Claude AI Opus 5.5

## 功能

- **課程目錄**：六篇 59 課。基礎篇（上、下）、進階篇、設計模式篇（AI 系統架構）、財務會計應用篇、AI 之眼篇（電腦視覺的數學）
- **上課三階段**：講解（看不懂可請助秘換個方式講）→ 示範（可修改、執行，助秘逐段說明）→ 測驗
- **出題有變化**：每課 3～4 個題目範本 × 多組參數，優先出學員還沒做過的變化；也可以請 AI 出全新題目（Python MCP 出題，先在 Python 裡驗證參考解答才給學員）
- **AI CAI 助秘**：使用 Claude API 金鑰；測驗時只給提示（程式碼過多會自動攔下），沒設金鑰也有內建提示
- **評分**：多組測試資料自動比對輸出或回傳值、可規定必須用到的語法（for、def、串列生成式…），錯誤訊息附中文說明
- **學習紀錄**：每次上課的日期、時間、過程、發問、錯誤中經助秘提示、評分、暫停，進度百分比；老師可看全班
- **暫停與暫時下課**：計時暫停；草稿（階段、程式、對話）自動存檔，下次從同一個地方繼續
- **範例實驗室**：自由寫程式，內建虛擬測試用範例資料（商品、員工、成績、財報、人臉關鍵點、設計模式）
- **MCP 伺服器**：`ZMSPyCAI.exe --mcp --user 帳號`，讓 Claude Desktop／Claude Code 也能用這套課程上課，紀錄寫進同一個資料庫
- **語音動態教學**：真人聲音（IndexTTS 照真人錄音樣本產生）配合聚光框一步一步說明
- **虛擬範例**：一鍵建立範例老師、學員帳號與上課紀錄，方便試用與教學

## 平台

| 平台 | 說明 |
|---|---|
| Windows 11 | 安裝檔 `ZMSPyCAI-Setup-<版本>.exe`，內建 MariaDB（埠 3758）、帳號權限、程式內更新；學員程式在獨立子行程執行（逾時自動停止） |
| 線上版 | 同一份網頁放在 GitHub Pages，Python 用 Pyodide（WebAssembly）在瀏覽器執行，資料存在瀏覽器 |
| macOS | `ZMSPyCAI-<版本>-mac.dmg`（Apple 公證），功能同 Windows 版 |
| iPhone／iPad | 線上安裝頁 https://achir1015.github.io/zms-pycai/ios/ （Ad Hoc，限登記裝置）；App 內用 Pyodide 執行 Python |
| Android | `ZMSPyCAI-<版本>-android.apk`，WebView 跑同一份網頁＋Pyodide |

## 開發

```powershell
python -m venv .venv
.venv\Scripts\pip install pywebview pymysql certifi anthropic pyinstaller pillow qrcode
.venv\Scripts\python main.py              # 電腦版
.venv\Scripts\python main.py --web 8770   # 只開伺服器，瀏覽器開 http://127.0.0.1:8770/?k=dev
.venv\Scripts\python tools\check_course.py assets\course\A_basic1.json   # 檢查課程題目（每組參數都實際執行）
.venv\Scripts\python tools\build_windows.py   # 產生安裝檔
```

- 課程格式：`docs/課程格式.md`；評分引擎 `assets/py/grader.py`（電腦版、線上版、MCP 共用）
- 圖示：`tools/make_icon.py`；真人語音：`tools/make_voice.py`（Hugging Face 權杖放 `data/hf_token.txt`，不會進 git）
- `packaging/mariadb` 不進 git，從其他資料助秘系統複製

## 課程來源

課程主題參考《史上最強 Python 入門邁向頂尖高手之路王者歸來》、《Python 在財務與會計上的應用》、《AI 之眼》的章節，以及 [Python-100-Days 繁中版](https://github.com/ateliershen/Python-100-Days-zh_TW)、[Python-Design-Patterns-for-AI](https://github.com/arunpshankar/Python-Design-Patterns-for-AI)；講解與題目全部為本系統原創撰寫，未收錄書籍內容。

## 授權

- 程式：GPL-3.0
- Pyodide（MPL-2.0）、思源黑體 Noto Sans TC（OFL）
