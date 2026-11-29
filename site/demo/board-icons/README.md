# 板ごとのアイコンの差し替え

このフォルダに板ID(URLで使われるもの、DBの`boards.id`)を名前に使った画像
(.png/.gif)を置くと、次のデプロイからその板のアイコンとして使われます。
板の管理画面上の設定(`board.icon`)より優先されます。解決の仕組みは
[`src/utils/branding.ts`](../../src/utils/branding.ts) の`resolveBoardIconOverride`を参照してください。

## 命名規則

`<板ID>-0.<拡張子>`(拡張子は`png`か`gif`。両方置いた場合は`.png`が優先されます)

例: 板ID `news` のアイコンを差し替える場合

```
public/board-icons/news-0.png
```

使うのは`0`番の1枚だけです。ライト/ダークによる出し分けはありません。

何も置かれていない板は、管理画面で設定した`board.icon`が使われます。
