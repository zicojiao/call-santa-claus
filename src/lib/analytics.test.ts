import { describe, expect, it } from "vitest";
import { analyticsPageUrl, analyticsReferrer } from "./analytics";
import { site } from "./site";

describe("analytics data boundaries", () => {
  it("keeps known pages and campaign labels without account data or fragments", () => {
    expect(analyticsPageUrl("/how-it-works?token=secret&name=Alice&utm_source=launch&utm_medium=test&utm_campaign=qa_20261123#profile"))
      .toBe(`${site.origin}/how-it-works?utm_source=launch&utm_medium=test&utm_campaign=qa_20261123`);
    expect(analyticsPageUrl("/privacy?utm_source=alice%40example.com&utm_content=private&utm_term=child"))
      .toBe(`${site.origin}/privacy`);
  });
  it("excludes preview domains, API URLs and unknown paths containing user content", () => {
    for (const path of ["https://preview.example/", "//external.example/", "/api/session", "/children/alice", "https://["])
      expect(analyticsPageUrl(path)).toBeNull();
  });
  it("retains only the referring origin and prevents raw fallback for direct visits", () => {
    expect(analyticsReferrer("https://example.com/private/alice?token=secret#email")).toBe("https://example.com");
    expect(analyticsReferrer("")).toBe(site.origin);
    expect(analyticsReferrer("javascript:alert(1)")).toBe(site.origin);
  });
});
