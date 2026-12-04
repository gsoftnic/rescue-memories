-- CreateTable
CREATE TABLE `User` (
    `id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(191) NOT NULL,
    `passwordHash` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `User_email_key`(`email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Session` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Session_userId_idx`(`userId`),
    INDEX `Session_expiresAt_idx`(`expiresAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Altar` (
    `id` VARCHAR(191) NOT NULL,
    `ownerId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Altar_ownerId_key`(`ownerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Memorial` (
    `id` VARCHAR(191) NOT NULL,
    `altarId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `birthDate` DATETIME(3) NULL,
    `deathDate` DATETIME(3) NULL,
    `portraitId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `Memorial_portraitId_key`(`portraitId`),
    INDEX `Memorial_altarId_idx`(`altarId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Photograph` (
    `id` VARCHAR(191) NOT NULL,
    `memorialId` VARCHAR(191) NOT NULL,
    `storageKey` VARCHAR(1024) NOT NULL,
    `mimeType` VARCHAR(191) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `status` ENUM('UPLOADING', 'AVAILABLE', 'REJECTED') NOT NULL DEFAULT 'UPLOADING',
    `rejectedReason` VARCHAR(191) NULL,
    `description` VARCHAR(2000) NULL,
    `descriptionModelId` VARCHAR(191) NULL,
    `descriptionPromptVersion` VARCHAR(191) NULL,
    `descriptionGeneratedAtUtc` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Photograph_memorialId_idx`(`memorialId`),
    INDEX `Photograph_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ProcessingJob` (
    `id` VARCHAR(191) NOT NULL,
    `photographId` VARCHAR(191) NOT NULL,
    `status` ENUM('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED') NOT NULL DEFAULT 'PENDING',
    `errorMessage` VARCHAR(500) NULL,
    `retryCount` INTEGER NOT NULL DEFAULT 0,
    `nextAttemptAt` DATETIME(3) NULL,
    `startedAt` DATETIME(3) NULL,
    `completedAt` DATETIME(3) NULL,
    `aiModelId` VARCHAR(191) NULL,
    `aiPromptVersion` VARCHAR(191) NULL,
    `aiGeneratedAtUtc` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ProcessingJob_photographId_idx`(`photographId`),
    INDEX `ProcessingJob_status_idx`(`status`),
    INDEX `ProcessingJob_status_nextAttemptAt_idx`(`status`, `nextAttemptAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MemorySuggestion` (
    `id` VARCHAR(191) NOT NULL,
    `photographId` VARCHAR(191) NOT NULL,
    `processingJobId` VARCHAR(191) NULL,
    `text` VARCHAR(300) NOT NULL,
    `reviewStatus` ENUM('PENDING_REVIEW', 'CONFIRMED', 'REJECTED') NOT NULL DEFAULT 'PENDING_REVIEW',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MemorySuggestion_photographId_idx`(`photographId`),
    INDEX `MemorySuggestion_processingJobId_idx`(`processingJobId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ContextualQuestion` (
    `id` VARCHAR(191) NOT NULL,
    `memorialId` VARCHAR(191) NOT NULL,
    `photographId` VARCHAR(191) NOT NULL,
    `text` VARCHAR(200) NOT NULL,
    `status` ENUM('OPEN', 'SKIPPED', 'ANSWERED') NOT NULL DEFAULT 'OPEN',
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `ContextualQuestion_memorialId_idx`(`memorialId`),
    INDEX `ContextualQuestion_photographId_idx`(`photographId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `Memory` (
    `id` VARCHAR(191) NOT NULL,
    `memorialId` VARCHAR(191) NOT NULL,
    `photographId` VARCHAR(191) NULL,
    `sourceQuestionId` VARCHAR(191) NULL,
    `processingJobId` VARCHAR(191) NULL,
    `text` VARCHAR(5000) NOT NULL,
    `provenance` ENUM('AI_GENERATED', 'FAMILY_PROVIDED', 'FAMILY_EDITED', 'FAMILY_CONFIRMED') NOT NULL,
    `reviewStatus` ENUM('PENDING_REVIEW', 'CONFIRMED', 'REJECTED') NOT NULL DEFAULT 'PENDING_REVIEW',
    `originalAiText` VARCHAR(5000) NULL,
    `aiModelId` VARCHAR(191) NULL,
    `aiPromptVersion` VARCHAR(191) NULL,
    `aiGeneratedAtUtc` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Memory_memorialId_idx`(`memorialId`),
    INDEX `Memory_photographId_idx`(`photographId`),
    INDEX `Memory_sourceQuestionId_idx`(`sourceQuestionId`),
    INDEX `Memory_memorialId_reviewStatus_idx`(`memorialId`, `reviewStatus`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MemoryVersion` (
    `id` VARCHAR(191) NOT NULL,
    `memoryId` VARCHAR(191) NOT NULL,
    `text` VARCHAR(5000) NOT NULL,
    `provenance` ENUM('AI_GENERATED', 'FAMILY_PROVIDED', 'FAMILY_EDITED', 'FAMILY_CONFIRMED') NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MemoryVersion_memoryId_idx`(`memoryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `MediaDeletionRetry` (
    `id` VARCHAR(191) NOT NULL,
    `storageKey` VARCHAR(1024) NOT NULL,
    `altarId` VARCHAR(191) NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `lastAttempt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `MediaDeletionRetry_attempts_idx`(`attempts`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `Session` ADD CONSTRAINT `Session_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Altar` ADD CONSTRAINT `Altar_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `User`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Memorial` ADD CONSTRAINT `Memorial_altarId_fkey` FOREIGN KEY (`altarId`) REFERENCES `Altar`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Memorial` ADD CONSTRAINT `Memorial_portraitId_fkey` FOREIGN KEY (`portraitId`) REFERENCES `Photograph`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Photograph` ADD CONSTRAINT `Photograph_memorialId_fkey` FOREIGN KEY (`memorialId`) REFERENCES `Memorial`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ProcessingJob` ADD CONSTRAINT `ProcessingJob_photographId_fkey` FOREIGN KEY (`photographId`) REFERENCES `Photograph`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MemorySuggestion` ADD CONSTRAINT `MemorySuggestion_photographId_fkey` FOREIGN KEY (`photographId`) REFERENCES `Photograph`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MemorySuggestion` ADD CONSTRAINT `MemorySuggestion_processingJobId_fkey` FOREIGN KEY (`processingJobId`) REFERENCES `ProcessingJob`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContextualQuestion` ADD CONSTRAINT `ContextualQuestion_memorialId_fkey` FOREIGN KEY (`memorialId`) REFERENCES `Memorial`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ContextualQuestion` ADD CONSTRAINT `ContextualQuestion_photographId_fkey` FOREIGN KEY (`photographId`) REFERENCES `Photograph`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Memory` ADD CONSTRAINT `Memory_memorialId_fkey` FOREIGN KEY (`memorialId`) REFERENCES `Memorial`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Memory` ADD CONSTRAINT `Memory_photographId_fkey` FOREIGN KEY (`photographId`) REFERENCES `Photograph`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `Memory` ADD CONSTRAINT `Memory_sourceQuestionId_fkey` FOREIGN KEY (`sourceQuestionId`) REFERENCES `ContextualQuestion`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `MemoryVersion` ADD CONSTRAINT `MemoryVersion_memoryId_fkey` FOREIGN KEY (`memoryId`) REFERENCES `Memory`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
