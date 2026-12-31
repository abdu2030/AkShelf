import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ShelfTag } from "@/lib/tags/tag";
import { TagEditor } from "./tag-editor";

vi.mock("@/actions/tags", () => ({ changeTagsAction: vi.fn() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const render = (tags: ShelfTag[]) =>
  renderToStaticMarkup(<TagEditor source="tmdb" id="603" titleName="The Matrix" tags={tags} />);

describe("TagEditor", () => {
  it("shows the tags of this title with their colour, but not those of others", () => {
    const html = render([
      { name: "Cosy", color: "teal", uses: 2, isOnTitle: true },
      { name: "Rainy day", color: null, uses: 1, isOnTitle: false },
    ]);
    expect(html).toContain('<li data-tag-color="teal"');
    expect(html).toContain('aria-label="Remove tag Cosy"');
    expect(html).toContain('aria-label="Colour of Cosy"');
    expect(html).toMatch(/<a [^>]*href="\/library\?tag=Cosy"[^>]*>Cosy<\/a>/);
    expect(html).not.toContain("Rainy day");
  });

  it("shows a script in a name as text", () => {
    const html = render([{ name: "<script>x</script>", color: null, uses: 1, isOnTitle: true }]);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
  });

  it("has a labelled field with a closed list", () => {
    const html = render([]);
    const id = html.match(/<label for="([^"]+)"/)?.[1];
    expect(html).toMatch(new RegExp(`<input id="${id}"[^>]*role="combobox"`));
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain("listbox");
    expect(html).not.toContain("<ul");
  });
});
