import type { Prisma } from "@prisma/client";

/** What the owner added to a shelf entry, which is deleted together with it. */
export interface EntryExtras {
  note: boolean;
  tags: number;
  rewatches: number;
}

/** Matches the entries to which nothing was added. */
export const WITHOUT_EXTRAS = {
  note: null,
  tags: { none: {} },
  watches: { none: { isRewatch: true } },
} satisfies Prisma.UserTitleWhereInput;

/** `null` if the title is not on the shelf. */
export async function readExtras(
  tx: Prisma.TransactionClient,
  entry: { userId: string; titleId: string },
): Promise<EntryExtras | null> {
  const found = await tx.userTitle.findFirst({
    where: entry,
    select: {
      note: true,
      _count: { select: { tags: true, watches: { where: { isRewatch: true } } } },
    },
  });
  return (
    found && {
      note: found.note !== null,
      tags: found._count.tags,
      rewatches: found._count.watches,
    }
  );
}
