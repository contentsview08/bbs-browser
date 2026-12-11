-- 板のフォルダ(お気に入り板のほかに、自分で作る板のまとめ)。1 つの板をいくつのフォルダにも入れられる。
-- お気に入りは favorite_boards のまま(同期・古い版との行き来のため)。ここには自分で作ったフォルダだけを置く
CREATE TABLE board_folders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE folder_boards (
  folder_id TEXT NOT NULL,
  url TEXT NOT NULL,
  connector_id TEXT NOT NULL,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (folder_id, url)
);
