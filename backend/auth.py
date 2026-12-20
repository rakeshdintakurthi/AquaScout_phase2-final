from __future__ import annotations

import os
from datetime import datetime, timedelta, timezone
from typing import Optional

import bcrypt
import jwt
from fastapi import Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

import database as db
from models import UserPublic, UserRole

JWT_SECRET = os.environ.get("AQUASCOUT_JWT_SECRET", "aquascout-phase2-dev-secret-key-2026")
JWT_ALGORITHM = "HS256"
JWT_EXP_SECONDS = 8 * 3600

_bearer = HTTPBearer(auto_error=False)


def verify_password(plain_password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(plain_password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user: UserPublic) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.username,
        "uid": user.id,
        "role": user.role.value,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(seconds=JWT_EXP_SECONDS)).timestamp()),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> UserPublic:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        username = str(payload.get("sub", ""))
        uid = str(payload.get("uid", ""))
        role = UserRole(str(payload.get("role", "OPERATOR")))
        if not username:
            raise ValueError("Missing subject")
        row = db.get_user_by_username(username)
        if row:
            return UserPublic(
                id=row["id"],
                username=row["username"],
                role=UserRole(row["role"]),
                created_at=row["created_at"],
            )
        return UserPublic(id=uid or "USR-TOKEN", username=username, role=role, created_at="")
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        )
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing authentication token.",
        )


def _extract_token(
    request: Request,
    creds: Optional[HTTPAuthorizationCredentials],
    token_param: Optional[str],
) -> Optional[str]:
    if creds and creds.credentials:
        return creds.credentials
    if token_param:
        return token_param
    auth_header = request.headers.get("Authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip()
    return None


def require_user(
    request: Request,
    creds: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
    token: Optional[str] = Query(default=None),
) -> UserPublic:
    raw = _extract_token(request, creds, token)
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    return decode_access_token(raw)


def require_admin(user: UserPublic = Depends(require_user)) -> UserPublic:
    if user.role != UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin privileges required for this operation",
        )
    return user
