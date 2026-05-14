"""
User Service — registration, authentication, profile management.
"""
import hashlib
import os
import uuid
from datetime import datetime
from typing import Optional

from fastapi import Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy import Column, String, Boolean, DateTime, select, text
from sqlalchemy.ext.asyncio import AsyncSession

import sys
sys.path.insert(0, "/app")
from backend.services._shared import Base, create_app, get_db, get_redis

app = create_app("user-service", "User Service")


# ── ORM ────────────────────────────────────────────────────────────────────────
class User(Base):
    __tablename__ = "users"
    id         = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    email      = Column(String, unique=True, nullable=False)
    username   = Column(String, unique=True, nullable=False)
    hashed_pwd = Column(String, nullable=False)
    is_active  = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)


# ── Schemas ───────────────────────────────────────────────────────────────────
class RegisterRequest(BaseModel):
    email:    str
    username: str
    password: str


class LoginRequest(BaseModel):
    email:    str
    password: str


class UserResponse(BaseModel):
    id:       str
    email:    str
    username: str
    is_active:bool


def _hash(password: str) -> str:
    return hashlib.sha256(password.encode()).hexdigest()


# ── Routes ────────────────────────────────────────────────────────────────────
@app.post("/register", response_model=UserResponse, status_code=201)
async def register(req: RegisterRequest, db: AsyncSession = Depends(get_db)):
    existing = await db.execute(select(User).where(User.email == req.email))
    if existing.scalars().first():
        raise HTTPException(status_code=409, detail="Email already registered")
    user = User(
        id=str(uuid.uuid4()),
        email=req.email,
        username=req.username,
        hashed_pwd=_hash(req.password),
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)
    return UserResponse(id=user.id, email=user.email, username=user.username, is_active=user.is_active)


@app.post("/login")
async def login(
    req: LoginRequest,
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
):
    result = await db.execute(select(User).where(User.email == req.email))
    user = result.scalars().first()
    if not user or user.hashed_pwd != _hash(req.password):
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = str(uuid.uuid4())
    if redis:
        await redis.setex(f"session:{token}", 3600, user.id)
    return {"token": token, "user_id": user.id, "username": user.username}


@app.get("/{user_id}", response_model=UserResponse)
async def get_user(
    user_id: str,
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
):
    cache_key = f"user:{user_id}"
    if redis:
        cached = await redis.get(cache_key)
        if cached:
            import json
            return UserResponse(**json.loads(cached))

    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalars().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    resp = UserResponse(id=user.id, email=user.email, username=user.username, is_active=user.is_active)
    if redis:
        import json
        await redis.setex(cache_key, 300, json.dumps(resp.model_dump()))
    return resp


@app.get("/")
async def list_users(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(User).limit(50))
    users = result.scalars().all()
    return [UserResponse(id=u.id, email=u.email, username=u.username, is_active=u.is_active) for u in users]
