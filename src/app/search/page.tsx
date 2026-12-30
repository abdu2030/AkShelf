import { AppShell } from "@/components/layout/app-shell";
import { PageHeader } from "@/components/layout/page-header";
import { SearchView } from "@/components/search/search-view";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  const initialQuery = typeof q === "string" ? q.trim() : "";

  return (
    <AppShell>
      <PageHeader
        title="Search"
        eyebrow="Find a story"
        subtitle="Search your universe. Find movies, TV shows, and anime across TMDB and AniList."
      />
      <div className="mt-4">
        <SearchView initialQuery={initialQuery} />
      </div>
    </AppShell>
  );
}
