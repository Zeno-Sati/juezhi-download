CREATE TABLE counts (
  day TEXT NOT NULL,      -- 北京时间的日期
  kind TEXT NOT NULL,     -- view 打开下载页 / download 正式版 / test 测试版
  version TEXT NOT NULL DEFAULT '',
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, kind, version)
);
