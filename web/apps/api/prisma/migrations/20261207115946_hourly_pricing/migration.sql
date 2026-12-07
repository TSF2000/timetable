-- AlterTable
ALTER TABLE `students` CHANGE COLUMN `price_per_lesson` `price_per_hour` DECIMAL(10, 2) NOT NULL DEFAULT 0;
