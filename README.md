# にげろ！チーズ坂

坂を転がるチーズと追っ手に分かれる、2人用オンライン鬼ごっこ。ビルド不要で、このフォルダをそのまま GitHub Pages で公開できます。

- `js/sim.js` ルール・物理・コース生成・CPU(調整値は先頭の `RULES` `CHEESE` `CHASER`)
- `js/net.js` PeerJS 通信、再接続、時計合わせ、位置の補間
- `js/render.js` Three.js の描画、`js/runner.js` 人体と動き、`js/sculpt.js` 質感と立体の生成(画像・モデル素材は不使用)
- `js/sound.js` 効果音の合成 / `js/main.js` 進行と画面
- `vendor/` Three.js 0.188(使う部分だけを圧縮)と PeerJS 1.5.5。どちらも MIT ライセンス

公開: `sh stamp.sh` で版番号を付けてから `main` と `gh-pages` に送る

手元で動かす: `python3 -m http.server 8000`

捕獲は追っ手の端末で判定し、記録・残り時間・CPU はチーズの端末で計算します。
