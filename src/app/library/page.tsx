import { auth } from "@/lib/auth";
import { getLibraryItems } from "@/lib/library";
import { readLibraryTags } from "@/lib/tags/title-tags";
import { LibraryView } from "@/components/library";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const session = await auth();
  const userId = session?.user?.id;
  const [initialItems, tags] = await Promise.all([
    getLibraryItems({ userId }),
    userId ? readLibraryTags(userId) : [],
  ]);

  return <LibraryView initialItems={initialItems} tags={tags} />;
}
