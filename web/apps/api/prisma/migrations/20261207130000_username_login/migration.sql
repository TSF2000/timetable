-- AlterTable: 新增登录账号字段（先允许 NULL，回填后再收紧）
ALTER TABLE `users` ADD COLUMN `username` VARCHAR(32) NULL;

-- 回填：使用邮箱前缀，只保留字母/数字/下划线并转小写；不足 3 位时用 user_<id>
UPDATE `users`
SET `username` = CASE
  WHEN CHAR_LENGTH(
    LOWER(REGEXP_REPLACE(SUBSTRING_INDEX(`email`, '@', 1), '[^A-Za-z0-9_]', '_'))
  ) >= 3
  THEN LEFT(
    LOWER(REGEXP_REPLACE(SUBSTRING_INDEX(`email`, '@', 1), '[^A-Za-z0-9_]', '_')),
    32
  )
  ELSE LEFT(CONCAT('user_', `id`), 32)
END;

-- 邮箱前缀重复时，为后续账号追加 id 后缀
UPDATE `users` u
JOIN (
  SELECT `id`,
         ROW_NUMBER() OVER (PARTITION BY `username` ORDER BY `id`) AS `rn`
  FROM `users`
) d ON d.`id` = u.`id`
SET u.`username` = LEFT(
  CONCAT(
    LEFT(u.`username`, GREATEST(1, 32 - CHAR_LENGTH(CAST(u.`id` AS CHAR)) - 1)),
    '_',
    CAST(u.`id` AS CHAR)
  ),
  32
)
WHERE d.`rn` > 1;

ALTER TABLE `users` MODIFY `username` VARCHAR(32) NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX `users_username_key` ON `users`(`username`);

-- AlterTable: 邮箱改为可空（仍唯一）
ALTER TABLE `users` MODIFY `email` VARCHAR(255) NULL;
