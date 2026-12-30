# Glory Star Wear 询盘发布与恢复

## 基线和测试

Git 从 `1c05c23a3dfac672332bb8e179a77bd10bff7893` 建立独立分支。线上可见内容以 Cloudflare 记录中的 `c85c43ba-451f-49e2-8867-584f10d7d3c6` 和保留的 `seo-dec02-release` 为基线。主页、西语报价页、套装页、sitemap 和询盘客户端均与线上只读抽查的 SHA-256 一致。线上旧接口返回 `enabled: false`。Git 分支引入原工作区已有的 Cloudflare Worker、询盘表单及必要测试，并使用发布包中的表单页面与脚本保留线上已发布的功能。

发布前按当时的线上版本重新核对基线。运行 `npm run inquiry:stage -- /absolute/path/to/seo-dec02-release` 在新工作树生成 `.wrangler/inquiry-release`。脚本要求五个已核验的 SHA-256，并复制现有发布包，仅改动询盘相关脚本、脚本版本、商品报价入口、首页弹窗逻辑和隐私页。线上若有更新，应以经核验的新发布包重新制作覆盖包。Wrangler 只使用这个目录作为静态资源。

- `npm run inquiry:test` 在本地使用假 SMTP、SQLite 和浏览器脚本模拟。MIME 测试用 Nodemailer 的内存输出。
- 用 `wrangler d1 migrations apply INQUIRY_DB --local --persist-to .wrangler/inquiry-local-state --config wrangler.jsonc` 建本地表，然后运行 `node scripts/smoke-inquiry-d1.mjs`。测试把真实的本地 D1 绑定注入 Worker，禁用邮件并清理它自己的合成询盘。
- `npm run inquiry:browser` 从本机回环地址加载已暂存的六语报价页，以 Chrome 验证 390px 和 1280px 视口。HTTP 收据由本地模拟服务返回。可用 `GSW_TEST_CHROME` 指定 Chrome 可执行文件。

## 上线配置

1. 在现有 Cloudflare 账户中，为 `glorystarwearing` Worker 创建专用 D1，使用 `INQUIRY_DB` 绑定。在部署配置中把 `00000000-0000-0000-0000-000000000000` 换成实际数据库 ID，并在该数据库应用 `migrations/0001_inquiries.sql`。原来的 WWW 重定向由现有 Worker 继续处理。
2. 用 Cloudflare 加密 Secret 提供独立随机的 `INQUIRY_RATE_SECRET`，至少 32 个字符。它用于生成防垃圾所需的网络标识。保留现有 Cloudflare 路由，并确认 Worker 每五分钟执行一次 Cron。
3. 确认既有业务邮箱 `kevin@glorystarwears.com` 的 SMTP 主机、端口、账户和客户端授权码。此前保留的设置是 `smtp.qiye.163.com:465` 和同一邮箱。通过 Cloudflare Secret 设置 `SMTP_PASSWORD`，启用通知用 `INQUIRY_EMAIL_ENABLED=true`。只有取得单独的上线与测试邮件授权后，才做生产 TLS、认证和投递验证。配置缺少 SMTP 时，D1 模式照常接收并保留待通知询盘。GET 的 `emailEnabled` 反映配置状态。
4. 仅为需要处理询盘的人员授予 Cloudflare D1 权限。活跃数据库保留询盘 90 天，防垃圾网络标识约一天后清除。D1 的 Time Travel 可按现有套餐保留额外的备份时间。邮件沿用业务邮箱的保存安排。当前代码不把询盘内容发送给站点分析服务，也不将表单、数据库或密钥纳入静态发布包。

## 处理通知异常

使用 Cloudflare 内部 D1 控制台按状态检查。日常检查时只选必要的列，例如 `reference, state, attempts, created_at, next_attempt_at`。需要查看客户提出的问题时，按已知编号查看 `payload`。请勿把查询结果复制到公共日志。

- `queued` 等待配置就绪或处理。网站已在 D1 保存时返回带编号的收据。SMTP 发件端明确接受后，状态变为 `notified`。
- `retry` 表示 SMTP 明确拒绝或在邮件正文交付前失败。用户重试和 Cron 使用同一个编号与邮件 Message-ID，并遵守退避时间。连续六次失败进入 `review`。
- `uncertain` 表示可能已交付但确认丢失，或工作进程在持有发送租约时退出。使用询盘编号及 `<询盘编号@glorystarwearing.com>` 在企业邮箱和服务商记录核对，并确认旧发送已结束。若已收件，在 D1 把该条标记为 `notified` 并填写 `notified_at`。若已确认未接收，或已修复进入 `review` 的 SMTP 故障，可将同一条设为 `queued` 并将 `next_attempt_at` 置为当前毫秒时间，保留原编号和计数。下一轮 Cron 会接续处理。
