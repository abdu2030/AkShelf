import React from "react";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageError from "./error";

vi.mock("@/components/layout/app-shell", () => ({
  AppShell: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
}));

describe("PageError", () => {
  it("says the page failed, offers a retry and shows no technical detail", () => {
    const html = renderToStaticMarkup(
      <PageError error={new Error("connect ECONNREFUSED db.internal:5432")} retry={vi.fn()} />,
    );

    expect(html).toContain('role="alert"');
    expect(html).toContain("This page could not load");
    expect(html).toContain("Try again");
    expect(html).not.toContain("ECONNREFUSED");
  });
});
