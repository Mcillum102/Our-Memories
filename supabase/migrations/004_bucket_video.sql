-- 圣诞券背面可以贴视频，所以 photos 桶要放行视频，单个文件上限 50 MB。
-- 001 建桶时只放行图片、上限 10 MB；线上后来改过设置，这里把同样的设置记进仓库，
-- 这样按 001 → 004 重建出来的桶和线上一致。对已经是这个设置的桶，再跑一次什么都不会变。
update storage.buckets
set file_size_limit = 52428800,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/heic','video/mp4','video/quicktime','video/webm']
where id = 'photos';
