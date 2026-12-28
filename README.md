# 祖瑪試煉 Zuma Archer 🏹

一條彩色蛇鏈沿著 S 型長路往前爬，拖動底部的射手莉亞左右移動、自動連射，
在蛇頭抵達終點前把整條蛇打爆。純前端遊戲，沒有伺服器、不用登入，
存檔存在瀏覽器的 `localStorage` 裡（每台裝置各自一份）。

## 玩法

- **拖動**畫面左右移動莉亞，箭會自動連射（滑鼠拖曳也可以）。
- 蛇開局整條相連（含尾段），每段蛇身有自己的血量，越後面的段越厚；
  章節越後面整體越難，蛇的速度各章一致。
- 打死中間的蛇段時，前段會往回退，但停在約一個身徑的間隔處，
  不會直接接回成一條，之後前後兩段保持間隔各自前進。
- 打爆蛇段身體只會爆開、不會掉下來。**綠色 +N / 紅色 -N 球**本身沒血量，
  是搭載在蛇段身上，箭射不中球；打掉搭載它的那段蛇，球才會掉下來：
  接住綠球加攻擊力，躲開紅球（會扣攻擊）。
- 每局重打時，血量分布與 +- 球的搭載位置、種類、數值都會重新隨機，
  但同章的總血量與 +/- 總量維持相近，難度不會忽高忽低。
- **星星（天賦點數）只有第一次過關該章節才會發**，重打已通關章節和失敗都不發。
  用星星在「🌿 天賦」逐級點祖瑪天賦：攻擊、箭矢數量、小隊數量，
  17 級解鎖貫穿之箭，40 級全滿後可無盡升級攻擊。
- 背景音樂（主畫面輕快版、戰鬥緊湊版）與音效可分開開關，右上角按鈕切換。
- 主畫面右上「⚙ 存檔」可匯出／匯入存檔碼備份、跨裝置搬移，
  滑到最下方有「重置存檔」（二次確認，星星／天賦／章節全歸零）。

## 在 GitHub Pages 上玩

這個 repo 根目錄就是可直接部署的靜態站：`index.html` + `assets/`，
全部相對路徑，不需要 build 步驟。

1. 把這個 repo 推上 GitHub。
2. 到 repo 的 **Settings → Pages**。
3. **Build and deployment → Source** 選 **Deploy from a branch**。
4. Branch 選 `main`、資料夾選 `/ (root)`，按 **Save**。
5. 等一兩分鐘，頁面上會出現網址：
   `https://ee276776.github.io/Zuma-Archer/`

之後每次 push 到 `main`，Pages 會自動更新。

## 本機開發

原始碼在 `src/`（React + TypeScript + Tailwind CSS，canvas 渲染戰鬥畫面）。

```bash
bun install
bun run build   # 重新打包，產出根目錄 index.html + assets/
```

改完 `src/` 後記得跑一次 `bun run build`，把更新後的 `index.html` 和
`assets/` 一起 commit，Pages 上才會是新版。
本機預覽可起任一靜態伺服器，例如 `bunx serve .` 後開瀏覽器。

## 檔案說明

| 路徑 | 說明 |
| --- | --- |
| `index.html`、`assets/` | 打包好的靜態站，GitHub Pages 直接服務這兩個 |
| `src/App.tsx` | 遊戲畫面與戰鬥模擬 |
| `src/game.ts` | 章節／天賦／存檔資料與平衡 |
| `src/audio.ts` | 合成背景音樂與音效（Web Audio，無音檔） |
| `src/main.tsx`、`src/index.html`、`src/theme.css` | 進入點與樣式 |
| `build.mjs` | 用 Bun 打包 `src/` 到根目錄 |
