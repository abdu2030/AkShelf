import { expect, it } from "vitest";
import packageJson from "../../package.json";
import { APP_VERSION } from "./version";

it("matches the version in package.json", () => {
  expect(APP_VERSION).toBe(packageJson.version);
});
