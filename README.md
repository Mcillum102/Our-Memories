# 我们的回忆

两个人的私有回忆网站：相册、问答、Recap、记账（多币种 / 分账计算 / 智能记账）、小角落，带节日和四季主题。

- 前端：纯静态页面（没有构建步骤），部署在 Vercel
- 后端：Supabase（Postgres + Storage 存照片 + Auth 登录 + Edge Function）
- 智能记账 / 汇率查询：Edge Function `claude-proxy` 调 Claude API，密钥只存在 Supabase 的 secret 里，不会出现在网页或这个仓库里

Supabase 项目已经建好（`jhyuixdkhpaqrmsosnde`），表、权限、照片 bucket 和 Edge Function 都已部署。
`config.js` 里的 URL 和 publishable key 是公开的，可以提交；数据靠「登录 + 成员名单 + 行级权限」保护。

下面五步里，前三步登录，四步上线，第五步开智能记账。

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

只有名单里的邮箱能读写数据、上传照片、调用 Claude。

## 4. 部署到 Vercel

Vercel → Add New → Project → 导入这个仓库。Framework Preset 选 **Other**，Build Command 和 Output Directory 留空，直接 Deploy。
没有环境变量要填。

## 5. 打开智能记账（需要你自己设置密钥）

1. 在 Anthropic Console 创建一个 API key。
2. Supabase 控制台 → Edge Functions → Secrets → 新增 `ANTHROPIC_API_KEY`，值填这个 key。
3. 可选：再加 `CLAUDE_MODEL` 来换模型，默认是 `claude-sonnet-5-5`。

不设置也不影响其他功能，只是点「✦ 智能记账」和「让 Claude 查汇率」时会提示还没配置密钥。
「让 Claude 查汇率」用到网页搜索，需要你的 Anthropic 账号开了 web search。

## 本地改代码

没有构建步骤。用任何静态服务器打开这个文件夹就行，比如 `npx serve .`。

## 目录

| 文件 | 作用 |
| --- | --- |
| `index.html` `style.css` | 页面和样式 |
| `app.js` | 所有功能逻辑 |
| `themes.js` `fx.js` `scene3d.js` | 主题、动效、3D 场景（Three.js） |
| `supabase-shim.js` | 登录页，以及把数据库 / 照片 / Claude 调用接到 Supabase |
| `config.js` | Supabase 地址和 publishable key |
| `supabase/migrations/001_init.sql` | 表、权限、实时同步、照片 bucket |
| `supabase/functions/claude-proxy/` | 调 Claude API 的 Edge Function |
