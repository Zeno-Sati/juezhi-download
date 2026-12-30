# 觉知下载页 / Sati Download Page

Cloudflare Worker site for juezhi.wesati.com

## 本机预览 / Local Preview

```bash
npx wrangler dev --port 8790
```

打开 http://localhost:8790 查看页面效果。

## 部署 / Deploy

```bash
npx wrangler deploy
```

需要登录 Cloudflare 账号并有权限操作 juezhi.wesati.com。

## 下载统计 / Download counts

- 统计页：https://juezhi.wesati.com/stats#钥匙（钥匙在本机 `~/.wesati-secrets/juezhi-stats/key`，不进 Git）。
- 数据在 D1 `juezhi-stats`，只有 日期、种类、版本、次数。同一处两分钟内重复请求只算一次；机器人和看过统计页的浏览器不算。
- 换钥匙：改本机文件后 `npx wrangler secret put STATS_KEY < ~/.wesati-secrets/juezhi-stats/key`。
