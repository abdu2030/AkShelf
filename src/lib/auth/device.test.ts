import { describe, expect, it } from "vitest";
import { describeDevice } from "./device";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko)";

describe("describeDevice", () => {
  it.each([
    [`${CHROME} Chrome/143.0.0.0 Safari/537.36`, "Chrome on Windows"],
    [`${CHROME} Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0`, "Edge on Windows"],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1",
      "Safari on iPhone",
    ],
    [
      "Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36",
      "Samsung Internet on Android",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0",
      "Firefox on Mac",
    ],
  ])("names the browser and the system", (userAgent, name) => {
    expect(describeDevice(userAgent)).toBe(name);
  });

  it("does not store text it does not recognise", () => {
    expect(describeDevice("curl/8.0 <script>alert(1)</script>")).toBeNull();
    expect(describeDevice("")).toBeNull();
    expect(describeDevice(null)).toBeNull();
  });
});
