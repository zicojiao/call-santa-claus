import { afterEach, expect, it, vi } from "vitest";
import { addUser, memoryD1 } from "../test/memory-d1";
import { createGiftRow } from "./gift-ledger";
import { reviewScreenshot, submitGiftReview } from "./gift-review";

afterEach(() => vi.unstubAllGlobals());
it("提交必须提供链接，截图不能代替链接，飞书确认后去重", async () => {
  const DB = memoryD1();
  const id = await addUser(DB);
  await createGiftRow(DB, { id:"gift", userId:id, shortId:"ABCDE", content:"{}", scriptHash:"x", contentHash:"x" });
  const send = vi.fn(async () => Response.json({ code: 0 }));
  vi.stubGlobal("fetch", send);
  const input = { url:"", requestId:crypto.randomUUID(), image:"data:image/jpeg;base64,/9j/2Q==" };
  const submit = () => submitGiftReview(new Request("https://example.test", { method:"POST", body:JSON.stringify(input) }), { DB, GIFT_REVIEW_WEBHOOK:"https://example.test/bot" }, { id, email:"qa@example.test" });
  expect((await submit()).status).toBe(400);
  input.url = "https://www.snapchat.com/spotlight/example";
  expect((await submit()).status).toBe(400);
  input.image = "";
  expect((await submit()).status).toBe(200);
  expect((await submit()).status).toBe(200);
  expect(send).toHaveBeenCalledTimes(1);
  const row = await DB.prepare("SELECT id FROM gift_review_submission").first<{ id: string }>();
  expect((await reviewScreenshot(DB,row!.id)).status).toBe(404);
});
