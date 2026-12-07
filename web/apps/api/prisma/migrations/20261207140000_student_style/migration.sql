-- AlterTable: 学生课程块风格（0–11），NULL 表示老数据由前端稳定哈希决定
ALTER TABLE `students` ADD COLUMN `style` TINYINT UNSIGNED NULL;
