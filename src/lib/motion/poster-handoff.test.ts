import { describe, expect, it } from "vitest";
import { posterTransitionName, recallPoster, rememberPoster, titleRouteId } from "./poster-handoff";

describe("poster handoff", () => {
  it("gives a card link and the title route the same transition name", () => {
    expect(posterTransitionName("db-clx123")).toBe("poster-db-clx123");
    expect(posterTransitionName("tmdb%3A550")).toBe(posterTransitionName("tmdb:550"));
    expect(posterTransitionName("tmdb:550")).toBe("poster-tmdb-550");
  });

  it("survives a malformed escape sequence", () => {
    expect(posterTransitionName("100%")).toBe("poster-100-");
  });

  it("reads the route id from title links only", () => {
    expect(titleRouteId("/title/db-1")).toBe("db-1");
    expect(titleRouteId("/library")).toBeNull();
  });

  it("only returns the poster that belongs to the requested title", () => {
    rememberPoster({ name: "poster-a", src: "/a.jpg" });
    expect(recallPoster("poster-a")).toBe("/a.jpg");
    expect(recallPoster("poster-b")).toBeNull();
  });
});
