from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.database import Database
from app.core.errors import ApiError
from app.modules.identity.auth import BusinessContext, require_scopes
from app.modules.identity.schemas import Scope
from app.modules.policy import repository
from app.modules.policy.engine import active_policy
from app.modules.policy.schemas import PolicyUpdate, PolicyVersion

router = APIRouter(prefix="/policies", tags=["policy"])
Read = Annotated[BusinessContext, Depends(require_scopes(Scope.POLICIES_READ))]
Write = Annotated[BusinessContext, Depends(require_scopes(Scope.POLICIES_WRITE))]


@router.get("")
async def get_policy(identity: Read, db: Database) -> PolicyVersion:
    return await active_policy(db, identity.business_id)


@router.put("")
async def update_policy(body: PolicyUpdate, identity: Write, db: Database) -> PolicyVersion:
    if identity.user_id is None:
        raise ApiError(403, "HUMAN_REQUIRED", "A dashboard human must update business policy.")
    return await repository.update(db, identity.business_id, identity.user_id, body)
