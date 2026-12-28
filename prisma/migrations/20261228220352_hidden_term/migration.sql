-- CreateTable
CREATE TABLE "HiddenTerm" (
    "id" SERIAL NOT NULL,
    "value" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HiddenTerm_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HiddenTerm_key_key" ON "HiddenTerm"("key");

