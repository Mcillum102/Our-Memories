# 我们的回忆

两个人的私有回忆网站：相册、问答、Recap、小角落，带节日和四季主题。

- 前端：纯静态页面（没有构建步骤），部署在 Vercel
- 后端：Supabase（Postgres + Storage 存照片 + Auth 登录）
- 记账功能已经搬到 LifeOS（pantry-chef）。完整的旧代码保留在 `ledger-archive` 分支里，`ledger` 表已删（`003_drop_ledger.sql`）。
- 以前调 Claude API 的 Edge Function `claude-proxy` 已经停用：现在部署的只是一个返回 410 的空壳，可以在 Supabase 控制台 → Edge Functions 里直接删掉

Supabase 项目已经建好（`jhyuixdkhpaqrmsosnde`），表、权限和照片 bucket 都已部署。
`config.js` 里的 URL 和 publishable key 是公开的，可以提交；数据靠「登录 + 成员名单 + 行级权限」保护。

下面四步：前三步登录，第四步上线。

## 1. 创建两个登录账号

Supabase 控制台 → 项目 `our-memories` → Authentication → Users → Add user → Create new user。
填邮箱和密码，勾上 Auto Confirm User。给自己和女朋友各建一个。

## 2. 关掉公开注册

Authentication → Sign In / Providers → 关闭 **Allow new users to sign up**。
即使忘了这步也不会泄露数据（见第 3 步的成员名单），但关掉更干净。

## 3. 填成员名单

SQL Editor 里运行（换成你们的两个邮箱）：

```sql
insert into public.members (email) values ('你的邮箱'), ('她的邮箱');
```

只有名单里的邮箱能读写数据、上传照片。

## 4. 部署到 Vercel

Vercel → Add New → Project → 导入这个仓库。Framework Preset 选 **Other**，Build Command 和 Output Directory 留空，直接 Deploy。
没有环境变量要填。

## 本地改代码

没有构建步骤。用任何静态服务器打开这个文件夹就行，比如 `npx serve .`。

## 目录

| 文件 | 作用 |
| --- | --- |
| `index.html` `style.css` | 页面和样式 |
| `app.js` | 所有功能逻辑。删掉的照片先进「最近删除」（相册最下面），30 天后自动清掉；每轮问答的答案和得分存在 `settings` 表的 `quizlog` 那一行（最近 100 轮）。首页「写一条回忆」没存完的草稿只在这台手机的浏览器里，按账号分开，退出登录会清掉。愿望完成后记下的回忆，在自己的数据里带着 `wishId`，愿望那边不写任何东西 |
| `themes.js` `fx.js` `scene3d.js` | 主题、动效、3D 场景（Three.js，只在首页需要时才加载） |
| `gift.js` | 首页的圣诞刮刮乐，和刮开以后的圣诞券（会翻面的卡片，收在「小角落」的圣诞券包里；背面贴照片或视频就算核销）。内容、刮开进度、核销记录都存在数据库 `settings` 表的 `gift` 那一行，不在仓库里；照片和视频放在 `photos` 桶（单个文件最大 50MB） |
| `trips.js` | 「小角落」里的旅行足迹：自己画的地图、城市列表、每个城市去过几次、每一次的回忆和照片。相隔不超过 3 天的记录算同一次。哪个地点在哪个城市由人确认，存在 `settings` 表的 `places` 那一行。点了「帮我查」才会问 Google（Place Details，只要 `addressComponents`，一个地点编号问一次），它的回答只用来认城市，不存；坐标用下面的城市表 |
| `vendor/land.txt` `vendor/land-fine.txt` | 海岸线和大湖（Natural Earth，公有领域）。前一份是全球轮廓，看到足迹图才加载；后一份精细，切成 10° 一块，放大以后才加载 |
| `vendor/cities.txt` `vendor/cities-more.txt` | 城市的中英文名和坐标（GeoNames，CC BY 4.0；一部分中文名来自 Natural Earth）。前一份是 5 万人以上和比较有名的，后一份是小地方，在前一份里找不到才加载 |
| `vendor/fflate.js` | 打 zip 用（fflate，MIT 协议）。只在「设置 → 一键备份」时加载：数据 JSON 和所有照片、海报、券的照片视频打成一个 zip，不含 Google 的 API key。记录是当场从数据库重新读的；有文件读不到会提示「备份不完整」并可以重试。备份里是网站保存的照片版本（压缩过的），不是手机原图 |
| `vendor/qrcode.js` | 二维码生成（Kazuhiko Arase 的 qrcode-generator，MIT 协议）。只在券背面有视频时才加载，扫码打开 `/?c=第几格` 看完整视频 |
| `supabase-shim.js` | 登录页，以及把数据库 / 照片接到 Supabase |
| `config.js` | Supabase 地址和 publishable key |
| `supabase/migrations/001_init.sql` | 表、权限、实时同步、照片 bucket |
| `supabase/migrations/002_heartbeat.sql` | 防暂停用的一行小表 |
| `supabase/migrations/003_drop_ledger.sql` | 删掉搬走了的记账表 |
| `supabase/migrations/004_bucket_video.sql` | 照片 bucket 放行视频、单个文件上限 50 MB（线上已经是这个设置） |
| `api/keepalive.js` | 每天自动跑 4 次（时间在 `vercel.json` 的 `schedules`），避免 Supabase 免费项目因为没人用被暂停 |
