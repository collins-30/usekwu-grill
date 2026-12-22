import type { PrismaClient } from '../db.js';

/** The POS (Moniepoint) account customers transfer to. Edited by a manager, never in code. */
export interface TransferAccount {
  bankName: string;
  accountName: string;
  accountNumber: string;
}

const KEYS = {
  bankName: 'pos.bankName',
  accountName: 'pos.accountName',
  accountNumber: 'pos.accountNumber',
} as const satisfies Record<keyof TransferAccount, string>;

/** The account details, or null until a manager has entered all three. */
export async function getTransferAccount(
  prisma: Pick<PrismaClient, 'businessSetting'>,
): Promise<TransferAccount | null> {
  const rows = await prisma.businessSetting.findMany({
    where: { key: { in: Object.values(KEYS) } },
  });
  const value = (key: string) => rows.find((row) => row.key === key)?.value;
  const bankName = value(KEYS.bankName);
  const accountName = value(KEYS.accountName);
  const accountNumber = value(KEYS.accountNumber);
  return bankName && accountName && accountNumber ? { bankName, accountName, accountNumber } : null;
}

/** Saves all three together, so customers never see a half-changed account. */
export async function saveTransferAccount(
  prisma: PrismaClient,
  account: TransferAccount,
  updatedById: string,
) {
  await prisma.$transaction(
    (Object.keys(KEYS) as (keyof TransferAccount)[]).map((field) =>
      prisma.businessSetting.upsert({
        where: { key: KEYS[field] },
        create: { key: KEYS[field], value: account[field], updatedById },
        update: { value: account[field], updatedById },
      }),
    ),
  );
}
