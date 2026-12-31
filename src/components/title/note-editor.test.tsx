import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NoteEditor } from "./note-editor";

const render = (note: string | null) =>
  renderToStaticMarkup(
    <NoteEditor source="tmdb" id="603" titleName="The Matrix" note={note} readAt={1} />,
  );

describe("NoteEditor", () => {
  it("shows a script in a note as text", () => {
    const html = render('</textarea><script>alert("1")</script>');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;/textarea&gt;&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt;");
  });

  it("has a label with the title, and says nothing about saving before a change", () => {
    const html = render(null);
    const id = html.match(/<label for="([^"]+)"/)?.[1];
    expect(id).toBeTruthy();
    expect(html).toContain(`<textarea id="${id}"`);
    expect(html).toContain("The Matrix");
    expect(html).toMatch(/role="status"[^>]*><\/p>/);
  });

  it("accepts no text before it can save it", () => {
    expect(render(null)).toMatch(/<textarea[^>]* readOnly=""/);
  });

  it("does not carry a note over to the next visitor on the server", () => {
    render("Mine");
    expect(render(null)).not.toContain("Mine");
  });

  it("counts the characters only near the limit", () => {
    expect(render("a".repeat(4400))).not.toContain("characters");
    expect(render("a".repeat(4600))).toContain("4,600 of 5,000 characters");
  });
});
