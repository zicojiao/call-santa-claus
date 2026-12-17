import { DurableObject } from "cloudflare:workers";

/** The singleton holds only a numeric position. Credentials stay on the calling Worker. */
export class ElevenLabsRotation extends DurableObject {
  nextSlot(count: number) {
    return this.ctx.storage.transaction(async txn => {
      const previous = await txn.get<number>("slot") ?? -1;
      const slot = (previous + 1) % count;
      await txn.put("slot", slot);
      return slot;
    });
  }
}
