#!/bin/sh
# 公開前に実行: 全ファイルの読み込み先に同じ版番号を付け、古い版と新しい版が混ざるのを防ぐ
cd "$(dirname "$0")" || exit 1
v=$(cat index.html style.css js/*.js vendor/*.js | sed 's/?v=[0-9a-f]*//g' | sha1sum | cut -c1-8)
sed -i -E "s#(from '[^'?]+\.js)(\?v=[0-9a-f]*)?'#\1?v=$v'#" js/*.js
sed -i -E "s#((src|href)=\"[a-z/.0-9]+\.(js|css))(\?v=[0-9a-f]*)?\"#\1?v=$v\"#" index.html
echo "$v"
