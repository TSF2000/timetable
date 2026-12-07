/*
  Warnings:

  - Added the required column `class_kind` to the `payments` table without a default value. This is not possible if the table is not empty.
  - Added the required column `format` to the `payments` table without a default value. This is not possible if the table is not empty.
  - Added the required column `subject` to the `payments` table without a default value. This is not possible if the table is not empty.
  - Added the required column `unit_price` to the `payments` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE `lesson_students` ADD COLUMN `price` DECIMAL(10, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `payments` ADD COLUMN `class_kind` ENUM('oneOnOne', 'group') NOT NULL,
    ADD COLUMN `format` ENUM('offline', 'online') NOT NULL,
    ADD COLUMN `subject` ENUM('vocabulary', 'grammar', 'reading', 'speaking', 'writing') NOT NULL,
    ADD COLUMN `unit_price` DECIMAL(10, 2) NOT NULL;

-- CreateTable
CREATE TABLE `student_prices` (
    `id` CHAR(36) NOT NULL,
    `student_id` CHAR(36) NOT NULL,
    `subject` ENUM('vocabulary', 'grammar', 'reading', 'speaking', 'writing') NOT NULL,
    `format` ENUM('offline', 'online') NULL,
    `class_kind` ENUM('oneOnOne', 'group') NULL,
    `price` DECIMAL(10, 2) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `student_prices_student_id_subject_idx`(`student_id`, `subject`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `payments_student_id_kind_subject_format_class_kind_paid_at_idx` ON `payments`(`student_id`, `kind`, `subject`, `format`, `class_kind`, `paid_at`);

-- AddForeignKey
ALTER TABLE `student_prices` ADD CONSTRAINT `student_prices_student_id_fkey` FOREIGN KEY (`student_id`) REFERENCES `students`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
