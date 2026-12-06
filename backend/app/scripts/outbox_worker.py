"""Deliver durable messages to the recipient's inbox in the local database."""

import asyncio
import logging
from uuid import uuid4

from app.core.config import Settings
from app.core.database import open_pool
from app.modules.gateway import outbox
from app.modules.gateway.schemas import MessageType, PAYLOAD_MODELS

log = logging.getLogger(__name__)


async def run_once() -> int:
    db = await open_pool(Settings())
    worker_id = uuid4()
    try:
        await outbox.reap_exhausted(db)
        rows = await outbox.claim(db, worker_id)
        for row in rows:
            try:
                # The shared table is the durable inbox. Validation precedes publication.
                model = PAYLOAD_MODELS[MessageType(row["message_type"])]
                if isinstance(row["payload"], str):
                    model.model_validate_json(row["payload"])
                else:
                    model.model_validate(row["payload"])
                if not await outbox.acknowledge(db, row["id"], worker_id):
                    log.warning("Outbox lease expired for %s", row["id"])
            except Exception as exc:
                log.warning("Outbox delivery failed for %s: %s", row["id"], type(exc).__name__)
                await outbox.fail(db, row["id"], worker_id, type(exc).__name__)
        return len(rows)
    finally:
        await db.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    print(asyncio.run(run_once()))
